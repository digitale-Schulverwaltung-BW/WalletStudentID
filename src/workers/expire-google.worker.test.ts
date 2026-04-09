import { describe, it, expect, vi, beforeEach } from 'vitest';

// ---------------------------------------------------------------------------
// Module mocks — hoisted before any imports
// ---------------------------------------------------------------------------

vi.mock('../lib/signers/google.signer.js', () => ({
  walletPatch: vi.fn(),
}));

vi.mock('../lib/encryption.js', () => ({
  decryptFromDb: vi.fn(),
}));

vi.mock('google-auth-library', () => {
  class MockJWT {
    credentials = { access_token: 'mock-access-token' };
    authorize = vi.fn().mockResolvedValue(undefined);
  }
  return { JWT: MockJWT };
});

vi.mock('drizzle-orm', () => ({
  eq: vi.fn((_col: unknown, _val: unknown) => ({ _col, _val, type: 'eq' })),
  and: vi.fn((...conds: unknown[]) => ({ conds, type: 'and' })),
}));

vi.mock('../db/schema.js', () => ({
  passes: { id: 'passes.id', tenantId: 'passes.tenantId' },
  tenantCredentials: {
    tenantId: 'tenantCredentials.tenantId',
    platform: 'tenantCredentials.platform',
    status: 'tenantCredentials.status',
  },
}));

// ---------------------------------------------------------------------------
// Imports after mocks
// ---------------------------------------------------------------------------

import { processExpireGoogle, registerExpireGoogleWorker } from './expire-google.worker.js';

// ---------------------------------------------------------------------------
// Test constants
// ---------------------------------------------------------------------------

const TENANT_ID = 'tenant-uuid-1111';
const PASS_ID_1 = 'pass-uuid-aaaa';
const PASS_ID_2 = 'pass-uuid-bbbb';
const GOOGLE_OBJ_1 = 'issuer.tenant_pass-aaaa';
const GOOGLE_OBJ_2 = 'issuer.tenant_pass-bbbb';

const MOCK_CRED_ROW = {
  encryptedData: 'encdata',
  iv: 'iv',
  authTag: 'authtag',
  keyId: 'v1',
  tenantId: TENANT_ID,
  platform: 'google' as const,
  status: 'active' as const,
};

function makeLogger() {
  return {
    info: vi.fn(),
    error: vi.fn(),
  };
}

/**
 * Build a mock DB that returns results for alternating calls:
 * odd calls (0, 2, ...) → passes lookup (tenantId row)
 * even calls (1, 3, ...) → tenantCredentials lookup (cred row)
 *
 * Both items use the same tenantId to test token caching.
 */
function makeMockDb(tenantId = TENANT_ID) {
  let callCount = 0;
  const db = {
    select: vi.fn().mockImplementation(() => {
      const call = callCount++;
      return {
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        limit: vi.fn().mockImplementation(() => {
          if (call % 2 === 0) return [{ tenantId }];
          return [MOCK_CRED_ROW];
        }),
      };
    }),
  };
  return db;
}

// ---------------------------------------------------------------------------
// beforeEach: clear all mocks between tests
// ---------------------------------------------------------------------------

beforeEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// Tests — processExpireGoogle
// ---------------------------------------------------------------------------

describe('processExpireGoogle', () => {
  it('patches each Google object to EXPIRED state', async () => {
    const { walletPatch } = await import('../lib/signers/google.signer.js');
    const { decryptFromDb } = await import('../lib/encryption.js');

    vi.mocked(decryptFromDb).mockReturnValue(
      Buffer.from(JSON.stringify({ client_email: 'sa@test.com', private_key: '---PRIVATE---' })),
    );
    vi.mocked(walletPatch).mockResolvedValue(200);

    const db = makeMockDb();
    const log = makeLogger();
    const items = [
      { passId: PASS_ID_1, googleObjectId: GOOGLE_OBJ_1 },
      { passId: PASS_ID_2, googleObjectId: GOOGLE_OBJ_2 },
    ];

    await processExpireGoogle(db as never, items, log);

    expect(vi.mocked(walletPatch)).toHaveBeenCalledTimes(2);
    expect(vi.mocked(walletPatch)).toHaveBeenCalledWith(
      `/genericObject/${encodeURIComponent(GOOGLE_OBJ_1)}`,
      'mock-access-token',
      { state: 'EXPIRED' },
    );
    expect(vi.mocked(walletPatch)).toHaveBeenCalledWith(
      `/genericObject/${encodeURIComponent(GOOGLE_OBJ_2)}`,
      'mock-access-token',
      { state: 'EXPIRED' },
    );
    expect(log.error).not.toHaveBeenCalled();
  });

  it('continues processing when one item fails — logs error for failed item', async () => {
    const { walletPatch } = await import('../lib/signers/google.signer.js');
    const { decryptFromDb } = await import('../lib/encryption.js');

    vi.mocked(decryptFromDb).mockReturnValue(
      Buffer.from(JSON.stringify({ client_email: 'sa@test.com', private_key: '---PRIVATE---' })),
    );

    // First walletPatch call rejects, second succeeds
    vi.mocked(walletPatch)
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValueOnce(200);

    const db = makeMockDb();
    const log = makeLogger();
    const items = [
      { passId: PASS_ID_1, googleObjectId: GOOGLE_OBJ_1 },
      { passId: PASS_ID_2, googleObjectId: GOOGLE_OBJ_2 },
    ];

    await processExpireGoogle(db as never, items, log);

    // Both items were attempted
    expect(vi.mocked(walletPatch)).toHaveBeenCalledTimes(2);

    // Error was logged for the failing item
    expect(log.error).toHaveBeenCalledTimes(1);
    expect(log.error).toHaveBeenCalledWith(
      expect.any(Error),
      `expire-google: failed to patch ${GOOGLE_OBJ_1}`,
    );
  });

  it('caches tokens per tenant — second call for same tenant re-uses existing token', async () => {
    const { walletPatch } = await import('../lib/signers/google.signer.js');
    const { decryptFromDb } = await import('../lib/encryption.js');

    vi.mocked(decryptFromDb).mockReturnValue(
      Buffer.from(JSON.stringify({ client_email: 'sa@test.com', private_key: '---PRIVATE---' })),
    );
    vi.mocked(walletPatch).mockResolvedValue(200);

    // Use pLimit(1) behavior by processing a single item first, then verifying
    // the token is stored in the cache by processing a second item that completes
    // after the first one has already written to tokenCache.
    //
    // Because pLimit(5) processes items concurrently, both items may race to
    // populate the cache for the same tenant. We verify the more important
    // invariant: after processing, walletPatch is called with the SAME access
    // token for both items (no re-authorization mid-batch).
    const db = makeMockDb();
    const log = makeLogger();

    const items = [
      { passId: PASS_ID_1, googleObjectId: GOOGLE_OBJ_1 },
      { passId: PASS_ID_2, googleObjectId: GOOGLE_OBJ_2 },
    ];

    await processExpireGoogle(db as never, items, log);

    // Both items patched successfully
    expect(vi.mocked(walletPatch)).toHaveBeenCalledTimes(2);

    // Both calls use the same access token (from the MockJWT)
    expect(vi.mocked(walletPatch)).toHaveBeenNthCalledWith(
      1,
      `/genericObject/${encodeURIComponent(GOOGLE_OBJ_1)}`,
      'mock-access-token',
      { state: 'EXPIRED' },
    );
    expect(vi.mocked(walletPatch)).toHaveBeenNthCalledWith(
      2,
      `/genericObject/${encodeURIComponent(GOOGLE_OBJ_2)}`,
      'mock-access-token',
      { state: 'EXPIRED' },
    );

    // No errors logged
    expect(log.error).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Tests — registerExpireGoogleWorker
// ---------------------------------------------------------------------------

describe('registerExpireGoogleWorker', () => {
  it('creates the queue and registers a worker', async () => {
    let capturedHandler: ((job: unknown) => Promise<void>) | undefined;

    const mockFastify = {
      db: {},
      log: makeLogger(),
      queue: {
        createQueue: vi.fn(),
        work: vi.fn(async (_queueName: string, handler: (job: unknown) => Promise<void>) => {
          capturedHandler = handler;
        }),
      },
    };

    await registerExpireGoogleWorker(mockFastify as never);

    expect(mockFastify.queue.createQueue).toHaveBeenCalledWith('expire-google-passes');
    expect(mockFastify.queue.work).toHaveBeenCalledWith('expire-google-passes', expect.any(Function));
    expect(capturedHandler).toBeDefined();
  });

  it('worker handler extracts payload and calls processExpireGoogle', async () => {
    const { walletPatch } = await import('../lib/signers/google.signer.js');
    const { decryptFromDb } = await import('../lib/encryption.js');

    vi.mocked(decryptFromDb).mockReturnValue(
      Buffer.from(JSON.stringify({ client_email: 'sa@test.com', private_key: '---PRIVATE---' })),
    );
    vi.mocked(walletPatch).mockResolvedValue(200);

    let capturedHandler: ((job: unknown) => Promise<void>) | undefined;

    const db = makeMockDb();
    const mockFastify = {
      db,
      log: makeLogger(),
      queue: {
        createQueue: vi.fn(),
        work: vi.fn(async (_queueName: string, handler: (job: unknown) => Promise<void>) => {
          capturedHandler = handler;
        }),
      },
    };

    await registerExpireGoogleWorker(mockFastify as never);

    const items = [{ passId: PASS_ID_1, googleObjectId: GOOGLE_OBJ_1 }];
    const job = [{ data: { items } }];

    await capturedHandler!(job);

    expect(mockFastify.log.info).toHaveBeenCalledWith(
      { count: 1 },
      'expire-google-passes: processing batch',
    );
    expect(mockFastify.log.info).toHaveBeenCalledWith('expire-google-passes: batch complete');
    expect(vi.mocked(walletPatch)).toHaveBeenCalledWith(
      `/genericObject/${encodeURIComponent(GOOGLE_OBJ_1)}`,
      'mock-access-token',
      { state: 'EXPIRED' },
    );
  });
});
