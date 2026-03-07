import type { FastifyInstance } from 'fastify';
import { deviceLogs } from '../../../db/schema.js';

async function deviceLogRoutes(fastify: FastifyInstance): Promise<void> {
  // POST /apple-wallet/v1/log — no auth required (Apple spec)
  fastify.post<{
    Body: { logs: string[] };
  }>(
    '/apple-wallet/v1/log',
    {
      schema: {
        tags: ['Apple Wallet Callbacks'],
        body: {
          type: 'object',
          required: ['logs'],
          properties: {
            logs: { type: 'array', items: { type: 'string' } },
          },
        },
      },
    },
    async (request, reply) => {
      const { logs } = request.body;
      const authHeader = request.headers.authorization;

      // Optionally capture auth token for admin cross-referencing (no validation)
      let authToken: string | null = null;
      if (authHeader?.startsWith('ApplePass ')) {
        authToken = authHeader.slice('ApplePass '.length).trim() || null;
      }

      await fastify.db.insert(deviceLogs).values({
        logs: logs as string[],
        ip: request.ip,
        userAgent: request.headers['user-agent'] ?? null,
        authToken,
        passId: null,
        tenantId: null,
      });

      return reply.code(200).send();
    },
  );
}

export const deviceLogRoutesPlugin = deviceLogRoutes;
