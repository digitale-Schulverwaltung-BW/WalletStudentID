import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import fp from 'fastify-plugin';
import { verifyApiKey, type TenantIdentity } from '../services/api-key.service.js';

// ---------------------------------------------------------------------------
// Fastify type augmentation
// ---------------------------------------------------------------------------

declare module 'fastify' {
  interface FastifyRequest {
    tenantId?: string;
    tenant?: TenantIdentity;
  }
}

// ---------------------------------------------------------------------------
// Plugin
// ---------------------------------------------------------------------------

/**
 * Tenant authentication hook (NOT registered globally).
 *
 * Register this plugin on specific route prefixes in phases where SIS endpoints
 * exist, e.g.:
 *   await fastify.register(tenantAuth, { prefix: '/v1/sis' });
 *
 * The hook:
 *   1. Reads Authorization: Bearer {apiKey}
 *   2. Calls verifyApiKey, which checks the LRU cache before doing DB+Argon2
 *   3. Sets request.tenantId and request.tenant on success
 *   4. Returns 401 for all auth failures (no information leakage)
 *   5. Propagates ForbiddenError (403) for inactive tenants
 *
 * TENANT-05 enforcement: tenant scope is derived from the API key ONLY.
 * request.tenantId is the sole source of truth; no endpoint should accept
 * a tenant_id from the request body for scoping purposes.
 */
async function tenantAuthPlugin(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('onRequest', async (request: FastifyRequest, reply: FastifyReply) => {
    const authHeader = request.headers['authorization'];

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return reply.code(401).send({
        error: {
          code: 'MISSING_API_KEY',
          message: 'Authorization header with Bearer token required',
        },
      });
    }

    const rawKey = authHeader.slice('Bearer '.length);

    // verifyApiKey handles LRU cache internally (cache hit skips DB+Argon2).
    // ForbiddenError (tenant inactive) is allowed to propagate and become 403.
    const tenant = await verifyApiKey(fastify.db, rawKey);

    if (!tenant) {
      // Return identical 401 for not-found, revoked, and Argon2-mismatch
      // (no key existence disclosure)
      return reply.code(401).send({
        error: {
          code: 'INVALID_API_KEY',
          message: 'Invalid API key',
        },
      });
    }

    request.tenantId = tenant.tenantId;
    request.tenant = tenant;
  });
}

export const tenantAuth = fp(tenantAuthPlugin, {
  name: 'tenant-auth',
  dependencies: ['database'],
});
