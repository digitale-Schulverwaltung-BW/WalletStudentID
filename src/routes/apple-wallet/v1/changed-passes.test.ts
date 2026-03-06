import { describe, it, expect, vi } from 'vitest';
import Fastify from 'fastify';
import fp from 'fastify-plugin';
import { changedPassesRoutesPlugin } from './changed-passes.js';

// ---------------------------------------------------------------------------
// ACALL-03: GET changed passes
// ---------------------------------------------------------------------------

const DEVICE_LIB_ID = 'device-lib-abc';
const PASS_TYPE_ID = 'pass.com.example.student';
const PASS_ID_1 = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const PASS_ID_2 = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

const BASE_URL = `/apple-wallet/v1/devices/${DEVICE_LIB_ID}/registrations/${PASS_TYPE_ID}`;

function buildChangedPassesApp(opts: {
  registrations: Array<{ passId: string }>;
  passRows: Array<{ id: string; updatedAt: Date }>;
}) {
  return async () => {
    const app = Fastify({ logger: false });

    await app.register(
      fp(
        async (fastify) => {
          let selectCallCount = 0;

          const mockDb = {
            select: vi.fn().mockImplementation(() => {
              selectCallCount++;
              const call = selectCallCount;

              const registrations = opts.registrations;
              const passRows = opts.passRows;

              // Build a chainable mock that returns different data per call
              const buildChain = (resultFn: () => Promise<unknown>) => {
                const chain = {
                  from: vi.fn().mockReturnThis(),
                  where: vi.fn().mockReturnThis(),
                  // Make the chain thenable so await works without .limit()
                  then: (
                    resolve: (v: unknown) => unknown,
                    reject: (e: unknown) => unknown,
                  ) => resultFn().then(resolve, reject),
                };
                return chain;
              };

              if (call === 1) {
                // First select: device_registrations
                return buildChain(() => Promise.resolve(registrations));
              }
              // Second select: passes
              return buildChain(() => Promise.resolve(passRows));
            }),
          };

          fastify.decorate('db', mockDb as never);
          fastify.decorate('sql', {} as never);
          fastify.decorate('config', {} as never);
        },
        { name: 'database' },
      ),
    );

    await app.register(changedPassesRoutesPlugin);
    await app.ready();
    return app;
  };
}

describe('GET /apple-wallet/v1/devices/:deviceLibraryId/registrations/:passTypeId — ACALL-03', () => {
  it('returns 204 when device has no registrations', async () => {
    const build = buildChangedPassesApp({ registrations: [], passRows: [] });
    const app = await build();
    const res = await app.inject({ method: 'GET', url: BASE_URL });
    expect(res.statusCode).toBe(204);
  });

  it('returns 200 with serialNumbers and lastUpdated when passes exist', async () => {
    const updatedAt = new Date('2024-06-01T10:00:00Z');
    const build = buildChangedPassesApp({
      registrations: [{ passId: PASS_ID_1 }],
      passRows: [{ id: PASS_ID_1, updatedAt }],
    });
    const app = await build();
    const res = await app.inject({ method: 'GET', url: BASE_URL });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as { serialNumbers: string[]; lastUpdated: string };
    expect(body.serialNumbers).toContain(PASS_ID_1);
    expect(typeof body.lastUpdated).toBe('string');
    // lastUpdated should be a valid ISO string
    expect(new Date(body.lastUpdated).toString()).not.toBe('Invalid Date');
  });

  it('returns 204 when passesUpdatedSince filter excludes all passes', async () => {
    const oldUpdatedAt = new Date('2020-01-01T00:00:00Z');
    const build = buildChangedPassesApp({
      registrations: [{ passId: PASS_ID_1 }],
      passRows: [{ id: PASS_ID_1, updatedAt: oldUpdatedAt }],
    });
    const app = await build();
    // Filter: only passes updated after 2023 — our pass was updated in 2020, so 204
    const res = await app.inject({
      method: 'GET',
      url: `${BASE_URL}?passesUpdatedSince=${encodeURIComponent('2023-01-01T00:00:00Z')}`,
    });
    expect(res.statusCode).toBe(204);
  });

  it('returns 200 with only passes updated after passesUpdatedSince', async () => {
    const oldUpdatedAt = new Date('2020-01-01T00:00:00Z');
    const newUpdatedAt = new Date('2024-06-01T10:00:00Z');
    const build = buildChangedPassesApp({
      registrations: [{ passId: PASS_ID_1 }, { passId: PASS_ID_2 }],
      passRows: [
        { id: PASS_ID_1, updatedAt: oldUpdatedAt },
        { id: PASS_ID_2, updatedAt: newUpdatedAt },
      ],
    });
    const app = await build();
    const res = await app.inject({
      method: 'GET',
      url: `${BASE_URL}?passesUpdatedSince=${encodeURIComponent('2023-01-01T00:00:00Z')}`,
    });
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as { serialNumbers: string[] };
    expect(body.serialNumbers).toContain(PASS_ID_2);
    expect(body.serialNumbers).not.toContain(PASS_ID_1);
  });

  it('returns lastUpdated equal to the most recently updated pass', async () => {
    const earlier = new Date('2024-01-01T00:00:00Z');
    const later = new Date('2024-06-01T10:00:00Z');
    const build = buildChangedPassesApp({
      registrations: [{ passId: PASS_ID_1 }, { passId: PASS_ID_2 }],
      passRows: [
        { id: PASS_ID_1, updatedAt: earlier },
        { id: PASS_ID_2, updatedAt: later },
      ],
    });
    const app = await build();
    const res = await app.inject({ method: 'GET', url: BASE_URL });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as { lastUpdated: string };
    expect(new Date(body.lastUpdated).toISOString()).toBe(later.toISOString());
  });

  it('does not require Authorization header (no auth on GET registrations per Apple spec)', async () => {
    const updatedAt = new Date('2024-06-01T10:00:00Z');
    const build = buildChangedPassesApp({
      registrations: [{ passId: PASS_ID_1 }],
      passRows: [{ id: PASS_ID_1, updatedAt }],
    });
    const app = await build();
    // No authorization header — should still succeed
    const res = await app.inject({ method: 'GET', url: BASE_URL });
    expect(res.statusCode).toBe(200);
  });
});
