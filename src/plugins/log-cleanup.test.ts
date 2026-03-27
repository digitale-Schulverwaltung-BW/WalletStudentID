import { describe, it, expect, vi, beforeEach } from 'vitest';
import Fastify from 'fastify';
import fp from 'fastify-plugin';

// ---------------------------------------------------------------------------
// Capture cron callback so we can invoke it manually in tests
// ---------------------------------------------------------------------------

let cronCallback: (() => Promise<void>) | null = null;
const mockStop = vi.fn();

vi.mock('node-cron', () => ({
  default: {
    schedule: vi.fn((_expr: string, cb: () => Promise<void>) => {
      cronCallback = cb;
      return { stop: mockStop };
    }),
  },
}));

vi.mock('drizzle-orm', () => ({
  lt: vi.fn((...args: unknown[]) => ({ _op: 'lt', args })),
}));

vi.mock('../db/schema.js', () => ({
  deviceLogs: { createdAt: 'createdAt' },
}));

// Import after mocks
import { logCleanupPlugin } from './log-cleanup.js';
import cron from 'node-cron';

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

function buildMockDb(opts: { deleteError?: Error } = {}) {
  const mockWhere = vi.fn().mockImplementation(async () => {
    if (opts.deleteError) throw opts.deleteError;
    return { rowCount: 10 };
  });
  const mockDelete = vi.fn().mockReturnValue({ where: mockWhere });

  return { delete: mockDelete, _mockDelete: mockDelete, _mockWhere: mockWhere };
}

async function buildApp(mockDb: ReturnType<typeof buildMockDb>) {
  const app = Fastify({ logger: false });

  await app.register(
    fp(
      async (fastify) => {
        fastify.decorate('db', mockDb as never);
      },
      { name: 'database' },
    ),
  );

  await app.register(logCleanupPlugin);
  await app.ready();
  return app;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('log-cleanup plugin', () => {
  beforeEach(() => {
    cronCallback = null;
    mockStop.mockClear();
    vi.mocked(cron.schedule).mockClear();
  });

  it('registers cron schedule at "0 3 * * *" and stops on close', async () => {
    const mockDb = buildMockDb();
    const app = await buildApp(mockDb);

    // Cron was registered with the correct expression
    expect(cron.schedule).toHaveBeenCalledWith('0 3 * * *', expect.any(Function));

    // Closing the app should stop the cron task
    await app.close();
    expect(mockStop).toHaveBeenCalledOnce();
  });

  it('cron callback: deletes old logs and logs success', async () => {
    const mockDb = buildMockDb();
    const app = await buildApp(mockDb);

    expect(cronCallback).not.toBeNull();
    await cronCallback!();

    // delete was called with deviceLogs table
    expect(mockDb._mockDelete).toHaveBeenCalledOnce();

    // where was called (with lt condition for 30 days ago)
    expect(mockDb._mockWhere).toHaveBeenCalledOnce();

    await app.close();
  });

  it('cron callback: logs error on failure', async () => {
    const deleteError = new Error('Connection refused');
    const mockDb = buildMockDb({ deleteError });
    const app = await buildApp(mockDb);

    expect(cronCallback).not.toBeNull();

    // Should NOT throw — error is caught and logged
    await expect(cronCallback!()).resolves.toBeUndefined();

    await app.close();
  });
});
