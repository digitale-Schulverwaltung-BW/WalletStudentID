import { describe, it, expect, vi } from 'vitest';
import Fastify from 'fastify';
import fp from 'fastify-plugin';
import { adminAuthPlugin } from './admin-auth.js';

const ADMIN_KEY = 'test-admin-key-1234';

async function buildApp() {
  const app = Fastify();

  // Satisfy @fastify/env dependency
  await app.register(fp(async (instance) => {
    instance.decorate('config', { PLATFORM_ADMIN_KEY: ADMIN_KEY });
  }, { name: '@fastify/env' }));

  await app.register(adminAuthPlugin);

  // Test route under /v1/
  app.get('/v1/tenants', async () => ({ ok: true }));
  // Route outside /v1/ (should not be protected)
  app.get('/health', async () => ({ ok: true }));
  // Skipped routes
  app.get('/v1/themes', async () => ({ ok: true }));
  app.get('/v1/passes', async () => ({ ok: true }));
  app.get('/v1/jobs/123', async () => ({ ok: true }));

  return app;
}

describe('admin-auth plugin', () => {
  it('allows requests with valid Bearer token', async () => {
    const app = await buildApp();
    const res = await app.inject({
      method: 'GET',
      url: '/v1/tenants',
      headers: { authorization: `Bearer ${ADMIN_KEY}` },
    });
    expect(res.statusCode).toBe(200);
  });

  it('rejects requests without Authorization header', async () => {
    const app = await buildApp();
    const res = await app.inject({ method: 'GET', url: '/v1/tenants' });
    expect(res.statusCode).toBe(401);
  });

  it('rejects requests with wrong Bearer token', async () => {
    const app = await buildApp();
    const res = await app.inject({
      method: 'GET',
      url: '/v1/tenants',
      headers: { authorization: 'Bearer wrong-key' },
    });
    expect(res.statusCode).toBe(401);
  });

  it('rejects requests with non-Bearer auth scheme', async () => {
    const app = await buildApp();
    const res = await app.inject({
      method: 'GET',
      url: '/v1/tenants',
      headers: { authorization: `Basic ${ADMIN_KEY}` },
    });
    expect(res.statusCode).toBe(401);
  });

  it('skips auth for non-/v1/ routes', async () => {
    const app = await buildApp();
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
  });

  it('skips auth for /v1/themes (tenant-scoped)', async () => {
    const app = await buildApp();
    const res = await app.inject({ method: 'GET', url: '/v1/themes' });
    expect(res.statusCode).toBe(200);
  });

  it('skips auth for /v1/passes (tenant-scoped)', async () => {
    const app = await buildApp();
    const res = await app.inject({ method: 'GET', url: '/v1/passes' });
    expect(res.statusCode).toBe(200);
  });

  it('skips auth for /v1/jobs (tenant-scoped)', async () => {
    const app = await buildApp();
    const res = await app.inject({ method: 'GET', url: '/v1/jobs/123' });
    expect(res.statusCode).toBe(200);
  });
});
