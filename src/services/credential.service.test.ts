import { describe, it, expect, vi, beforeEach } from 'vitest';

// ---------------------------------------------------------------------------
// Module mocks
// ---------------------------------------------------------------------------

vi.mock('../lib/encryption.js', () => ({
  encryptToDb: vi.fn().mockReturnValue({
    encryptedData: 'enc-data',
    iv: 'enc-iv',
    authTag: 'enc-tag',
    keyId: 'v1',
  }),
}));

vi.mock('../lib/validators/apple-certificate.js', () => ({
  validateAppleP12: vi.fn().mockReturnValue({
    passTypeId: 'pass.com.example',
    teamId: 'TEAMID0001',
    expiresAt: new Date('2030-01-01'),
    commonName: 'Pass Type ID: com.example',
  }),
}));

vi.mock('../lib/validators/google-service-account.js', () => ({
  validateGoogleServiceAccount: vi.fn().mockReturnValue({
    clientEmail: 'svc@project.iam.gserviceaccount.com',
    projectId: 'test-project',
  }),
}));

const mockGetAccessToken = vi.fn();
vi.mock('google-auth-library', () => {
  return {
    GoogleAuth: class {
      getAccessToken = mockGetAccessToken;
    },
  };
});

vi.mock('drizzle-orm', () => ({
  eq: vi.fn((...args: unknown[]) => args),
  and: vi.fn((...args: unknown[]) => args),
  lt: vi.fn((...args: unknown[]) => args),
}));

vi.mock('../db/schema.js', () => ({
  tenantCredentials: {
    id: 'id',
    tenantId: 'tenantId',
    platform: 'platform',
    status: 'status',
    updatedAt: 'updatedAt',
  },
}));

// ---------------------------------------------------------------------------
// Imports (after mocks)
// ---------------------------------------------------------------------------

import { validateAppleP12 } from '../lib/validators/apple-certificate.js';
import {
  uploadAppleCredential,
  uploadGoogleCredential,
  getCredentialStatus,
  activatePendingCredential,
  deactivateCredential,
  uploadApnsCredential,
  deletePreviousCredentials,
} from './credential.service.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const TENANT_ID = 'tenant-uuid';
const NOW = new Date();

function makeCred(overrides: Record<string, unknown> = {}) {
  return {
    id: 'cred-uuid',
    tenantId: TENANT_ID,
    platform: 'apple',
    status: 'active',
    metadata: { passTypeId: 'pass.com.example', teamId: 'TEAMID0001' },
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function buildDbMock(overrides: {
  selectRows?: unknown[];
  insertReturning?: unknown[];
  updateReturning?: unknown[];
  deleteReturning?: unknown[];
  transaction?: (fn: (tx: unknown) => Promise<void>) => Promise<void>;
} = {}) {
  const db: Record<string, unknown> = {
    select: vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue(overrides.selectRows ?? []),
        }),
      }),
    }),
    insert: vi.fn().mockReturnValue({
      values: vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue(overrides.insertReturning ?? [makeCred()]),
      }),
    }),
    update: vi.fn().mockReturnValue({
      set: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          returning: vi.fn().mockResolvedValue(overrides.updateReturning ?? [makeCred()]),
        }),
      }),
    }),
    delete: vi.fn().mockReturnValue({
      where: vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue(overrides.deleteReturning ?? []),
      }),
    }),
  };
  db.transaction = overrides.transaction ?? vi.fn(async (fn: (tx: unknown) => Promise<void>) => fn(db));
  return db as never;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

beforeEach(() => {
  vi.clearAllMocks();
  mockGetAccessToken.mockResolvedValue({ token: 'fake-token' });
});

describe('uploadAppleCredential', () => {
  it('returns CredentialResponse with platform=apple and metadata', async () => {
    const db = buildDbMock();
    const result = await uploadAppleCredential(db, TENANT_ID, Buffer.from('p12'), 'pass');

    expect(result).toMatchObject({
      id: 'cred-uuid',
      platform: 'apple',
      metadata: { passTypeId: 'pass.com.example', teamId: 'TEAMID0001' },
    });
  });

  it('sets status=active when no existing active credential', async () => {
    const db = buildDbMock({ selectRows: [] });
    const result = await uploadAppleCredential(db, TENANT_ID, Buffer.from('p12'), 'pass');
    expect(result.status).toBe('active');
  });

  it('sets status=pending when active credential exists', async () => {
    const db = buildDbMock({
      selectRows: [{ id: 'existing' }],
      insertReturning: [makeCred({ status: 'pending' })],
    });
    const result = await uploadAppleCredential(db, TENANT_ID, Buffer.from('p12'), 'pass');
    expect(result.status).toBe('pending');
  });

  it('throws when validateAppleP12 throws', async () => {
    vi.mocked(validateAppleP12).mockImplementationOnce(() => {
      throw new Error('Invalid certificate');
    });
    const db = buildDbMock();
    await expect(uploadAppleCredential(db, TENANT_ID, Buffer.from('bad'), 'pass'))
      .rejects.toThrow('Invalid certificate');
  });
});

describe('uploadGoogleCredential', () => {
  const validJson = JSON.stringify({
    type: 'service_account',
    project_id: 'test-project',
    private_key: '-----BEGIN RSA PRIVATE KEY-----\nfake\n-----END RSA PRIVATE KEY-----',
    client_email: 'svc@project.iam.gserviceaccount.com',
    private_key_id: 'key123',
  });

  it('returns CredentialResponse with platform=google and metadata', async () => {
    const db = buildDbMock();
    const result = await uploadGoogleCredential(db, TENANT_ID, validJson);

    expect(result).toMatchObject({
      platform: 'google',
      metadata: { clientEmail: 'svc@project.iam.gserviceaccount.com', projectId: 'test-project' },
    });
  });

  it('sets status=active when no existing active credential', async () => {
    const db = buildDbMock({ selectRows: [] });
    const result = await uploadGoogleCredential(db, TENANT_ID, validJson);
    expect(result.status).toBe('active');
  });

  it('sets status=pending when active credential exists', async () => {
    const db = buildDbMock({
      selectRows: [{ id: 'existing' }],
      insertReturning: [makeCred({ platform: 'google', status: 'pending' })],
    });
    const result = await uploadGoogleCredential(db, TENANT_ID, validJson);
    expect(result.status).toBe('pending');
  });

  it('throws GOOGLE_AUTH_FAILED when dry-run auth fails', async () => {
    mockGetAccessToken.mockRejectedValueOnce(new Error('auth failed'));
    const db = buildDbMock();
    await expect(uploadGoogleCredential(db, TENANT_ID, validJson))
      .rejects.toMatchObject({ code: 'GOOGLE_AUTH_FAILED' });
  });
});

describe('getCredentialStatus', () => {
  it('returns { apple: [...], google: [...] } grouped correctly', async () => {
    const appleCred = { id: 'a1', platform: 'apple', status: 'active', metadata: {}, createdAt: NOW, updatedAt: NOW };
    const googleCred = { id: 'g1', platform: 'google', status: 'active', metadata: {}, createdAt: NOW, updatedAt: NOW };

    const db = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockResolvedValue([appleCred, googleCred]),
        }),
      }),
    } as never;

    const result = await getCredentialStatus(db, TENANT_ID);
    expect(result.apple).toHaveLength(1);
    expect(result.google).toHaveLength(1);
    expect(result.apple[0].id).toBe('a1');
    expect(result.google[0].id).toBe('g1');
  });

  it('returns empty arrays when no credentials', async () => {
    const db = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockResolvedValue([]),
        }),
      }),
    } as never;

    const result = await getCredentialStatus(db, TENANT_ID);
    expect(result).toEqual({ apple: [], google: [] });
  });
});

describe('activatePendingCredential', () => {
  it('promotes pending→active', async () => {
    const pendingCred = makeCred({ status: 'pending', platform: 'apple' });
    const db = buildDbMock({ selectRows: [pendingCred] });

    const result = await activatePendingCredential(db, TENANT_ID, 'cred-uuid');
    expect(result.status).toBe('active');
  });

  it('throws NotFoundError when credential not found', async () => {
    const db = buildDbMock({ selectRows: [] });
    await expect(activatePendingCredential(db, TENANT_ID, 'missing'))
      .rejects.toMatchObject({ code: 'CREDENTIAL_NOT_FOUND' });
  });
});

describe('deactivateCredential', () => {
  it('sets status to previous', async () => {
    const db = buildDbMock({
      updateReturning: [makeCred({ status: 'previous' })],
    });
    const result = await deactivateCredential(db, TENANT_ID, 'cred-uuid');
    expect(result.status).toBe('previous');
  });
});

describe('uploadApnsCredential', () => {
  it('returns CredentialResponse with platform=apple-apns and status=pending', async () => {
    const db = buildDbMock({
      insertReturning: [makeCred({ platform: 'apple-apns', status: 'pending', metadata: { keyId: 'KEY123', teamId: 'TEAM123456' } })],
    });
    const result = await uploadApnsCredential(db, TENANT_ID, Buffer.from('p8-key'), 'KEY123', 'TEAM123456');

    expect(result.platform).toBe('apple-apns');
    expect(result.status).toBe('pending');
    expect(result.metadata).toEqual({ keyId: 'KEY123', teamId: 'TEAM123456' });
  });
});

describe('deletePreviousCredentials', () => {
  it('returns count of deleted credentials', async () => {
    const db = buildDbMock({
      deleteReturning: [{ id: 'old-1' }, { id: 'old-2' }],
    });
    const result = await deletePreviousCredentials(db, TENANT_ID);
    expect(result).toEqual({ deleted: 2 });
  });

  it('returns zero when nothing to delete', async () => {
    const db = buildDbMock({ deleteReturning: [] });
    const result = await deletePreviousCredentials(db, TENANT_ID);
    expect(result).toEqual({ deleted: 0 });
  });
});
