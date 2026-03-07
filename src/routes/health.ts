import type { FastifyInstance } from 'fastify';
import fp from 'fastify-plugin';

const VERSION = '1.0.0';
const DB_TIMEOUT_MS = 5000;

async function healthRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.get('/health', { schema: { tags: ['Health'] } }, async (request, reply) => {
    const timestamp = new Date().toISOString();

    let dbStatus: { status: 'up'; latencyMs: number } | { status: 'down'; error: string };

    const dbStart = Date.now();

    try {
      await Promise.race([
        fastify.sql`SELECT 1`,
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Connection timeout')), DB_TIMEOUT_MS),
        ),
      ]);

      const latencyMs = Date.now() - dbStart;
      dbStatus = { status: 'up', latencyMs };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unknown error';
      dbStatus = { status: 'down', error: message };
    }

    const isHealthy = dbStatus.status === 'up';

    return reply.code(isHealthy ? 200 : 503).send({
      status: isHealthy ? 'healthy' : 'degraded',
      timestamp,
      version: VERSION,
      checks: {
        database: dbStatus,
      },
    });
  });
}

export const healthPlugin = fp(healthRoutes, {
  name: 'health-routes',
  dependencies: ['database'],
});
