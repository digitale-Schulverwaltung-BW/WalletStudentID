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
  sql: Object.assign(
    (strings: TemplateStringsArray, ...values: unknown[]) => ({ strings, values }),
    { raw: (s: string) => s },
  ),
}));

// Import after mocks
import { passExpirationPlugin } from './pass-expiration.js';
import cron from 'node-cron';

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

type ExpiredRow = { id: string; google_object_id: string | null };

function buildMockDb(opts: { rows?: ExpiredRow[]; transactionError?: Error } = {}) {
  const rows = opts.rows ?? [];
  const mockExecute = vi.fn();

  // First call to execute is set_config, second returns the UPDATE rows
  mockExecute.mockResolvedValueOnce(undefined).mockResolvedValueOnce(rows);

  const tx = { execute: mockExecute };

  const transaction = vi.fn().mockImplementation(async (fn: (tx: typeof tx) => Promise<unknown>) => {
    if (opts.transactionError) {
      throw opts.transactionError;
    }
    return fn(tx);
  });

  return { transaction, _tx: tx };
}

function buildMockQueue() {
  return { send: vi.fn().mockResolvedValue(undefined) };
}

async function buildApp(
  mockDb: ReturnType<typeof buildMockDb>,
  mockQueue: ReturnType<typeof buildMockQueue>,
) {
  const app = Fastify({ logger: false });

  await app.register(
    fp(
      async (fastify) => {
        fastify.decorate('db', mockDb as never);
      },
      { name: 'database' },
    ),
  );

  await app.register(
    fp(
      async (fastify) => {
        fastify.decorate('queue', mockQueue as never);
      },
      { name: 'queue' },
    ),
  );

  await app.register(passExpirationPlugin);
  await app.ready();
  return app;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('pass-expiration plugin', () => {
  beforeEach(() => {
    cronCallback = null;
    mockStop.mockClear();
    vi.mocked(cron.schedule).mockClear();
  });

  it('registers cron at "0 1 * * *" and expires overdue passes, enqueues Google job for passes with google_object_id', async () => {
    const rows: ExpiredRow[] = [
      { id: 'pass-1', google_object_id: 'obj-aaa' },
      { id: 'pass-2', google_object_id: null },
      { id: 'pass-3', google_object_id: 'obj-bbb' },
    ];
    const mockDb = buildMockDb({ rows });
    const mockQueue = buildMockQueue();
    const app = await buildApp(mockDb, mockQueue);

    // Cron registered with correct expression
    expect(cron.schedule).toHaveBeenCalledWith('0 1 * * *', expect.any(Function));

    expect(cronCallback).not.toBeNull();
    await cronCallback!();

    // Transaction was invoked
    expect(mockDb.transaction).toHaveBeenCalledOnce();

    // Inside the transaction: set_config first, then the UPDATE
    expect(mockDb._tx.execute).toHaveBeenCalledTimes(2);

    // pg-boss send called with only passes that have a google_object_id
    expect(mockQueue.send).toHaveBeenCalledOnce();
    expect(mockQueue.send).toHaveBeenCalledWith('expire-google-passes', {
      items: [
        { passId: 'pass-1', googleObjectId: 'obj-aaa' },
        { passId: 'pass-3', googleObjectId: 'obj-bbb' },
      ],
    });

    await app.close();
  });

  it('does not enqueue Google job when no passes have google_object_id', async () => {
    const rows: ExpiredRow[] = [
      { id: 'pass-1', google_object_id: null },
      { id: 'pass-2', google_object_id: null },
    ];
    const mockDb = buildMockDb({ rows });
    const mockQueue = buildMockQueue();
    const app = await buildApp(mockDb, mockQueue);

    expect(cronCallback).not.toBeNull();
    await cronCallback!();

    expect(mockDb.transaction).toHaveBeenCalledOnce();
    expect(mockQueue.send).not.toHaveBeenCalled();

    await app.close();
  });

  it('registers an onClose hook that stops the cron task', async () => {
    const mockDb = buildMockDb({ rows: [] });
    const mockQueue = buildMockQueue();
    const app = await buildApp(mockDb, mockQueue);

    await app.close();
    expect(mockStop).toHaveBeenCalledOnce();
  });

  it('does not throw when the transaction fails — logs error instead', async () => {
    const txError = new Error('DB connection lost');
    const mockDb = buildMockDb({ transactionError: txError });
    const mockQueue = buildMockQueue();
    const app = await buildApp(mockDb, mockQueue);

    expect(cronCallback).not.toBeNull();

    // Should NOT throw — error is caught and logged
    await expect(cronCallback!()).resolves.toBeUndefined();

    // queue.send must not have been called
    expect(mockQueue.send).not.toHaveBeenCalled();

    await app.close();
  });
});
