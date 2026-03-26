import { describe, it, expect, vi } from 'vitest';
import Fastify from 'fastify';
import fp from 'fastify-plugin';
import { errorHandlerPlugin } from '../../../plugins/error-handler.js';

// ---------------------------------------------------------------------------
// Module mocks — must be hoisted before any imports that use them
// ---------------------------------------------------------------------------

vi.mock('../../../lib/signers/apple.signer.js', () => ({
  generateApplePkpass: vi.fn().mockResolvedValue(Buffer.from('FAKE_PKPASS_BINARY')),
}));

vi.mock('../../../lib/encryption.js', () => ({
  decryptFromDb: vi.fn().mockReturnValue(
    Buffer.from(
      JSON.stringify({
        p12: Buffer.alloc(0).toString('base64'),
        passphrase: 'fake-passphrase',
      }),
    ),
  ),
}));

vi.mock('../../../services/theme.service.js', () => ({
  getTheme: vi.fn().mockResolvedValue({
    id: 'theme-id',
    config: {
      positions: {},
      colors: { background: '#ffffff', foreground: '#000000', label: '#aaaaaa' },
    },
  }),
}));

// Mock the file reading for wwdr-g4.pem
vi.mock('node:fs', () => ({
  readFileSync: vi.fn().mockReturnValue(Buffer.from('FAKE_PEM_CONTENT')),
}));

import { latestPassRoutesPlugin } from './latest-pass.js';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const PASS_ID = '11111111-1111-1111-1111-111111111111';
const TENANT_ID = '22222222-2222-2222-2222-222222222222';
const PASS_TYPE_ID = 'pass.com.example.student';
const AUTH_TOKEN = 'valid-auth-token';
const UPDATED_AT = new Date('2024-06-01T10:00:00Z');

const BASE_URL = `/apple-wallet/v1/passes/${PASS_TYPE_ID}/${PASS_ID}`;

// ---------------------------------------------------------------------------
// Mock DB builder
// ---------------------------------------------------------------------------

function buildMockDbForLatestPass(opts: {
  passRow: object | null;
  credRow: object | null;
}) {
  let selectCallCount = 0;

  const mockDb = {
    select: vi.fn().mockImplementation(() => {
      selectCallCount++;
      const call = selectCallCount;

      const buildChain = (resultFn: () => Promise<unknown>) => ({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockImplementation(() => resultFn()),
          }),
        }),
      });

      if (call === 1) {
        // First select: lookup pass by id (verifyApplePassToken → pass)
        return buildChain(() =>
          Promise.resolve(opts.passRow ? [opts.passRow] : []),
        );
      }
      if (call === 2) {
        // Second select: lookup tenant credential (verifyApplePassToken → cred for passTypeId check)
        return buildChain(() =>
          Promise.resolve(opts.credRow ? [opts.credRow] : []),
        );
      }
      // Third select: load apple cred for decryption in latest-pass handler
      return buildChain(() =>
        Promise.resolve(opts.credRow ? [opts.credRow] : []),
      );
    }),
  };

  return mockDb;
}

async function buildLatestPassApp(opts: {
  passRow: object | null;
  credRow: object | null;
}) {
  const app = Fastify({ logger: false });

  await app.register(
    fp(
      async (fastify) => {
        const mockDb = buildMockDbForLatestPass(opts);
        fastify.decorate('db', mockDb as never);
        fastify.decorate('sql', {} as never);
        fastify.decorate('config', {
          WALLET_BASE_URL: 'https://example.com/',
          CREDENTIAL_ENCRYPTION_KEY: 'test-key',
        } as never);
      },
      { name: 'database' },
    ),
  );

  await app.register(errorHandlerPlugin);
  await app.register(latestPassRoutesPlugin);
  await app.ready();
  return app;
}

// ---------------------------------------------------------------------------
// Test fixtures
// ---------------------------------------------------------------------------

const validPassRow = {
  id: PASS_ID,
  tenantId: TENANT_ID,
  themeId: 'theme-uuid',
  updatedAt: UPDATED_AT,
  studentData: {
    authToken: AUTH_TOKEN,
    first_name: 'Jane',
    last_name: 'Doe',
    student_shortcode: 'jdoe',
    birthdate: '2000-01-01',
    valid_from: '2024-01-01',
    valid_until: '2025-01-01',
    school_name: 'Test School',
    school_url: 'https://school.example.com',
    verification_url: 'https://verify.example.com',
    logo_url: 'https://cdn.example.com/logo.png',
  },
};

const validCredRow = {
  id: '33333333-3333-3333-3333-333333333333',
  tenantId: TENANT_ID,
  platform: 'apple',
  status: 'active',
  encryptedData: 'enc',
  iv: 'iv',
  authTag: 'tag',
  metadata: { passTypeId: PASS_TYPE_ID, teamId: 'TEAM123456' },
};

// ---------------------------------------------------------------------------
// ACALL-04: GET /apple-wallet/v1/passes/:passTypeId/:serialNumber
// ---------------------------------------------------------------------------

describe('GET /apple-wallet/v1/passes/:passTypeId/:serialNumber — ACALL-04', () => {
  it('returns 401 when Authorization header is missing', async () => {
    const app = await buildLatestPassApp({
      passRow: validPassRow,
      credRow: validCredRow,
    });
    const res = await app.inject({ method: 'GET', url: BASE_URL });
    expect(res.statusCode).toBe(401);
  });

  it('returns 401 when token does not match stored authToken', async () => {
    const app = await buildLatestPassApp({
      passRow: validPassRow,
      credRow: validCredRow,
    });
    const res = await app.inject({
      method: 'GET',
      url: BASE_URL,
      headers: { authorization: 'ApplePass wrong-token' },
    });
    expect(res.statusCode).toBe(401);
  });

  it('returns 401 when pass is not found', async () => {
    const app = await buildLatestPassApp({
      passRow: null,
      credRow: validCredRow,
    });
    const res = await app.inject({
      method: 'GET',
      url: BASE_URL,
      headers: { authorization: `ApplePass ${AUTH_TOKEN}` },
    });
    expect(res.statusCode).toBe(401);
  });

  it('returns 304 when If-Modified-Since is after pass.updatedAt', async () => {
    const app = await buildLatestPassApp({
      passRow: validPassRow,
      credRow: validCredRow,
    });
    // Pass was updated at 2024-06-01; provide If-Modified-Since after that
    const laterDate = new Date('2024-12-01T00:00:00Z');
    const res = await app.inject({
      method: 'GET',
      url: BASE_URL,
      headers: {
        authorization: `ApplePass ${AUTH_TOKEN}`,
        'if-modified-since': laterDate.toUTCString(),
      },
    });
    expect(res.statusCode).toBe(304);
  });

  it('returns 200 with pkpass content-type and Last-Modified header when valid', async () => {
    const app = await buildLatestPassApp({
      passRow: validPassRow,
      credRow: validCredRow,
    });
    const res = await app.inject({
      method: 'GET',
      url: BASE_URL,
      headers: { authorization: `ApplePass ${AUTH_TOKEN}` },
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('application/vnd.apple.pkpass');
    expect(res.headers['last-modified']).toBeDefined();
  });

  it('returns 200 when If-Modified-Since is before pass.updatedAt (pass has changed)', async () => {
    const app = await buildLatestPassApp({
      passRow: validPassRow,
      credRow: validCredRow,
    });
    // Pass was updated at 2024-06-01; provide If-Modified-Since before that
    const earlierDate = new Date('2024-01-01T00:00:00Z');
    const res = await app.inject({
      method: 'GET',
      url: BASE_URL,
      headers: {
        authorization: `ApplePass ${AUTH_TOKEN}`,
        'if-modified-since': earlierDate.toUTCString(),
      },
    });
    expect(res.statusCode).toBe(200);
  });

  it('Last-Modified header matches pass.updatedAt in RFC 1123 format', async () => {
    const app = await buildLatestPassApp({
      passRow: validPassRow,
      credRow: validCredRow,
    });
    const res = await app.inject({
      method: 'GET',
      url: BASE_URL,
      headers: { authorization: `ApplePass ${AUTH_TOKEN}` },
    });
    expect(res.statusCode).toBe(200);
    const lastModified = res.headers['last-modified'] as string;
    // Should parse to the same moment as UPDATED_AT
    expect(new Date(lastModified).getTime()).toBe(UPDATED_AT.getTime());
  });

  it('LIFE-05: returns 200 with voided pkpass when pass status is voided', async () => {
    const voidedPassRow = {
      ...validPassRow,
      status: 'voided',
      voidedAt: new Date(),
    };
    const app = await buildLatestPassApp({
      passRow: voidedPassRow,
      credRow: validCredRow,
    });
    const res = await app.inject({
      method: 'GET',
      url: BASE_URL,
      headers: { authorization: `ApplePass ${AUTH_TOKEN}` },
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('application/vnd.apple.pkpass');
  });
});
