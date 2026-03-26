import { describe, it, expect, vi, beforeEach } from 'vitest';
import Fastify from 'fastify';
import fp from 'fastify-plugin';

// ---------------------------------------------------------------------------
// Module mocks
// ---------------------------------------------------------------------------

vi.mock('../../lib/link-tokens.js', () => ({
  verifyDownloadToken: vi.fn(),
  buildAppleDownloadUrl: vi.fn(),
  LINK_TTL_SECONDS: 86400,
}));

vi.mock('../../lib/encryption.js', () => ({
  decryptFromDb: vi.fn().mockReturnValue(
    Buffer.from(JSON.stringify({ p12: 'base64data', passphrase: 'test' })),
  ),
}));

vi.mock('../../lib/signers/apple.signer.js', () => ({
  generateApplePkpass: vi.fn().mockResolvedValue(Buffer.from('fake-pkpass')),
}));

vi.mock('../../services/theme.service.js', () => ({
  getTheme: vi.fn().mockResolvedValue({
    config: {
      positions: {},
      colors: { background: '#000', foreground: '#fff', label: '#ccc' },
    },
  }),
}));

vi.mock('../../lib/wwdr.js', () => ({
  loadWwdrPem: vi.fn().mockReturnValue('fake-pem'),
}));

vi.mock('../../config.js', () => ({
  appleWebServiceURL: vi.fn().mockReturnValue('https://example.com/apple-wallet/'),
}));

vi.mock('drizzle-orm', () => ({
  eq: vi.fn((...args: unknown[]) => args),
  and: vi.fn((...args: unknown[]) => args),
  isNull: vi.fn((col: unknown) => col),
}));

vi.mock('../../db/schema.js', () => ({
  passes: { id: 'id', tenantId: 'tenantId', status: 'status', appleDownloadedAt: 'appleDownloadedAt' },
  tenantCredentials: { tenantId: 'tenantId', platform: 'platform', status: 'status' },
}));

// ---------------------------------------------------------------------------
// Imports (after mocks)
// ---------------------------------------------------------------------------

import { verifyDownloadToken } from '../../lib/link-tokens.js';
import passDownloadRoutes from './passes-download.js';
import { errorHandlerPlugin } from '../../plugins/error-handler.js';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const PASS_ID = '11111111-1111-1111-1111-111111111111';

const validPassRow = {
  id: PASS_ID,
  tenantId: 'tenant-1',
  themeId: 'theme-1',
  externalId: 'ext-1',
  status: 'active',
  appleStatus: 'success',
  studentData: {
    first_name: 'Jane',
    last_name: 'Doe',
    student_shortcode: 'jdoe',
    short_id: 'JD01',
    birthdate: '2000-01-01',
    valid_from: '2024-01-01',
    valid_until: '2025-01-01',
    school_name: 'Test School',
    school_url: 'https://school.example.com',
    verification_url: 'https://verify.example.com',
    authToken: 'auth-tok',
    logo_url: 'https://cdn.example.com/logo.png',
  },
};

const validCredRow = {
  id: 'cred-1',
  tenantId: 'tenant-1',
  platform: 'apple',
  status: 'active',
  metadata: { passTypeId: 'pass.com.example', teamId: 'TEAM123456' },
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function buildApp(passRow: object | null, credRow: object | null) {
  const app = Fastify();

  const mockDb = {
    select: vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn()
            .mockResolvedValueOnce(passRow ? [passRow] : [])
            .mockResolvedValueOnce(credRow ? [credRow] : []),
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

  // Register fake 'database' plugin to satisfy fp dependency
  await app.register(fp(async (instance) => {
    instance.decorate('db', mockDb);
  }, { name: 'database' }));
  app.decorate('config', {
    LINK_SIGNING_SECRET: 'test-secret',
    WALLET_BASE_URL: 'https://example.com/',
    VERIFICATION_ID_FIELD: 'external_id',
  });

  await app.register(errorHandlerPlugin);
  await app.register(passDownloadRoutes);
  return app;
}

const VALID_TOKEN = 'valid-token-base64';
const URL = `/v1/passes/${PASS_ID}/apple.pkpass?token=${VALID_TOKEN}`;

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(verifyDownloadToken).mockReturnValue({ valid: true, passId: PASS_ID });
});

describe('GET /v1/passes/:id/apple.pkpass', () => {
  it('returns 200 with pkpass content type for valid token and pass', async () => {
    const app = await buildApp(validPassRow, validCredRow);
    const res = await app.inject({ method: 'GET', url: URL });

    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('application/vnd.apple.pkpass');
    expect(res.headers['content-disposition']).toContain('.pkpass');
  });

  it('returns 410 EXPIRED_LINK when token is invalid', async () => {
    vi.mocked(verifyDownloadToken).mockReturnValue({ valid: false, passId: undefined } as never);
    const app = await buildApp(validPassRow, validCredRow);
    const res = await app.inject({ method: 'GET', url: URL });

    expect(res.statusCode).toBe(410);
    expect(JSON.parse(res.body)).toMatchObject({ error: { code: 'EXPIRED_LINK' } });
  });

  it('returns 410 EXPIRED_LINK when token passId mismatches URL param', async () => {
    vi.mocked(verifyDownloadToken).mockReturnValue({ valid: true, passId: 'wrong-id' });
    const app = await buildApp(validPassRow, validCredRow);
    const res = await app.inject({ method: 'GET', url: URL });

    expect(res.statusCode).toBe(410);
  });

  it('returns 410 EXPIRED_LINK when pass not found', async () => {
    const app = await buildApp(null, null);
    const res = await app.inject({ method: 'GET', url: URL });

    expect(res.statusCode).toBe(410);
  });

  it('LIFE-05: returns 410 EXPIRED_LINK when pass is voided', async () => {
    const voidedPass = { ...validPassRow, status: 'voided', voidedAt: new Date() };
    const app = await buildApp(voidedPass, validCredRow);
    const res = await app.inject({ method: 'GET', url: URL });

    expect(res.statusCode).toBe(410);
    expect(JSON.parse(res.body)).toMatchObject({ error: { code: 'EXPIRED_LINK' } });
  });

  it('returns 422 when appleStatus is not success', async () => {
    const failedPass = { ...validPassRow, appleStatus: 'failed' };
    const app = await buildApp(failedPass, validCredRow);
    const res = await app.inject({ method: 'GET', url: URL });

    expect(res.statusCode).toBe(422);
    expect(JSON.parse(res.body)).toMatchObject({ error: { code: 'APPLE_PASS_UNAVAILABLE' } });
  });

  it('returns 503 when no Apple credential found', async () => {
    const app = await buildApp(validPassRow, null);
    const res = await app.inject({ method: 'GET', url: URL });

    expect(res.statusCode).toBe(503);
    expect(JSON.parse(res.body)).toMatchObject({ error: { code: 'CREDENTIAL_NOT_FOUND' } });
  });
});
