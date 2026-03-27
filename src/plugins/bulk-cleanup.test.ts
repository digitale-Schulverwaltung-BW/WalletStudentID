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
  sql: Object.assign(
    (strings: TemplateStringsArray, ...values: unknown[]) => ({ strings, values }),
    { raw: (s: string) => s },
  ),
}));

vi.mock('../db/schema.js', () => ({
  bulkJobs: { createdAt: 'createdAt' },
}));

// Import after mocks
import { bulkCleanupPlugin } from './bulk-cleanup.js';
import cron from 'node-cron';

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

function buildMockDb(opts: { transactionResult?: unknown; transactionError?: Error } = {}) {
  const mockDelete = vi.fn().mockReturnValue({
    where: vi.fn().mockResolvedValue(opts.transactionResult ?? { length: 5 }),
  });
  const mockExecute = vi.fn().mockResolvedValue(undefined);

  const tx = { delete: mockDelete, execute: mockExecute };

  const transaction = vi.fn().mockImplementation(async (fn: (tx: typeof tx) => Promise<unknown>) => {
    if (opts.transactionError) {
      throw opts.transactionError;
    }
    return fn(tx);
  });

  return { transaction, _tx: tx, _mockDelete: mockDelete };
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

  await app.register(bulkCleanupPlugin);
  await app.ready();
  return app;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('bulk-cleanup plugin', () => {
  beforeEach(() => {
    cronCallback = null;
    mockStop.mockClear();
    vi.mocked(cron.schedule).mockClear();
  });

  it('registers cron schedule at "0 4 * * *" and stops on close', async () => {
    const mockDb = buildMockDb();
    const app = await buildApp(mockDb);

    // Cron was registered with the correct expression
    expect(cron.schedule).toHaveBeenCalledWith('0 4 * * *', expect.any(Function));

    // Closing the app should stop the cron task
    await app.close();
    expect(mockStop).toHaveBeenCalledOnce();
  });

  it('cron callback: success path — runs transaction, deletes old jobs, logs info', async () => {
    const mockDb = buildMockDb({ transactionResult: { length: 3 } });
    const app = await buildApp(mockDb);

    expect(cronCallback).not.toBeNull();
    await cronCallback!();

    // Transaction was called
    expect(mockDb.transaction).toHaveBeenCalledOnce();

    // Inside the transaction: set_config was called, then delete
    expect(mockDb._tx.execute).toHaveBeenCalledOnce();
    expect(mockDb._tx.delete).toHaveBeenCalledOnce();

    await app.close();
  });

  it('cron callback: error path — logs error when transaction fails', async () => {
    const txError = new Error('DB connection lost');
    const mockDb = buildMockDb({ transactionError: txError });
    const app = await buildApp(mockDb);

    expect(cronCallback).not.toBeNull();

    // Should NOT throw — error is caught and logged
    await expect(cronCallback!()).resolves.toBeUndefined();

    await app.close();
  });
});
