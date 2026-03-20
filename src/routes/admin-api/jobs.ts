import type { FastifyInstance } from 'fastify';
import { desc, eq } from 'drizzle-orm';
import { bulkJobs, tenants } from '../../db/schema.js';

export async function adminApiJobsRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('onRequest', async (request, reply) => {
    if (request.adminSession?.role !== 'platform_admin') {
      return reply.code(403).send({ error: { code: 'FORBIDDEN', message: 'Platform admin required' } });
    }
  });

  fastify.get('/jobs', {
    schema: {
      response: {
        200: {
          type: 'object',
          properties: {
            jobs: { type: 'array', items: { $ref: 'AdminJobListItemResponse#' } },
          },
          required: ['jobs'],
        },
        403: { $ref: 'ErrorResponse#' },
      },
    },
  }, async (_request, reply) => {
    const jobs = await fastify.db
      .select({
        id: bulkJobs.id,
        tenantId: bulkJobs.tenantId,
        tenantName: tenants.name,
        operation: bulkJobs.operation,
        status: bulkJobs.status,
        total: bulkJobs.total,
        succeeded: bulkJobs.succeeded,
        failed: bulkJobs.failed,
        createdAt: bulkJobs.createdAt,
      })
      .from(bulkJobs)
      .leftJoin(tenants, eq(bulkJobs.tenantId, tenants.id))
      .orderBy(desc(bulkJobs.createdAt))
      .limit(50);

    return reply.code(200).send({ jobs });
  });
}
