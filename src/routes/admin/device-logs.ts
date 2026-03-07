import type { FastifyInstance } from 'fastify';
import { eq, and, desc } from 'drizzle-orm';
import { timingSafeEqual } from 'node:crypto';
import { deviceLogs } from '../../db/schema.js';
import { AuthenticationError } from '../../lib/errors.js';

async function adminDeviceLogsRoutes(fastify: FastifyInstance): Promise<void> {
  // Protect all routes in this plugin with admin key auth
  fastify.addHook('onRequest', async (request) => {
    const authHeader = request.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      throw new AuthenticationError('UNAUTHORIZED', 'Valid admin credentials required');
    }
    const provided = Buffer.from(authHeader.slice('Bearer '.length), 'utf8');
    const expected = Buffer.from(fastify.config.PLATFORM_ADMIN_KEY, 'utf8');
    if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
      throw new AuthenticationError('UNAUTHORIZED', 'Valid admin credentials required');
    }
  });

  fastify.get<{
    Querystring: { passSerial?: string; tenantId?: string; limit?: number; offset?: number };
  }>(
    '/admin/device-logs',
    {
      schema: {
        tags: ['Admin'],
        security: [{ platformAdminKey: [] }],
        querystring: {
          type: 'object',
          properties: {
            passSerial: { type: 'string', format: 'uuid' },
            tenantId: { type: 'string', format: 'uuid' },
            limit: { type: 'number', minimum: 1, maximum: 100, default: 50 },
            offset: { type: 'number', minimum: 0, default: 0 },
          },
        },
      },
    },
    async (request, reply) => {
      const { passSerial, tenantId, limit = 50, offset = 0 } = request.query;

      const conditions = [];
      if (passSerial) conditions.push(eq(deviceLogs.passId, passSerial));
      if (tenantId) conditions.push(eq(deviceLogs.tenantId, tenantId));

      const baseQuery = fastify.db
        .select()
        .from(deviceLogs)
        .orderBy(desc(deviceLogs.createdAt))
        .limit(limit)
        .offset(offset);

      const rows = conditions.length > 0
        ? await baseQuery.where(and(...conditions))
        : await baseQuery;

      return reply.code(200).send({ logs: rows, limit, offset });
    },
  );
}

export const adminDeviceLogsRoutesPlugin = adminDeviceLogsRoutes;
