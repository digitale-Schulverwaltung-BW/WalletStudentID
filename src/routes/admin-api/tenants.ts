import type { FastifyInstance } from 'fastify';
import { count, eq, and } from 'drizzle-orm';
import { listTenants, createTenant, updateTenant, deleteTenant } from '../../services/tenant.service.js';
import { passes, tenantCredentials } from '../../db/schema.js';

export async function adminApiTenantsRoutes(fastify: FastifyInstance): Promise<void> {
  // Guard: platform_admin only
  fastify.addHook('onRequest', async (request, reply) => {
    if (request.adminSession?.role !== 'platform_admin') {
      return reply.code(403).send({ error: { code: 'FORBIDDEN', message: 'Platform admin required' } });
    }
  });

  // GET /tenants — list all tenants with active pass count and Apple cert health
  fastify.get('/tenants', {
    schema: {
      response: {
        200: {
          type: 'object',
          properties: {
            tenants: { type: 'array', items: { type: 'object', additionalProperties: true } },
          },
          required: ['tenants'],
        },
        403: { $ref: 'ErrorResponse#' },
      },
    },
  }, async (_request, reply) => {
    const { tenants: allTenants } = await listTenants(fastify.db);

    // Active pass counts per tenant
    const passCountRows = await fastify.db
      .select({ tenantId: passes.tenantId, ct: count() })
      .from(passes)
      .where(eq(passes.status, 'active'))
      .groupBy(passes.tenantId);
    const passCountMap = new Map(passCountRows.map((r) => [r.tenantId, Number(r.ct)]));

    // Active Apple credentials for cert health
    const credRows = await fastify.db
      .select({ tenantId: tenantCredentials.tenantId, metadata: tenantCredentials.metadata })
      .from(tenantCredentials)
      .where(
        and(
          eq(tenantCredentials.platform, 'apple'),
          eq(tenantCredentials.status, 'active'),
        ),
      );

    const appleCertMap = new Map<string, number | null>();
    for (const row of credRows) {
      const meta = row.metadata as { expiresAt?: string };
      if (meta?.expiresAt) {
        const daysRemaining = Math.floor(
          (new Date(meta.expiresAt).getTime() - Date.now()) / (1000 * 60 * 60 * 24),
        );
        appleCertMap.set(row.tenantId, daysRemaining);
      }
    }

    const result = allTenants.map((t) => ({
      ...t,
      activePassCount: passCountMap.get(t.id) ?? 0,
      appleCertDaysRemaining: appleCertMap.get(t.id) ?? null,
    }));

    return reply.code(200).send({ tenants: result });
  });

  // POST /tenants — create a new tenant
  fastify.post('/tenants', {
    schema: {
      response: {
        201: {
          type: 'object',
          properties: {
            tenant: { type: 'object', additionalProperties: true },
          },
          required: ['tenant'],
        },
        400: { $ref: 'ErrorResponse#' },
        403: { $ref: 'ErrorResponse#' },
      },
    },
  }, async (request, reply) => {
    const body = request.body as Record<string, unknown>;
    if (!body || typeof body.name !== 'string' || !body.name) {
      return reply.code(400).send({
        error: { code: 'VALIDATION_ERROR', message: 'name is required' },
      });
    }
    if (typeof body.slug !== 'string' || !body.slug) {
      return reply.code(400).send({
        error: { code: 'VALIDATION_ERROR', message: 'slug is required' },
      });
    }

    const tenant = await createTenant(fastify.db, { name: body.name, slug: body.slug });
    return reply.code(201).send({ tenant });
  });

  // PATCH /tenants/:tenantId — rename a tenant
  fastify.patch('/tenants/:tenantId', {
    schema: {
      response: {
        200: {
          type: 'object',
          properties: {
            tenant: { type: 'object', additionalProperties: true },
          },
          required: ['tenant'],
        },
        400: { $ref: 'ErrorResponse#' },
        403: { $ref: 'ErrorResponse#' },
        404: { $ref: 'ErrorResponse#' },
      },
    },
  }, async (request, reply) => {
    const { tenantId } = request.params as { tenantId: string };
    const body = request.body as Record<string, unknown>;
    if (!body || typeof body.name !== 'string' || !body.name) {
      return reply.code(400).send({
        error: { code: 'VALIDATION_ERROR', message: 'name is required' },
      });
    }

    const tenant = await updateTenant(fastify.db, tenantId, { name: body.name });
    return reply.code(200).send({ tenant });
  });

  // DELETE /tenants/:tenantId — delete a tenant
  fastify.delete('/tenants/:tenantId', {
    schema: {
      response: {
        204: { type: 'null', description: 'No content' },
        403: { $ref: 'ErrorResponse#' },
        404: { $ref: 'ErrorResponse#' },
      },
    },
  }, async (request, reply) => {
    const { tenantId } = request.params as { tenantId: string };
    await deleteTenant(fastify.db, tenantId);
    return reply.code(204).send();
  });
}
