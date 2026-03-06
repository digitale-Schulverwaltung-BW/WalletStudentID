import { describe, it, expect, vi, beforeEach } from 'vitest';
import Fastify from 'fastify';
import fp from 'fastify-plugin';
import { tenantAuth } from './tenant-auth.js';
import * as apiKeyService from '../services/api-key.service.js';
import { ForbiddenError } from '../lib/errors.js';
import { errorHandlerPlugin } from './error-handler.js';

// ---------------------------------------------------------------------------
// Gap 7: tenantAuth plugin (TENANT-05)
// We mock verifyApiKey so no real DB or Argon2 is needed.
// ---------------------------------------------------------------------------

async function buildTestApp() {
  const app = Fastify({ logger: false });

  await app.register(errorHandlerPlugin);

  // Provide a mock 'database' decorator so tenantAuth's dependency is satisfied
  app.decorate('db', {} as never);

  await app.register(fp(async (fastify) => {
    fastify.addHook('onRequest', async (request) => {
      // Store original URL for reference; nothing needed here
    });
  }, { name: 'database' }));

  // Register tenantAuth on a /sis prefix
  await app.register(tenantAuth, { prefix: '/sis' });

  // Protected route that echoes back the tenantId
  app.get('/sis/echo', async (request) => {
    return { tenantId: request.tenantId };
  });

  await app.ready();
  return app;
}

describe('tenantAuth plugin', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('missing Authorization header', () => {
    it('returns 401 with MISSING_API_KEY when Authorization header is absent', async () => {
      vi.spyOn(apiKeyService, 'verifyApiKey').mockResolvedValue(null);

      const app = await buildTestApp();
      const res = await app.inject({ method: 'GET', url: '/sis/echo' });

      expect(res.statusCode).toBe(401);
      const body = JSON.parse(res.body) as { error: { code: string } };
      expect(body.error.code).toBe('MISSING_API_KEY');
    });

    it('returns 401 with MISSING_API_KEY when Authorization header is not a Bearer token', async () => {
      const app = await buildTestApp();
      const res = await app.inject({
        method: 'GET',
        url: '/sis/echo',
        headers: { authorization: 'Basic dXNlcjpwYXNz' },
      });

      expect(res.statusCode).toBe(401);
      const body = JSON.parse(res.body) as { error: { code: string } };
      expect(body.error.code).toBe('MISSING_API_KEY');
    });
  });

  describe('invalid API key', () => {
    it('returns 401 with INVALID_API_KEY when verifyApiKey returns null', async () => {
      vi.spyOn(apiKeyService, 'verifyApiKey').mockResolvedValue(null);

      const app = await buildTestApp();
      const res = await app.inject({
        method: 'GET',
        url: '/sis/echo',
        headers: { authorization: 'Bearer wsi_live_invalidkeyxxxxxxxxxxxxxxxxx' },
      });

      expect(res.statusCode).toBe(401);
      const body = JSON.parse(res.body) as { error: { code: string } };
      expect(body.error.code).toBe('INVALID_API_KEY');
    });
  });

  describe('valid API key', () => {
    it('sets request.tenantId and returns 200 for a valid key', async () => {
      vi.spyOn(apiKeyService, 'verifyApiKey').mockResolvedValue({
        tenantId: 'aaaabbbb-0000-0000-0000-000000000001',
        tenantName: 'Good School',
        tenantSlug: 'good-school',
      });

      const app = await buildTestApp();
      const res = await app.inject({
        method: 'GET',
        url: '/sis/echo',
        headers: { authorization: 'Bearer wsi_live_validkeyxxxxxxxxxxxxxxxxxx' },
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.body) as { tenantId: string };
      expect(body.tenantId).toBe('aaaabbbb-0000-0000-0000-000000000001');
    });
  });

  describe('inactive tenant (TENANT-05 enforcement)', () => {
    it('returns 403 with TENANT_INACTIVE when the tenant is inactive', async () => {
      vi.spyOn(apiKeyService, 'verifyApiKey').mockRejectedValue(
        new ForbiddenError('TENANT_INACTIVE', 'Tenant is inactive'),
      );

      const app = await buildTestApp();
      const res = await app.inject({
        method: 'GET',
        url: '/sis/echo',
        headers: { authorization: 'Bearer wsi_live_inactivetenant00000000000' },
      });

      expect(res.statusCode).toBe(403);
      const body = JSON.parse(res.body) as { error: { code: string } };
      expect(body.error.code).toBe('TENANT_INACTIVE');
    });
  });
});
