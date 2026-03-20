import { describe, it, expect, vi, beforeEach } from 'vitest';
import Fastify from 'fastify';
import fp from 'fastify-plugin';
import { errorHandlerPlugin } from '../../plugins/error-handler.js';
import { adminApiApiKeysRoutes } from './api-keys.js';
import { responseSchemasPlugin } from '../../schemas/index.js';
import {
  listApiKeys,
  createApiKey,
  revokeApiKey,
} from '../../services/api-key.service.js';

// ---------------------------------------------------------------------------
// KEYS-01: List API keys (masked)
// KEYS-02: Create API key (raw key in response)
// KEYS-03: Revoke API key
// ---------------------------------------------------------------------------

vi.mock('../../services/api-key.service.js', () => ({
  listApiKeys: vi.fn(),
  createApiKey: vi.fn(),
  revokeApiKey: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

const TENANT_ID = 'tenant-uuid-1234-5678-abcd';
const KEY_ID = 'key-uuid-5678';

const mockKeyListItem = {
  id: KEY_ID,
  name: 'Test Key',
  keyPrefix: 'wsi_live_abc',
  keyLast4: 'xyz1',
  status: 'active' as const,
  lastUsedAt: null,
  createdAt: new Date('2026-01-01'),
  revokedAt: null,
};

const mockCreateResult = {
  id: KEY_ID,
  tenantId: TENANT_ID,
  name: 'Test Key',
  keyPrefix: 'wsi_live_abc',
  keyLast4: 'xyz1',
  rawKey: 'wsi_live_abcdefghijklmnopqrstuvwxyz12',
  createdAt: new Date('2026-01-01'),
};

function buildApp(role: 'platform_admin' | 'tenant_admin' = 'platform_admin') {
  return async () => {
    const app = Fastify({ logger: false });

    await app.register(
      fp(
        async (fastify) => {
          fastify.decorate('db', {} as never);
          fastify.decorate('config', {} as never);
        },
        { name: 'database' },
      ),
    );

    app.addHook('onRequest', async (request) => {
      (request as unknown as { adminSession: { role: string } }).adminSession = { role };
    });

    await app.register(errorHandlerPlugin);
    await app.register(responseSchemasPlugin);
    await app.register(adminApiApiKeysRoutes, { prefix: '/admin/api' });
    await app.ready();
    return app;
  };
}

describe('GET /admin/api/tenants/:tenantId/api-keys', () => {
  it('KEYS-01: returns masked key list', async () => {
    vi.mocked(listApiKeys).mockResolvedValue([mockKeyListItem]);

    const build = buildApp();
    const app = await build();

    const res = await app.inject({
      method: 'GET',
      url: `/admin/api/tenants/${TENANT_ID}/api-keys`,
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as { keys: typeof mockKeyListItem[] };
    expect(Array.isArray(body.keys)).toBe(true);
    expect(body.keys).toHaveLength(1);
    expect(body.keys[0].keyPrefix).toBe('wsi_live_abc');
    expect(body.keys[0].keyLast4).toBe('xyz1');
    // rawKey must NOT be in the list response
    expect(JSON.stringify(body.keys[0])).not.toContain('rawKey');
    expect(listApiKeys).toHaveBeenCalledWith(expect.anything(), TENANT_ID);
  });

  it('KEYS-01: returns 403 for tenant_admin role', async () => {
    const build = buildApp('tenant_admin');
    const app = await build();

    const res = await app.inject({
      method: 'GET',
      url: `/admin/api/tenants/${TENANT_ID}/api-keys`,
    });

    expect(res.statusCode).toBe(403);
  });
});

describe('POST /admin/api/tenants/:tenantId/api-keys', () => {
  it('KEYS-02: returns full raw key in response', async () => {
    vi.mocked(createApiKey).mockResolvedValue(mockCreateResult);

    const build = buildApp();
    const app = await build();

    const res = await app.inject({
      method: 'POST',
      url: `/admin/api/tenants/${TENANT_ID}/api-keys`,
      payload: { name: 'Test Key' },
    });

    expect(res.statusCode).toBe(201);
    const body = JSON.parse(res.body) as { key: typeof mockCreateResult };
    expect(body.key).toBeDefined();
    expect(body.key.rawKey).toBe(mockCreateResult.rawKey);
    expect(createApiKey).toHaveBeenCalledWith(expect.anything(), TENANT_ID, 'Test Key');
  });

  it('KEYS-02: response includes keyLast4 for masking display', async () => {
    vi.mocked(createApiKey).mockResolvedValue(mockCreateResult);

    const build = buildApp();
    const app = await build();

    const res = await app.inject({
      method: 'POST',
      url: `/admin/api/tenants/${TENANT_ID}/api-keys`,
      payload: { name: 'Test Key' },
    });

    expect(res.statusCode).toBe(201);
    const body = JSON.parse(res.body) as { key: typeof mockCreateResult };
    expect(body.key.keyLast4).toBe('xyz1');
    expect(body.key.keyPrefix).toBe('wsi_live_abc');
  });

  it('KEYS-02: succeeds with no body, defaults name to API Key', async () => {
    vi.mocked(createApiKey).mockResolvedValue(mockCreateResult);

    const build = buildApp();
    const app = await build();

    const res = await app.inject({
      method: 'POST',
      url: `/admin/api/tenants/${TENANT_ID}/api-keys`,
    });

    expect(res.statusCode).toBe(201);
    const body = JSON.parse(res.body) as { key: typeof mockCreateResult };
    expect(body.key).toBeDefined();
    expect(body.key.rawKey).toBe(mockCreateResult.rawKey);
    expect(createApiKey).toHaveBeenCalledWith(expect.anything(), TENANT_ID, 'API Key');
  });

  it('KEYS-02: returns 403 for tenant_admin role', async () => {
    const build = buildApp('tenant_admin');
    const app = await build();

    const res = await app.inject({
      method: 'POST',
      url: `/admin/api/tenants/${TENANT_ID}/api-keys`,
      payload: { name: 'Test Key' },
    });

    expect(res.statusCode).toBe(403);
  });
});

describe('DELETE /admin/api/tenants/:tenantId/api-keys/:keyId', () => {
  it('KEYS-03: revokes key, returns 200', async () => {
    vi.mocked(revokeApiKey).mockResolvedValue({
      id: KEY_ID,
      keyPrefix: 'wsi_live_abc',
      revokedAt: new Date('2026-01-02'),
    });

    const build = buildApp();
    const app = await build();

    const res = await app.inject({
      method: 'DELETE',
      url: `/admin/api/tenants/${TENANT_ID}/api-keys/${KEY_ID}`,
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as { revoked: boolean };
    expect(body.revoked).toBe(true);
    expect(revokeApiKey).toHaveBeenCalledWith(expect.anything(), TENANT_ID, KEY_ID);
  });

  it('KEYS-03: returns 403 for tenant_admin role', async () => {
    const build = buildApp('tenant_admin');
    const app = await build();

    const res = await app.inject({
      method: 'DELETE',
      url: `/admin/api/tenants/${TENANT_ID}/api-keys/${KEY_ID}`,
    });

    expect(res.statusCode).toBe(403);
  });
});
