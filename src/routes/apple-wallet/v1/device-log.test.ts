import { describe, it, expect, vi } from 'vitest';
import Fastify from 'fastify';
import fp from 'fastify-plugin';
import { deviceLogRoutesPlugin } from './device-log.js';

// ---------------------------------------------------------------------------
// ACALL-05: POST /apple-wallet/v1/log — no auth required
// ---------------------------------------------------------------------------

function buildDeviceLogApp() {
  return async () => {
    const app = Fastify({ logger: false });

    const insertValues = vi.fn().mockResolvedValue([]);

    await app.register(
      fp(
        async (fastify) => {
          const mockDb = {
            insert: vi.fn().mockReturnValue({
              values: insertValues,
            }),
          };
          fastify.decorate('db', mockDb as never);
          fastify.decorate('sql', {} as never);
          fastify.decorate('config', {} as never);
        },
        { name: 'database' },
      ),
    );

    await app.register(deviceLogRoutesPlugin);
    await app.ready();
    return { app, insertValues };
  };
}

describe('POST /apple-wallet/v1/log — ACALL-05', () => {
  it('returns 200 without any Authorization header', async () => {
    const build = buildDeviceLogApp();
    const { app } = await build();
    const res = await app.inject({
      method: 'POST',
      url: '/apple-wallet/v1/log',
      payload: { logs: ['Device encountered an error'] },
    });
    expect(res.statusCode).toBe(200);
  });

  it('returns 200 even when Authorization header is present (no auth check)', async () => {
    const build = buildDeviceLogApp();
    const { app } = await build();
    const res = await app.inject({
      method: 'POST',
      url: '/apple-wallet/v1/log',
      headers: { authorization: 'ApplePass some-token' },
      payload: { logs: ['Some diagnostic message'] },
    });
    expect(res.statusCode).toBe(200);
  });

  it('stores the logs array to the database', async () => {
    const build = buildDeviceLogApp();
    const { app, insertValues } = await build();
    const diagnosticLogs = ['error: pass not found', 'debug: retry attempted'];
    await app.inject({
      method: 'POST',
      url: '/apple-wallet/v1/log',
      payload: { logs: diagnosticLogs },
    });
    expect(insertValues).toHaveBeenCalledOnce();
    const insertedData = insertValues.mock.calls[0][0] as { logs: string[] };
    expect(insertedData.logs).toEqual(diagnosticLogs);
  });

  it('returns 200 with an empty logs array', async () => {
    const build = buildDeviceLogApp();
    const { app } = await build();
    const res = await app.inject({
      method: 'POST',
      url: '/apple-wallet/v1/log',
      payload: { logs: [] },
    });
    expect(res.statusCode).toBe(200);
  });

  it('returns 400 when logs field is missing from body', async () => {
    const build = buildDeviceLogApp();
    const { app } = await build();
    const res = await app.inject({
      method: 'POST',
      url: '/apple-wallet/v1/log',
      payload: {},
    });
    expect(res.statusCode).toBe(400);
  });
});
