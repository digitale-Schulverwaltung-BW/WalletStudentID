import { describe, it, expect, vi } from 'vitest';
import Fastify from 'fastify';
import fp from 'fastify-plugin';
import { errorHandlerPlugin } from '../../plugins/error-handler.js';
import { adminDeviceLogsRoutesPlugin } from './device-logs.js';

// ---------------------------------------------------------------------------
// ACALL-07: GET /admin/device-logs — paginated, admin key required
// ---------------------------------------------------------------------------

const ADMIN_KEY = 'super-secret-admin-key';

function buildAdminDeviceLogsApp(opts: { logRows?: object[] } = {}) {
  return async () => {
    const app = Fastify({ logger: false });

    const logRows = opts.logRows ?? [];

    await app.register(
      fp(
        async (fastify) => {
          // Build a chainable mock that ends in await-able query
          const buildSelectChain = (rows: object[]) => {
            const chain = {
              from: vi.fn().mockReturnThis(),
              orderBy: vi.fn().mockReturnThis(),
              limit: vi.fn().mockReturnThis(),
              offset: vi.fn().mockReturnThis(),
              where: vi.fn().mockReturnThis(),
              // Make the chain thenable (Drizzle query builder is awaitable)
              then: (
                resolve: (v: unknown) => unknown,
                reject: (e: unknown) => unknown,
              ) => Promise.resolve(rows).then(resolve, reject),
            };
            return chain;
          };

          const mockDb = {
            select: vi.fn().mockReturnValue(buildSelectChain(logRows)),
          };

          fastify.decorate('db', mockDb as never);
          fastify.decorate('sql', {} as never);
          fastify.decorate('config', { PLATFORM_ADMIN_KEY: ADMIN_KEY } as never);
        },
        { name: 'database' },
      ),
    );

    await app.register(errorHandlerPlugin);
    await app.register(adminDeviceLogsRoutesPlugin);
    await app.ready();
    return app;
  };
}

describe('GET /admin/device-logs — ACALL-07', () => {
  it('returns 401 when Authorization header is absent', async () => {
    const build = buildAdminDeviceLogsApp();
    const app = await build();
    const res = await app.inject({ method: 'GET', url: '/admin/device-logs' });
    expect(res.statusCode).toBe(401);
  });

  it('returns 401 when Bearer token is wrong', async () => {
    const build = buildAdminDeviceLogsApp();
    const app = await build();
    const res = await app.inject({
      method: 'GET',
      url: '/admin/device-logs',
      headers: { authorization: 'Bearer wrong-key' },
    });
    expect(res.statusCode).toBe(401);
  });

  it('returns 401 when using ApplePass scheme instead of Bearer', async () => {
    const build = buildAdminDeviceLogsApp();
    const app = await build();
    const res = await app.inject({
      method: 'GET',
      url: '/admin/device-logs',
      headers: { authorization: `ApplePass ${ADMIN_KEY}` },
    });
    expect(res.statusCode).toBe(401);
  });

  it('returns 200 with { logs, limit, offset } when valid admin key is provided', async () => {
    const build = buildAdminDeviceLogsApp({ logRows: [] });
    const app = await build();
    const res = await app.inject({
      method: 'GET',
      url: '/admin/device-logs',
      headers: { authorization: `Bearer ${ADMIN_KEY}` },
    });
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as { logs: unknown[]; limit: number; offset: number };
    expect(Array.isArray(body.logs)).toBe(true);
    expect(typeof body.limit).toBe('number');
    expect(typeof body.offset).toBe('number');
  });

  it('returns default limit=50 and offset=0 when no pagination params given', async () => {
    const build = buildAdminDeviceLogsApp();
    const app = await build();
    const res = await app.inject({
      method: 'GET',
      url: '/admin/device-logs',
      headers: { authorization: `Bearer ${ADMIN_KEY}` },
    });
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as { limit: number; offset: number };
    expect(body.limit).toBe(50);
    expect(body.offset).toBe(0);
  });

  it('passes through custom limit and offset from query params', async () => {
    const build = buildAdminDeviceLogsApp();
    const app = await build();
    const res = await app.inject({
      method: 'GET',
      url: '/admin/device-logs?limit=10&offset=5',
      headers: { authorization: `Bearer ${ADMIN_KEY}` },
    });
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as { limit: number; offset: number };
    expect(body.limit).toBe(10);
    expect(body.offset).toBe(5);
  });

  it('returns log rows in the response', async () => {
    const fakeLog = {
      id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      logs: ['test log entry'],
      ip: '127.0.0.1',
      userAgent: 'Apple Wallet',
      authToken: null,
      passId: null,
      tenantId: null,
      createdAt: new Date('2024-06-01T10:00:00Z').toISOString(),
    };
    const build = buildAdminDeviceLogsApp({ logRows: [fakeLog] });
    const app = await build();
    const res = await app.inject({
      method: 'GET',
      url: '/admin/device-logs',
      headers: { authorization: `Bearer ${ADMIN_KEY}` },
    });
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as { logs: object[] };
    expect(body.logs).toHaveLength(1);
  });
});
