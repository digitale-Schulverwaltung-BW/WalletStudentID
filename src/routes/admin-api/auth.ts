import { timingSafeEqual } from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { FastifyInstance } from 'fastify';
import { verifyApiKey } from '../../services/api-key.service.js';

export async function adminApiAuthRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.post('/auth/login', {
    schema: {
      body: {
        type: 'object',
        required: ['key'],
        properties: {
          key: { type: 'string', minLength: 1 },
        },
        additionalProperties: false,
      },
      response: {
        200: { $ref: 'LoginResponse#' },
        400: { $ref: 'ErrorResponse#' },
        401: { $ref: 'ErrorResponse#' },
      },
    },
  }, async (request, reply) => {
    const { key } = request.body as { key: string };

    // Platform admin check (constant-time comparison)
    const expectedBuf = Buffer.from(fastify.config.PLATFORM_ADMIN_KEY, 'utf8');
    const providedBuf = Buffer.from(key, 'utf8');
    const isPlatform =
      providedBuf.length === expectedBuf.length && timingSafeEqual(providedBuf, expectedBuf);

    if (isPlatform) {
      const payload = { role: 'platform_admin', tenant_id: null, tenant_slug: null };
      const token = jwt.sign(payload, fastify.config.JWT_ADMIN_SECRET, { expiresIn: '8h' });
      return reply.code(200).send({
        token,
        role: 'platform_admin',
        tenant_id: null,
        tenant_slug: null,
      });
    }

    // Tenant API key check
    let tenant = null;
    try {
      tenant = await verifyApiKey(fastify.db, key);
    } catch {
      // ForbiddenError or any other exception — treat as invalid key
      tenant = null;
    }

    if (tenant) {
      const payload = {
        role: 'tenant_admin',
        tenant_id: tenant.tenantId,
        tenant_slug: tenant.tenantSlug,
      };
      const token = jwt.sign(payload, fastify.config.JWT_ADMIN_SECRET, { expiresIn: '8h' });
      return reply.code(200).send({
        token,
        role: 'tenant_admin',
        tenant_id: tenant.tenantId,
        tenant_slug: tenant.tenantSlug,
      });
    }

    return reply.code(401).send({ error: { code: 'INVALID_KEY', message: 'Invalid key' } });
  });
}
