import { describe, it, expect, vi } from 'vitest';
import Fastify from 'fastify';
import fp from 'fastify-plugin';
import { healthPlugin } from './health.js';

// ---------------------------------------------------------------------------
// Gap 8: Health check route (API-05)
// We inject a mock `sql` decorator so no real PostgreSQL is needed.
// ---------------------------------------------------------------------------

/**
 * Build a test Fastify app with the health plugin and a mock `sql` template tag.
 */
async function buildHealthApp(opts: { dbUp: boolean; latencySimMs?: number }) {
  const app = Fastify({ logger: false });

  // Register a fake 'database' plugin that provides fastify.sql and fastify.db
  await app.register(
    fp(
      async (fastify) => {
        if (opts.dbUp) {
          // sql is used as a tagged template literal: fastify.sql`SELECT 1`
          // It should return a Promise that resolves
          const sqlFn = Object.assign(
            vi.fn().mockImplementation(async () => {
              if (opts.latencySimMs) {
                await new Promise((resolve) => setTimeout(resolve, opts.latencySimMs));
              }
              return [{ '?column?': 1 }];
            }),
            // Make it act as a tagged template literal too
            {
              [Symbol.asyncIterator]: undefined,
            },
          );
          fastify.decorate('sql', sqlFn as never);
        } else {
          // DB is down — sql throws
          const sqlFn = vi.fn().mockImplementation(() => {
            return Promise.reject(new Error('Connection refused'));
          });
          fastify.decorate('sql', sqlFn as never);
        }

        fastify.decorate('db', {} as never);
      },
      { name: 'database' },
    ),
  );

  await app.register(healthPlugin);
  await app.ready();
  return app;
}

describe('GET /health', () => {
  describe('database is up', () => {
    it('returns 200 with status "healthy"', async () => {
      const app = await buildHealthApp({ dbUp: true });
      const res = await app.inject({ method: 'GET', url: '/health' });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.body) as {
        status: string;
        checks: { database: { status: string; latencyMs?: number } };
      };
      expect(body.status).toBe('healthy');
    });

    it('includes a latencyMs field in database check when DB is up', async () => {
      const app = await buildHealthApp({ dbUp: true });
      const res = await app.inject({ method: 'GET', url: '/health' });

      const body = JSON.parse(res.body) as {
        checks: { database: { status: string; latencyMs?: number } };
      };
      expect(body.checks.database.status).toBe('up');
      expect(typeof body.checks.database.latencyMs).toBe('number');
      expect(body.checks.database.latencyMs).toBeGreaterThanOrEqual(0);
    });

    it('includes timestamp and version fields', async () => {
      const app = await buildHealthApp({ dbUp: true });
      const res = await app.inject({ method: 'GET', url: '/health' });

      const body = JSON.parse(res.body) as { timestamp: string; version: string };
      expect(typeof body.timestamp).toBe('string');
      // timestamp should parse as a valid ISO 8601 date
      expect(new Date(body.timestamp).toString()).not.toBe('Invalid Date');
      expect(typeof body.version).toBe('string');
    });

    it('does not require Authorization header (no auth on /health)', async () => {
      const app = await buildHealthApp({ dbUp: true });
      // Deliberately no Authorization header
      const res = await app.inject({ method: 'GET', url: '/health' });
      expect(res.statusCode).toBe(200);
    });
  });

  describe('database is down', () => {
    it('returns 503 with status "degraded"', async () => {
      const app = await buildHealthApp({ dbUp: false });
      const res = await app.inject({ method: 'GET', url: '/health' });

      expect(res.statusCode).toBe(503);
      const body = JSON.parse(res.body) as { status: string };
      expect(body.status).toBe('degraded');
    });

    it('includes database status "down" and an error field when DB is unavailable', async () => {
      const app = await buildHealthApp({ dbUp: false });
      const res = await app.inject({ method: 'GET', url: '/health' });

      const body = JSON.parse(res.body) as {
        checks: { database: { status: string; error?: string } };
      };
      expect(body.checks.database.status).toBe('down');
      expect(typeof body.checks.database.error).toBe('string');
    });
  });
});
