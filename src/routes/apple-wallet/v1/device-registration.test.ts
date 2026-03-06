import { describe, it, expect, vi, beforeEach } from 'vitest';
import Fastify from 'fastify';
import fp from 'fastify-plugin';
import { errorHandlerPlugin } from '../../../plugins/error-handler.js';
import { extractApplePassToken, deviceRegistrationRoutesPlugin } from './device-registration.js';

// ---------------------------------------------------------------------------
// ACALL-08: extractApplePassToken — pure function, testable directly
// ---------------------------------------------------------------------------

describe('extractApplePassToken — ACALL-08 (pure function)', () => {
  it('returns null when Authorization header is absent', () => {
    expect(extractApplePassToken(undefined)).toBeNull();
  });

  it('returns null when header does not start with "ApplePass "', () => {
    expect(extractApplePassToken('Bearer abc123')).toBeNull();
    expect(extractApplePassToken('Basic xyz')).toBeNull();
    expect(extractApplePassToken('applepass abc')).toBeNull();
  });

  it('returns the token when header starts with "ApplePass "', () => {
    expect(extractApplePassToken('ApplePass mytoken123')).toBe('mytoken123');
  });

  it('returns null when token is empty after stripping "ApplePass "', () => {
    expect(extractApplePassToken('ApplePass ')).toBeNull();
    expect(extractApplePassToken('ApplePass    ')).toBeNull();
  });

  it('trims surrounding whitespace from the token', () => {
    expect(extractApplePassToken('ApplePass   mytoken   ')).toBe('mytoken');
  });
});

// ---------------------------------------------------------------------------
// Route test helpers
// ---------------------------------------------------------------------------

const PASS_ID = '11111111-1111-1111-1111-111111111111';
const TENANT_ID = '22222222-2222-2222-2222-222222222222';
const CRED_ID = '33333333-3333-3333-3333-333333333333';
const PASS_TYPE_ID = 'pass.com.example.student';
const AUTH_TOKEN = 'secret-auth-token-abc';
const PUSH_TOKEN = 'device-push-token-xyz';
const DEVICE_LIB_ID = 'device-library-abc123';
const REG_ID = '44444444-4444-4444-4444-444444444444';

// Mocks for DB select chain results; overridden per test
let mockPassRow: object | null = {
  id: PASS_ID,
  tenantId: TENANT_ID,
  studentData: { authToken: AUTH_TOKEN },
};

let mockCredRow: object | null = {
  id: CRED_ID,
  tenantId: TENANT_ID,
  platform: 'apple',
  status: 'active',
  metadata: { passTypeId: PASS_TYPE_ID, teamId: 'TEAM123456' },
};

let mockExistingReg: object | null = null;
let mockAllRegs: object[] = [];

function buildMockDb() {
  const mockDb = {
    select: vi.fn().mockReturnThis(),
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    limit: vi.fn(),
    insert: vi.fn().mockReturnThis(),
    values: vi.fn().mockResolvedValue([]),
    update: vi.fn().mockReturnThis(),
    set: vi.fn().mockReturnThis(),
    delete: vi.fn().mockReturnThis(),
  };

  // Track call count to discriminate between different select() chains:
  // 1st call: lookup pass by id
  // 2nd call: lookup tenant credential
  // 3rd call: lookup existing registration
  // 4th call: count all registrations
  let selectCallCount = 0;

  mockDb.select.mockImplementation(() => {
    selectCallCount++;
    const call = selectCallCount;
    const chain: Record<string, unknown> = {};
    chain['from'] = vi.fn().mockReturnValue({
      where: vi.fn().mockReturnValue({
        limit: vi.fn().mockImplementation(() => {
          if (call === 1) return Promise.resolve(mockPassRow ? [mockPassRow] : []);
          if (call === 2) return Promise.resolve(mockCredRow ? [mockCredRow] : []);
          if (call === 3) return Promise.resolve(mockExistingReg ? [mockExistingReg] : []);
          return Promise.resolve([]);
        }),
        // For the allRegistrations query (call 4) that has no .limit
        then: undefined as unknown,
      }),
      // For queries without a where (shouldn't happen here)
      limit: vi.fn().mockResolvedValue([]),
    });
    // Make the chain also return a thenable for queries without .limit()
    // (e.g., allRegistrations is awaited without .limit)
    const whereResult = {
      limit: vi.fn().mockImplementation(() => {
        if (call === 1) return Promise.resolve(mockPassRow ? [mockPassRow] : []);
        if (call === 2) return Promise.resolve(mockCredRow ? [mockCredRow] : []);
        if (call === 3) return Promise.resolve(mockExistingReg ? [mockExistingReg] : []);
        return Promise.resolve([]);
      }),
      // Make awaitable for allRegistrations (no .limit)
      then: (resolve: (v: object[]) => unknown, reject: (e: unknown) => unknown) => {
        if (call === 4) return Promise.resolve(mockAllRegs).then(resolve, reject);
        return Promise.resolve([]).then(resolve, reject);
      },
    };

    return {
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue(whereResult),
        limit: vi.fn().mockResolvedValue([]),
      }),
    };
  });

  return mockDb;
}

async function buildRegistrationApp() {
  const app = Fastify({ logger: false });

  await app.register(
    fp(
      async (fastify) => {
        const mockDb = buildMockDb();
        fastify.decorate('db', mockDb as never);
        fastify.decorate('sql', {} as never);
        fastify.decorate('config', { PLATFORM_ADMIN_KEY: 'admin-key-test' } as never);
      },
      { name: 'database' },
    ),
  );

  await app.register(errorHandlerPlugin);
  await app.register(deviceRegistrationRoutesPlugin);
  await app.ready();
  return app;
}

const BASE_URL = `/apple-wallet/v1/devices/${DEVICE_LIB_ID}/registrations/${PASS_TYPE_ID}/${PASS_ID}`;

// ---------------------------------------------------------------------------
// ACALL-01: POST device registration
// ---------------------------------------------------------------------------

describe('POST /apple-wallet/v1/devices/:deviceLibraryId/registrations/:passTypeId/:serialNumber — ACALL-01', () => {
  beforeEach(() => {
    mockPassRow = {
      id: PASS_ID,
      tenantId: TENANT_ID,
      studentData: { authToken: AUTH_TOKEN },
    };
    mockCredRow = {
      id: CRED_ID,
      tenantId: TENANT_ID,
      platform: 'apple',
      status: 'active',
      metadata: { passTypeId: PASS_TYPE_ID, teamId: 'TEAM123456' },
    };
    mockExistingReg = null;
    mockAllRegs = [];
  });

  it('returns 401 when Authorization header is missing', async () => {
    const app = await buildRegistrationApp();
    const res = await app.inject({
      method: 'POST',
      url: BASE_URL,
      payload: { pushToken: PUSH_TOKEN },
    });
    expect(res.statusCode).toBe(401);
  });

  it('returns 401 when Authorization header uses wrong scheme', async () => {
    const app = await buildRegistrationApp();
    const res = await app.inject({
      method: 'POST',
      url: BASE_URL,
      headers: { authorization: 'Bearer wrongtoken' },
      payload: { pushToken: PUSH_TOKEN },
    });
    expect(res.statusCode).toBe(401);
  });

  it('returns 401 when token does not match stored authToken', async () => {
    const app = await buildRegistrationApp();
    const res = await app.inject({
      method: 'POST',
      url: BASE_URL,
      headers: { authorization: 'ApplePass wrong-token' },
      payload: { pushToken: PUSH_TOKEN },
    });
    expect(res.statusCode).toBe(401);
  });

  it('returns 201 when a new registration is created with valid token', async () => {
    const app = await buildRegistrationApp();
    const res = await app.inject({
      method: 'POST',
      url: BASE_URL,
      headers: { authorization: `ApplePass ${AUTH_TOKEN}` },
      payload: { pushToken: PUSH_TOKEN },
    });
    expect(res.statusCode).toBe(201);
  });

  it('returns 200 when the registration already exists (idempotent)', async () => {
    mockExistingReg = {
      id: REG_ID,
      deviceLibraryIdentifier: DEVICE_LIB_ID,
      passId: PASS_ID,
      pushToken: PUSH_TOKEN,
    };
    const app = await buildRegistrationApp();
    const res = await app.inject({
      method: 'POST',
      url: BASE_URL,
      headers: { authorization: `ApplePass ${AUTH_TOKEN}` },
      payload: { pushToken: PUSH_TOKEN },
    });
    expect(res.statusCode).toBe(200);
  });
});

// ---------------------------------------------------------------------------
// ACALL-02: DELETE device registration
// ---------------------------------------------------------------------------

describe('DELETE /apple-wallet/v1/devices/:deviceLibraryId/registrations/:passTypeId/:serialNumber — ACALL-02', () => {
  beforeEach(() => {
    mockPassRow = {
      id: PASS_ID,
      tenantId: TENANT_ID,
      studentData: { authToken: AUTH_TOKEN },
    };
    mockCredRow = {
      id: CRED_ID,
      tenantId: TENANT_ID,
      platform: 'apple',
      status: 'active',
      metadata: { passTypeId: PASS_TYPE_ID, teamId: 'TEAM123456' },
    };
    mockExistingReg = null;
    mockAllRegs = [];
  });

  it('returns 401 when Authorization header is missing', async () => {
    const app = await buildRegistrationApp();
    const res = await app.inject({
      method: 'DELETE',
      url: BASE_URL,
    });
    expect(res.statusCode).toBe(401);
  });

  it('returns 401 when token does not match', async () => {
    const app = await buildRegistrationApp();
    const res = await app.inject({
      method: 'DELETE',
      url: BASE_URL,
      headers: { authorization: 'ApplePass badtoken' },
    });
    expect(res.statusCode).toBe(401);
  });

  it('returns 200 with valid token (idempotent — even if no registration exists)', async () => {
    const app = await buildRegistrationApp();
    const res = await app.inject({
      method: 'DELETE',
      url: BASE_URL,
      headers: { authorization: `ApplePass ${AUTH_TOKEN}` },
    });
    expect(res.statusCode).toBe(200);
  });
});

// ---------------------------------------------------------------------------
// ACALL-08: verifyApplePassToken — timingSafeEqual + length guard
// ---------------------------------------------------------------------------

describe('verifyApplePassToken — ACALL-08 (timingSafeEqual behavior via route 401)', () => {
  beforeEach(() => {
    mockPassRow = {
      id: PASS_ID,
      tenantId: TENANT_ID,
      studentData: { authToken: AUTH_TOKEN },
    };
    mockCredRow = {
      id: CRED_ID,
      tenantId: TENANT_ID,
      platform: 'apple',
      status: 'active',
      metadata: { passTypeId: PASS_TYPE_ID, teamId: 'TEAM123456' },
    };
    mockExistingReg = null;
    mockAllRegs = [];
  });

  it('returns 401 when token has correct prefix chars but wrong length', async () => {
    // 'short' has different length than AUTH_TOKEN — length guard fires
    const app = await buildRegistrationApp();
    const res = await app.inject({
      method: 'POST',
      url: BASE_URL,
      headers: { authorization: 'ApplePass short' },
      payload: { pushToken: PUSH_TOKEN },
    });
    expect(res.statusCode).toBe(401);
  });

  it('returns 401 when token has same length as stored token but different bytes', async () => {
    // Construct a token with same byte length as AUTH_TOKEN but different content
    const sameLength = 'x'.repeat(AUTH_TOKEN.length);
    const app = await buildRegistrationApp();
    const res = await app.inject({
      method: 'POST',
      url: BASE_URL,
      headers: { authorization: `ApplePass ${sameLength}` },
      payload: { pushToken: PUSH_TOKEN },
    });
    expect(res.statusCode).toBe(401);
  });

  it('returns 401 when pass is not found in DB (no such serialNumber)', async () => {
    mockPassRow = null;
    const app = await buildRegistrationApp();
    const res = await app.inject({
      method: 'POST',
      url: BASE_URL,
      headers: { authorization: `ApplePass ${AUTH_TOKEN}` },
      payload: { pushToken: PUSH_TOKEN },
    });
    expect(res.statusCode).toBe(401);
  });

  it('returns 401 when passTypeIdentifier does not match credential metadata', async () => {
    mockCredRow = {
      id: CRED_ID,
      tenantId: TENANT_ID,
      platform: 'apple',
      status: 'active',
      metadata: { passTypeId: 'pass.com.different.type', teamId: 'TEAM123456' },
    };
    const app = await buildRegistrationApp();
    const res = await app.inject({
      method: 'POST',
      url: BASE_URL,
      headers: { authorization: `ApplePass ${AUTH_TOKEN}` },
      payload: { pushToken: PUSH_TOKEN },
    });
    expect(res.statusCode).toBe(401);
  });
});
