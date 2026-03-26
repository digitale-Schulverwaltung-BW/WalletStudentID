import { describe, it, expect, vi, beforeEach } from 'vitest';
import Fastify from 'fastify';

vi.mock('../../services/api-key.service.js', () => ({
  createApiKey: vi.fn(),
  listApiKeys: vi.fn(),
  revokeApiKey: vi.fn(),
}));

vi.mock('../../services/tenant.service.js', () => ({
  getTenant: vi.fn().mockResolvedValue({ id: 'tenant-uuid', name: 'Test' }),
}));

import { createApiKey, listApiKeys, revokeApiKey } from '../../services/api-key.service.js';
import { apiKeyRoutesPlugin } from './api-keys.js';
import { responseSchemasPlugin } from '../../schemas/index.js';
import { errorHandlerPlugin } from '../../plugins/error-handler.js';

const TENANT_ID = '11111111-1111-1111-1111-111111111111';
const KEY_ID = '22222222-2222-2222-2222-222222222222';

const API_KEY = {
  id: KEY_ID,
  tenantId: TENANT_ID,
  name: 'Test Key',
  keyPrefix: 'wsi_test',
  rawKey: 'wsi_test_full_key_value',
  createdAt: new Date().toISOString(),
};

async function buildApp() {
  const app = Fastify();
  app.decorate('db', {} as never);
  await app.register(responseSchemasPlugin);
  await app.register(errorHandlerPlugin);
  await app.register(apiKeyRoutesPlugin, { prefix: '/v1' });
  return app;
}

beforeEach(() => vi.clearAllMocks());

describe('POST /v1/tenants/:tenantId/api-keys', () => {
  it('returns 201 with created API key including raw key', async () => {
    vi.mocked(createApiKey).mockResolvedValue(API_KEY as never);
    const app = await buildApp();

    const res = await app.inject({
      method: 'POST',
      url: `/v1/tenants/${TENANT_ID}/api-keys`,
      payload: { name: 'Test Key' },
    });

    expect(res.statusCode).toBe(201);
    const body = JSON.parse(res.body);
    expect(body).toMatchObject({ name: 'Test Key', key: 'wsi_test_full_key_value' });
  });

  it('returns 400 when name is missing', async () => {
    const app = await buildApp();

    const res = await app.inject({
      method: 'POST',
      url: `/v1/tenants/${TENANT_ID}/api-keys`,
      payload: {},
    });

    expect(res.statusCode).toBe(400);
  });
});

describe('GET /v1/tenants/:tenantId/api-keys', () => {
  it('returns 200 with list of API keys', async () => {
    vi.mocked(listApiKeys).mockResolvedValue([
      { id: KEY_ID, tenantId: TENANT_ID, name: 'Test', keyPrefix: 'wsi_test', keyLast4: 'abcd', status: 'active', createdAt: new Date().toISOString(), lastUsedAt: null, revokedAt: null },
    ] as never);
    const app = await buildApp();

    const res = await app.inject({
      method: 'GET',
      url: `/v1/tenants/${TENANT_ID}/api-keys`,
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.apiKeys).toHaveLength(1);
  });
});

describe('DELETE /v1/tenants/:tenantId/api-keys/:keyId', () => {
  it('returns 200 with revoked key', async () => {
    vi.mocked(revokeApiKey).mockResolvedValue({ id: KEY_ID, tenantId: TENANT_ID, name: 'Test', keyPrefix: 'wsi_test', last4: 'abcd', revokedAt: new Date().toISOString(), createdAt: new Date().toISOString() } as never);
    const app = await buildApp();

    const res = await app.inject({
      method: 'DELETE',
      url: `/v1/tenants/${TENANT_ID}/api-keys/${KEY_ID}`,
    });

    expect(res.statusCode).toBe(200);
  });

  it('returns 404 when key not found', async () => {
    const { NotFoundError } = await import('../../lib/errors.js');
    vi.mocked(revokeApiKey).mockRejectedValue(new NotFoundError('API_KEY_NOT_FOUND', 'Not found'));
    const app = await buildApp();

    const res = await app.inject({
      method: 'DELETE',
      url: `/v1/tenants/${TENANT_ID}/api-keys/${KEY_ID}`,
    });

    expect(res.statusCode).toBe(404);
  });
});
