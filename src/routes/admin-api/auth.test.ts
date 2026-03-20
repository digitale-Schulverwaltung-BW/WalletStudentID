import { describe, it, expect, vi, beforeEach } from 'vitest';
import Fastify from 'fastify';
import fp from 'fastify-plugin';
import { errorHandlerPlugin } from '../../plugins/error-handler.js';
import { adminApiAuthRoutes } from './auth.js';
import { verifyApiKey } from '../../services/api-key.service.js';
import { responseSchemasPlugin } from '../../schemas/index.js';

// ---------------------------------------------------------------------------
// AUTH-01: Platform admin login
// AUTH-02: Tenant admin login
// AUTH-03: Raw key never exposed in response
// ---------------------------------------------------------------------------

vi.mock('../../services/api-key.service.js', () => ({
  verifyApiKey: vi.fn(),
}));

const PLATFORM_ADMIN_KEY = 'test-platform-key';
const JWT_ADMIN_SECRET = 'test-secret-32-chars-minimum!!';

const mockTenantIdentity = {
  tenantId: 'tenant-uuid-123',
  tenantName: 'Test School',
  tenantSlug: 'test-school',
};

function buildAuthApp() {
  return async () => {
    const app = Fastify({ logger: false });

    await app.register(
      fp(
        async (fastify) => {
          fastify.decorate('db', {} as never);
          fastify.decorate('config', {
            PLATFORM_ADMIN_KEY,
            JWT_ADMIN_SECRET,
          } as never);
        },
        { name: 'database' },
      ),
    );

    await app.register(errorHandlerPlugin);
    await app.register(responseSchemasPlugin);
    await app.register(adminApiAuthRoutes, { prefix: '/admin/api' });
    await app.ready();
    return app;
  };
}

describe('POST /admin/api/auth/login', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('AUTH-01: returns 200 with token and platform_admin role for valid PLATFORM_ADMIN_KEY', async () => {
    const build = buildAuthApp();
    const app = await build();

    const res = await app.inject({
      method: 'POST',
      url: '/admin/api/auth/login',
      payload: { key: PLATFORM_ADMIN_KEY },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as {
      token: string;
      role: string;
      tenant_id: string | null;
      tenant_slug: string | null;
    };
    expect(body.role).toBe('platform_admin');
    expect(body.tenant_id).toBeNull();
    expect(body.tenant_slug).toBeNull();
    expect(typeof body.token).toBe('string');
  });

  it('AUTH-02: returns 200 with token and tenant_admin role for valid tenant API key', async () => {
    vi.mocked(verifyApiKey).mockResolvedValue(mockTenantIdentity);

    const build = buildAuthApp();
    const app = await build();

    const res = await app.inject({
      method: 'POST',
      url: '/admin/api/auth/login',
      payload: { key: 'valid-tenant-api-key' },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as {
      token: string;
      role: string;
      tenant_id: string | null;
      tenant_slug: string | null;
    };
    expect(body.role).toBe('tenant_admin');
    expect(body.tenant_id).toBe('tenant-uuid-123');
    expect(body.tenant_slug).toBe('test-school');
    expect(typeof body.token).toBe('string');
  });

  it('returns 401 with INVALID_KEY code for unknown key', async () => {
    vi.mocked(verifyApiKey).mockResolvedValue(null);

    const build = buildAuthApp();
    const app = await build();

    const res = await app.inject({
      method: 'POST',
      url: '/admin/api/auth/login',
      payload: { key: 'totally-wrong-key' },
    });

    expect(res.statusCode).toBe(401);
    const body = JSON.parse(res.body) as { error: { code: string } };
    expect(body.error.code).toBe('INVALID_KEY');
  });

  it('returns 400 for empty body (schema validation)', async () => {
    const build = buildAuthApp();
    const app = await build();

    const res = await app.inject({
      method: 'POST',
      url: '/admin/api/auth/login',
      payload: {},
    });

    expect(res.statusCode).toBe(400);
  });

  it('AUTH-03: response body never contains a "key" field', async () => {
    vi.mocked(verifyApiKey).mockResolvedValue(mockTenantIdentity);

    const build = buildAuthApp();
    const app = await build();

    // Test with platform admin key
    const platformRes = await app.inject({
      method: 'POST',
      url: '/admin/api/auth/login',
      payload: { key: PLATFORM_ADMIN_KEY },
    });
    expect(platformRes.body).not.toContain('"key"');

    // Test with tenant key
    const tenantRes = await app.inject({
      method: 'POST',
      url: '/admin/api/auth/login',
      payload: { key: 'valid-tenant-api-key' },
    });
    expect(tenantRes.body).not.toContain('"key"');
  });

  it('returns a valid JWT (3 dot-separated base64 segments)', async () => {
    const build = buildAuthApp();
    const app = await build();

    const res = await app.inject({
      method: 'POST',
      url: '/admin/api/auth/login',
      payload: { key: PLATFORM_ADMIN_KEY },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as { token: string };
    const parts = body.token.split('.');
    expect(parts).toHaveLength(3);
    // Each part is a base64url string (non-empty)
    parts.forEach((part) => {
      expect(part.length).toBeGreaterThan(0);
      expect(part).toMatch(/^[A-Za-z0-9_-]+$/);
    });
  });
});
