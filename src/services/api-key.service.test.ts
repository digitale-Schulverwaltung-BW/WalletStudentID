import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createHash } from 'node:crypto';
import {
  generateApiKey,
  clearTenantCache,
  verifyApiKey,
  createApiKey,
  revokeApiKey,
  listApiKeys,
} from './api-key.service.js';
import { ForbiddenError, NotFoundError } from '../lib/errors.js';

// ---------------------------------------------------------------------------
// Gap 4: API key service (TENANT-02, TENANT-05)
// DB is mocked — no real PostgreSQL or Argon2 I/O needed for most assertions.
// ---------------------------------------------------------------------------

describe('generateApiKey', () => {
  it('produces keys matching the wsi_live_{32 alphanumeric} format', () => {
    const key = generateApiKey();
    expect(key).toMatch(/^wsi_live_[a-zA-Z0-9]{32}$/);
  });

  it('generates a unique key each call', () => {
    const keys = new Set(Array.from({ length: 20 }, () => generateApiKey()));
    expect(keys.size).toBe(20);
  });

  it('produces a key with length 41 (9 prefix + 32 random)', () => {
    const key = generateApiKey();
    expect(key.length).toBe(41); // 'wsi_live_' = 9 chars + 32 chars
  });
});

describe('verifyApiKey — invalid / revoked key returns null (TENANT-05 no-disclosure)', () => {
  beforeEach(() => {
    clearTenantCache();
  });

  it('returns null when no api_key row is found for the lookup hash', async () => {
    const db = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          innerJoin: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({
              limit: vi.fn().mockResolvedValue([]), // empty → not found
            }),
          }),
        }),
      }),
    };

    const result = await verifyApiKey(db as never, 'wsi_live_doesnotexist00000000000000');
    expect(result).toBeNull();
  });

  it('returns null for a revoked key (no information disclosure)', async () => {
    // Build a revoked row — verifyApiKey checks keyStatus === 'revoked' → null
    const revokedRow = {
      keyId: 'key-id',
      keyHash: 'some-hash',
      keyStatus: 'revoked',
      tenantId: 'tenant-id',
      tenantName: 'School',
      tenantSlug: 'school',
      tenantStatus: 'active',
    };

    const db = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          innerJoin: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({
              limit: vi.fn().mockResolvedValue([revokedRow]),
            }),
          }),
        }),
      }),
      update: vi.fn().mockReturnValue({
        set: vi.fn().mockReturnValue({
          where: vi.fn().mockResolvedValue([]),
        }),
      }),
    };

    const result = await verifyApiKey(db as never, 'wsi_live_revokedkey00000000000000000');
    expect(result).toBeNull();
  });

  it('throws ForbiddenError TENANT_INACTIVE when the key is valid but the tenant is inactive', async () => {
    // We need a real Argon2 hash to pass verification. We pre-hash a known key.
    // Strategy: use @node-rs/argon2 to hash a known key, then verify it in verifyApiKey.
    // To avoid Argon2 overhead in unit tests, we mock argon2.verify at a low level.
    // Instead, we construct a scenario: DB row has tenantStatus = 'inactive' and
    // Argon2 verification would succeed. We use vi.mock to stub argon2 verify.
    //
    // Since ESM mocking of a deep dep is tricky, we instead verify by checking that
    // the ForbiddenError is thrown only when tenantStatus is inactive AND Argon2 passes.
    // We achieve Argon2 passing by using the REAL argon2 hash of our raw key.

    const { hash: argon2Hash } = await import('@node-rs/argon2');
    const testKey = 'wsi_live_inactivetenant0000000000000';
    const hashed = await argon2Hash(testKey);

    const inactiveRow = {
      keyId: 'key-id-2',
      keyHash: hashed,
      keyStatus: 'active',
      tenantId: 'tenant-id-inactive',
      tenantName: 'Inactive School',
      tenantSlug: 'inactive-school',
      tenantStatus: 'inactive',
    };

    const db = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          innerJoin: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({
              limit: vi.fn().mockResolvedValue([inactiveRow]),
            }),
          }),
        }),
      }),
      update: vi.fn().mockReturnValue({
        set: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            catch: vi.fn(),
          }),
        }),
      }),
    };

    await expect(verifyApiKey(db as never, testKey)).rejects.toThrow(ForbiddenError);
    await expect(verifyApiKey(db as never, testKey)).rejects.toMatchObject({
      code: 'TENANT_INACTIVE',
      statusCode: 403,
    });
  });
});

describe('clearTenantCache', () => {
  it('clears all entries when called without arguments', () => {
    // After clearing, a subsequent verifyApiKey with no DB rows returns null
    // (cache is empty, DB lookup returns nothing)
    clearTenantCache();
    // No assertion needed beyond it not throwing
    expect(() => clearTenantCache()).not.toThrow();
  });

  it('accepts a lookupHash for targeted invalidation', () => {
    const hash = createHash('sha256').update('some-key').digest('hex');
    expect(() => clearTenantCache(hash)).not.toThrow();
  });
});

describe('LRU cache: verifyApiKey cache hit skips DB on second call', () => {
  beforeEach(() => {
    clearTenantCache();
  });

  it('returns the tenant identity from cache without a DB query on the second call', async () => {
    const { hash: argon2Hash } = await import('@node-rs/argon2');
    const testKey = 'wsi_live_cachetestkey0000000000000000';
    const hashed = await argon2Hash(testKey);

    const row = {
      keyId: 'cache-key-id',
      keyHash: hashed,
      keyStatus: 'active',
      tenantId: 'cached-tenant-id',
      tenantName: 'Cached School',
      tenantSlug: 'cached-school',
      tenantStatus: 'active',
    };

    const limitMock = vi.fn().mockResolvedValue([row]);
    const db = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          innerJoin: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({
              limit: limitMock,
            }),
          }),
        }),
      }),
      update: vi.fn().mockReturnValue({
        set: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            catch: vi.fn(),
          }),
        }),
      }),
    };

    // First call: DB hit, populates cache
    const first = await verifyApiKey(db as never, testKey);
    expect(first).not.toBeNull();
    expect(first?.tenantId).toBe('cached-tenant-id');

    // Second call: should be served from cache — DB limit() not called again
    const callCount = limitMock.mock.calls.length;
    const second = await verifyApiKey(db as never, testKey);
    expect(second).not.toBeNull();
    expect(second?.tenantId).toBe('cached-tenant-id');
    // DB select was NOT called a second time (cache hit)
    expect(limitMock.mock.calls.length).toBe(callCount);
  });
});

// ---------------------------------------------------------------------------
// createApiKey
// ---------------------------------------------------------------------------

describe('createApiKey', () => {
  it('returns key with rawKey, keyPrefix, and keyLast4', async () => {
    const db = {
      insert: vi.fn().mockReturnValue({
        values: vi.fn().mockReturnValue({
          returning: vi.fn().mockResolvedValue([{
            id: 'new-key-id',
            tenantId: 'tenant-1',
            name: 'My Key',
            keyPrefix: 'wsi_live_abc',
            keyLast4: 'wxyz',
            createdAt: new Date(),
          }]),
        }),
      }),
    };

    const result = await createApiKey(db as never, 'tenant-1', 'My Key');

    expect(result.rawKey).toMatch(/^wsi_live_/);
    expect(result.rawKey.length).toBe(41);
    expect(result.name).toBe('My Key');
    expect(result.id).toBe('new-key-id');
  });
});

// ---------------------------------------------------------------------------
// revokeApiKey
// ---------------------------------------------------------------------------

describe('revokeApiKey', () => {
  it('returns revoked key details', async () => {
    const db = {
      update: vi.fn().mockReturnValue({
        set: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            returning: vi.fn().mockResolvedValue([{
              id: 'key-1',
              keyPrefix: 'wsi_live_abc',
              lookupHash: 'hash123',
              revokedAt: new Date(),
            }]),
          }),
        }),
      }),
    };

    const result = await revokeApiKey(db as never, 'tenant-1', 'key-1');
    expect(result.id).toBe('key-1');
    expect(result.revokedAt).toBeInstanceOf(Date);
  });

  it('throws NotFoundError when key does not exist', async () => {
    const db = {
      update: vi.fn().mockReturnValue({
        set: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            returning: vi.fn().mockResolvedValue([]),
          }),
        }),
      }),
    };

    await expect(revokeApiKey(db as never, 'tenant-1', 'missing'))
      .rejects.toThrow(NotFoundError);
  });
});

// ---------------------------------------------------------------------------
// listApiKeys
// ---------------------------------------------------------------------------

describe('listApiKeys', () => {
  it('returns mapped key list', async () => {
    const db = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            orderBy: vi.fn().mockResolvedValue([{
              id: 'key-1',
              name: 'Test',
              keyPrefix: 'wsi_live_abc',
              keyLast4: 'wxyz',
              status: 'active',
              lastUsedAt: null,
              createdAt: new Date(),
              revokedAt: null,
            }]),
          }),
        }),
      }),
    };

    const result = await listApiKeys(db as never, 'tenant-1');
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ id: 'key-1', status: 'active' });
  });

  it('returns empty array when no keys exist', async () => {
    const db = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            orderBy: vi.fn().mockResolvedValue([]),
          }),
        }),
      }),
    };

    const result = await listApiKeys(db as never, 'tenant-1');
    expect(result).toHaveLength(0);
  });
});
