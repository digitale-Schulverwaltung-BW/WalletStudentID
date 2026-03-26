import { describe, it, expect, vi, beforeEach } from 'vitest';
import Fastify from 'fastify';

vi.mock('../../services/credential.service.js', () => ({
  uploadAppleCredential: vi.fn(),
  uploadGoogleCredential: vi.fn(),
  uploadApnsCredential: vi.fn(),
  getCredentialStatus: vi.fn(),
  activatePendingCredential: vi.fn(),
}));

import {
  uploadGoogleCredential,
  getCredentialStatus,
  activatePendingCredential,
} from '../../services/credential.service.js';
import { credentialRoutesPlugin } from './credentials.js';
import { responseSchemasPlugin } from '../../schemas/index.js';
import { errorHandlerPlugin } from '../../plugins/error-handler.js';

const TENANT_ID = '11111111-1111-1111-1111-111111111111';
const CRED_ID = '22222222-2222-2222-2222-222222222222';
const NOW = new Date().toISOString();

const CRED_RESPONSE = {
  id: CRED_ID,
  platform: 'google',
  status: 'active',
  metadata: { clientEmail: 'svc@test.iam.gserviceaccount.com', projectId: 'test' },
  createdAt: NOW,
  updatedAt: NOW,
};

async function buildApp() {
  const app = Fastify();
  app.decorate('db', {} as never);
  await app.register(responseSchemasPlugin);
  await app.register(errorHandlerPlugin);
  await app.register(credentialRoutesPlugin, { prefix: '/v1' });
  return app;
}

beforeEach(() => vi.clearAllMocks());

describe('POST /v1/tenants/:tenantId/credentials/google', () => {
  it('returns 201 with credential response', async () => {
    vi.mocked(uploadGoogleCredential).mockResolvedValue(CRED_RESPONSE as never);
    const app = await buildApp();

    const res = await app.inject({
      method: 'POST',
      url: `/v1/tenants/${TENANT_ID}/credentials/google`,
      payload: {
        credentials: {
          type: 'service_account',
          project_id: 'test',
          client_email: 'svc@test.iam.gserviceaccount.com',
          private_key: 'key',
          private_key_id: 'kid',
        },
      },
    });

    expect(res.statusCode).toBe(201);
    expect(JSON.parse(res.body)).toMatchObject({ platform: 'google' });
  });

  it('returns 400 when credentials field is missing', async () => {
    const app = await buildApp();

    const res = await app.inject({
      method: 'POST',
      url: `/v1/tenants/${TENANT_ID}/credentials/google`,
      payload: {},
    });

    expect(res.statusCode).toBe(400);
  });
});

describe('GET /v1/tenants/:tenantId/credentials', () => {
  it('returns 200 with credential status by platform', async () => {
    vi.mocked(getCredentialStatus).mockResolvedValue({
      apple: [{ ...CRED_RESPONSE, platform: 'apple' }],
      google: [CRED_RESPONSE],
    } as never);
    const app = await buildApp();

    const res = await app.inject({
      method: 'GET',
      url: `/v1/tenants/${TENANT_ID}/credentials`,
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.apple).toHaveLength(1);
    expect(body.google).toHaveLength(1);
  });
});

describe('POST /v1/tenants/:tenantId/credentials/:credentialId/activate', () => {
  it('returns 200 with activated credential', async () => {
    vi.mocked(activatePendingCredential).mockResolvedValue({
      ...CRED_RESPONSE,
      status: 'active',
    } as never);
    const app = await buildApp();

    const res = await app.inject({
      method: 'POST',
      url: `/v1/tenants/${TENANT_ID}/credentials/${CRED_ID}/activate`,
    });

    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body)).toMatchObject({ status: 'active' });
  });

  it('returns 404 when credential not found', async () => {
    const { NotFoundError } = await import('../../lib/errors.js');
    vi.mocked(activatePendingCredential).mockRejectedValue(
      new NotFoundError('CREDENTIAL_NOT_FOUND', 'Not found'),
    );
    const app = await buildApp();

    const res = await app.inject({
      method: 'POST',
      url: `/v1/tenants/${TENANT_ID}/credentials/${CRED_ID}/activate`,
    });

    expect(res.statusCode).toBe(404);
  });
});
