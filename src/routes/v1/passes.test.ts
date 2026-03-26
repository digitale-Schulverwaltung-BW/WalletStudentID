import { describe, it, expect, vi, beforeEach } from 'vitest';
import Fastify from 'fastify';
import fp from 'fastify-plugin';
import { errorHandlerPlugin } from '../../plugins/error-handler.js';

// ---------------------------------------------------------------------------
// Module mocks — hoisted before any imports
// ---------------------------------------------------------------------------

vi.mock('../../services/pass.service.js', () => ({
  createPass: vi.fn(),
  getPass: vi.fn(),
  getPassByExternalId: vi.fn(),
  updatePass: vi.fn(),
  voidPass: vi.fn(),
}));

vi.mock('../../plugins/tenant-auth.js', () => ({
  tenantAuth: fp(async (fastify) => {
    fastify.addHook('onRequest', async (request) => {
      // Mock tenant auth — always passes, sets tenantId
      (request as unknown as { tenantId: string }).tenantId = 'test-tenant-id';
    });
  }, { name: 'tenant-auth' }),
}));

import { createPass, getPass, getPassByExternalId, updatePass, voidPass } from '../../services/pass.service.js';
import { passRoutesPlugin } from './passes.js';
import { responseSchemasPlugin } from '../../schemas/index.js';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const PASS_ID = '11111111-1111-1111-1111-111111111111';
const TENANT_ID = 'test-tenant-id';

const STUDENT_BODY = {
  first_name: 'Jane',
  last_name: 'Doe',
  student_shortcode: 'jdoe',
  short_id: 'js24',
  birthdate: '2000-01-01',
  valid_from: '2024-01-01T00:00:00Z',
  valid_until: '2025-01-01T00:00:00Z',
  school_name: 'Test School',
  school_url: 'https://school.example.com',
  verification_url: 'https://verify.example.com',
};

const MOCK_PASS_RESPONSE = {
  id: PASS_ID,
  external_id: 'ext-123',
  apple_pass_url: 'https://example.com/apple.pkpass?token=xxx',
  google_save_url: 'https://pay.google.com/gp/v/save/fake.jwt',
  expires_at: new Date(Date.now() + 86400 * 1000).toISOString(),
  status: 'active',
};

// ---------------------------------------------------------------------------
// App builder
// ---------------------------------------------------------------------------

async function buildPassApp() {
  const app = Fastify({ logger: false });

  await app.register(
    fp(
      async (fastify) => {
        fastify.decorate('db', {} as never);
        fastify.decorate('sql', {} as never);
        fastify.decorate('config', {
          DOWNLOAD_URL: 'https://api.example.com',
          STATUS_URL: 'https://api.example.com',
          LINK_SIGNING_SECRET: 'secret',
          GOOGLE_WALLET_ISSUER_ID: '12345',
          CREDENTIAL_ENCRYPTION_KEY: 'key',
        } as never);
      },
      { name: 'database' },
    ),
  );

  await app.register(errorHandlerPlugin);
  await app.register(responseSchemasPlugin);
  await app.register(passRoutesPlugin);
  await app.ready();
  return app;
}

// ---------------------------------------------------------------------------
// PATCH /v1/passes/:id
// ---------------------------------------------------------------------------

describe('PATCH /v1/passes/:id', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (updatePass as ReturnType<typeof vi.fn>).mockResolvedValue(MOCK_PASS_RESPONSE);
  });

  it('LIFE-06: returns 200 with status field in response', async () => {
    const app = await buildPassApp();
    const res = await app.inject({
      method: 'PATCH',
      url: `/v1/passes/${PASS_ID}`,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ student: STUDENT_BODY }),
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as typeof MOCK_PASS_RESPONSE;
    expect(body.status).toBe('active');
    expect(body.id).toBe(PASS_ID);
  });

  it('calls updatePass with correct arguments', async () => {
    const app = await buildPassApp();
    await app.inject({
      method: 'PATCH',
      url: `/v1/passes/${PASS_ID}`,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ student: STUDENT_BODY }),
    });

    expect(updatePass).toHaveBeenCalledWith(
      expect.anything(), // db
      PASS_ID,           // passId
      TENANT_ID,         // tenantId
      expect.anything(), // config
      STUDENT_BODY,      // student
    );
  });

  it('returns 404 when updatePass throws PASS_NOT_FOUND', async () => {
    const { AppError } = await import('../../lib/errors.js');
    (updatePass as ReturnType<typeof vi.fn>).mockRejectedValue(
      new AppError('PASS_NOT_FOUND', 'Pass not found', 404),
    );

    const app = await buildPassApp();
    const res = await app.inject({
      method: 'PATCH',
      url: `/v1/passes/${PASS_ID}`,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ student: STUDENT_BODY }),
    });

    expect(res.statusCode).toBe(404);
  });

  it('returns 409 when updatePass throws PASS_VOIDED', async () => {
    const { AppError } = await import('../../lib/errors.js');
    (updatePass as ReturnType<typeof vi.fn>).mockRejectedValue(
      new AppError('PASS_VOIDED', 'Pass is voided', 409),
    );

    const app = await buildPassApp();
    const res = await app.inject({
      method: 'PATCH',
      url: `/v1/passes/${PASS_ID}`,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ student: STUDENT_BODY }),
    });

    expect(res.statusCode).toBe(409);
  });

  it('returns 400 when student body is missing required fields', async () => {
    const app = await buildPassApp();
    const res = await app.inject({
      method: 'PATCH',
      url: `/v1/passes/${PASS_ID}`,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ student: { first_name: 'Jane' } }), // incomplete
    });

    expect(res.statusCode).toBe(400);
  });
});

// ---------------------------------------------------------------------------
// DELETE /v1/passes/:id
// ---------------------------------------------------------------------------

describe('DELETE /v1/passes/:id', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (voidPass as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);
  });

  it('LIFE-05: returns 204 No Content', async () => {
    const app = await buildPassApp();
    const res = await app.inject({
      method: 'DELETE',
      url: `/v1/passes/${PASS_ID}`,
    });

    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');
  });

  it('calls voidPass with correct arguments', async () => {
    const app = await buildPassApp();
    await app.inject({
      method: 'DELETE',
      url: `/v1/passes/${PASS_ID}`,
    });

    expect(voidPass).toHaveBeenCalledWith(
      expect.anything(), // db
      PASS_ID,           // passId
      TENANT_ID,         // tenantId
      expect.anything(), // config
    );
  });

  it('returns 404 when voidPass throws PASS_NOT_FOUND', async () => {
    const { AppError } = await import('../../lib/errors.js');
    (voidPass as ReturnType<typeof vi.fn>).mockRejectedValue(
      new AppError('PASS_NOT_FOUND', 'Pass not found', 404),
    );

    const app = await buildPassApp();
    const res = await app.inject({
      method: 'DELETE',
      url: `/v1/passes/${PASS_ID}`,
    });

    expect(res.statusCode).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// POST /v1/passes
// ---------------------------------------------------------------------------

describe('POST /v1/passes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (createPass as ReturnType<typeof vi.fn>).mockResolvedValue(MOCK_PASS_RESPONSE);
  });

  it('returns 200 with pass response', async () => {
    const app = await buildPassApp();
    const res = await app.inject({
      method: 'POST',
      url: '/v1/passes',
      payload: {
        theme_id: PASS_ID,
        external_id: 'ext-123',
        student: STUDENT_BODY,
      },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.id).toBe(PASS_ID);
    expect(body.apple_pass_url).toBeTruthy();
  });

  it('returns 400 when required fields are missing', async () => {
    const app = await buildPassApp();
    const res = await app.inject({
      method: 'POST',
      url: '/v1/passes',
      payload: { student: STUDENT_BODY }, // missing theme_id, external_id
    });

    expect(res.statusCode).toBe(400);
  });

  it('calls createPass with mapped input', async () => {
    const app = await buildPassApp();
    await app.inject({
      method: 'POST',
      url: '/v1/passes',
      payload: {
        theme_id: PASS_ID,
        external_id: 'ext-123',
        student: STUDENT_BODY,
      },
    });

    expect(createPass).toHaveBeenCalledWith(
      expect.anything(), // db
      expect.anything(), // config
      expect.objectContaining({ themeId: PASS_ID, externalId: 'ext-123' }),
      TENANT_ID,
    );
  });
});

// ---------------------------------------------------------------------------
// GET /v1/passes/:id
// ---------------------------------------------------------------------------

describe('GET /v1/passes/:id', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (getPass as ReturnType<typeof vi.fn>).mockResolvedValue(MOCK_PASS_RESPONSE);
  });

  it('returns 200 with pass data', async () => {
    const app = await buildPassApp();
    const res = await app.inject({
      method: 'GET',
      url: `/v1/passes/${PASS_ID}`,
    });

    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body).id).toBe(PASS_ID);
  });

  it('returns 404 when pass not found', async () => {
    const { AppError } = await import('../../lib/errors.js');
    (getPass as ReturnType<typeof vi.fn>).mockRejectedValue(
      new AppError('PASS_NOT_FOUND', 'Pass not found', 404),
    );
    const app = await buildPassApp();
    const res = await app.inject({
      method: 'GET',
      url: `/v1/passes/${PASS_ID}`,
    });

    expect(res.statusCode).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// GET /v1/passes/by-external-id/:externalId
// ---------------------------------------------------------------------------

describe('GET /v1/passes/by-external-id/:externalId', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (getPassByExternalId as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: PASS_ID,
      status: 'active',
      external_id: 'ext-123',
      apple_status: 'success',
      google_status: 'success',
      created_at: new Date().toISOString(),
    });
  });

  it('returns 200 with pass lookup result', async () => {
    const app = await buildPassApp();
    const res = await app.inject({
      method: 'GET',
      url: '/v1/passes/by-external-id/ext-123',
    });

    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body).external_id).toBe('ext-123');
  });

  it('returns 404 when not found', async () => {
    const { AppError } = await import('../../lib/errors.js');
    (getPassByExternalId as ReturnType<typeof vi.fn>).mockRejectedValue(
      new AppError('PASS_NOT_FOUND', 'Pass not found', 404),
    );
    const app = await buildPassApp();
    const res = await app.inject({
      method: 'GET',
      url: '/v1/passes/by-external-id/missing',
    });

    expect(res.statusCode).toBe(404);
  });
});
