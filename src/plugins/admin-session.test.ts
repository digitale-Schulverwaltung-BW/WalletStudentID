import { describe, it, expect } from 'vitest';
import Fastify from 'fastify';
import fp from 'fastify-plugin';
import jwt from 'jsonwebtoken';
import { errorHandlerPlugin } from './error-handler.js';
import { adminSessionPlugin } from './admin-session.js';

// ---------------------------------------------------------------------------
// AUTH-04: admin session onRequest hook (JWT validation scoped to /admin/api/)
// ---------------------------------------------------------------------------

const JWT_ADMIN_SECRET = 'test-secret';

function buildSessionApp() {
  return async () => {
    const app = Fastify({ logger: false });

    await app.register(
      fp(
        async (fastify) => {
          fastify.decorate('config', {
            JWT_ADMIN_SECRET,
          } as never);
        },
        { name: 'database' },
      ),
    );

    await app.register(errorHandlerPlugin);

    // Register adminSessionPlugin scoped to /admin/api/ prefix
    await app.register(adminSessionPlugin, { prefix: '/admin/api' });

    // Dummy protected route — returns request.adminSession if present
    app.get('/admin/api/test', async (request) => {
      return { ok: true, session: (request as never as { adminSession: unknown }).adminSession ?? null };
    });

    // Login route — excluded from the hook (no token required)
    app.post('/admin/api/auth/login', async () => {
      return { token: 'mock-token' };
    });

    await app.ready();
    return app;
  };
}

describe('adminSessionPlugin — JWT onRequest hook (AUTH-04)', () => {
  it('returns 401 with MISSING_TOKEN when Authorization header is absent', async () => {
    const build = buildSessionApp();
    const app = await build();

    const res = await app.inject({
      method: 'GET',
      url: '/admin/api/test',
    });

    expect(res.statusCode).toBe(401);
    const body = JSON.parse(res.body) as { error: { code: string } };
    expect(body.error.code).toBe('MISSING_TOKEN');
  });

  it('returns 401 with INVALID_TOKEN when Bearer token is malformed', async () => {
    const build = buildSessionApp();
    const app = await build();

    const res = await app.inject({
      method: 'GET',
      url: '/admin/api/test',
      headers: { authorization: 'Bearer not-a-real-jwt' },
    });

    expect(res.statusCode).toBe(401);
    const body = JSON.parse(res.body) as { error: { code: string } };
    expect(body.error.code).toBe('INVALID_TOKEN');
  });

  it('returns 401 (not 500) when JWT is expired', async () => {
    const build = buildSessionApp();
    const app = await build();

    const expiredToken = jwt.sign(
      { role: 'platform_admin', tenant_id: null, tenant_slug: null },
      JWT_ADMIN_SECRET,
      { expiresIn: -1 },
    );

    const res = await app.inject({
      method: 'GET',
      url: '/admin/api/test',
      headers: { authorization: `Bearer ${expiredToken}` },
    });

    expect(res.statusCode).toBe(401);
  });

  it('allows POST /admin/api/auth/login through without a token (login exclusion)', async () => {
    const build = buildSessionApp();
    const app = await build();

    const res = await app.inject({
      method: 'POST',
      url: '/admin/api/auth/login',
    });

    // Should reach the mock login handler, not be blocked by the hook
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as { token: string };
    expect(body.token).toBe('mock-token');
  });

  it('allows request with valid JWT and populates request.adminSession', async () => {
    const build = buildSessionApp();
    const app = await build();

    const validToken = jwt.sign(
      { role: 'platform_admin', tenant_id: null, tenant_slug: null },
      JWT_ADMIN_SECRET,
      { expiresIn: '8h' },
    );

    const res = await app.inject({
      method: 'GET',
      url: '/admin/api/test',
      headers: { authorization: `Bearer ${validToken}` },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as { ok: boolean; session: { role: string } | null };
    expect(body.ok).toBe(true);
    expect(body.session).not.toBeNull();
    expect(body.session?.role).toBe('platform_admin');
  });
});
