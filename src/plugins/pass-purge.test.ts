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
import { passPurgePlugin } from './pass-purge.js';
import cron from 'node-cron';

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

function buildMockDb(opts: { transactionResult?: unknown; transactionError?: Error } = {}) {
  const mockExecute = vi.fn().mockResolvedValue(opts.transactionResult ?? []);

  const tx = { execute: mockExecute };

  const transaction = vi.fn().mockImplementation(async (fn: (tx: typeof tx) => Promise<unknown>) => {
    if (opts.transactionError) {
      throw opts.transactionError;
    }
    return fn(tx);
  });

  return { transaction, _tx: tx };
}

function buildMockConfig(overrides: Partial<{ PASS_PURGE_DAYS: number }> = {}) {
  return { PASS_PURGE_DAYS: 90, ...overrides };
}

async function buildApp(
  mockDb: ReturnType<typeof buildMockDb>,
  config = buildMockConfig(),
) {
  const app = Fastify({ logger: false });

  await app.register(
    fp(
      async (fastify) => {
        fastify.decorate('db', mockDb as never);
        fastify.decorate('config', config as never);
      },
      { name: 'database', dependencies: [] },
    ),
  );

  // Satisfy @fastify/env dependency by registering a stub with that name
  await app.register(
    fp(async () => {}, { name: '@fastify/env' }),
  );

  await app.register(passPurgePlugin);
  await app.ready();
  return app;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('pass-purge plugin', () => {
  beforeEach(() => {
    cronCallback = null;
    mockStop.mockClear();
    vi.mocked(cron.schedule).mockClear();
  });

  it('registers cron at "0 2 * * *" and deletes old expired/voided passes', async () => {
    const mockDb = buildMockDb({ transactionResult: [{}, {}, {}] });
    const app = await buildApp(mockDb);

    expect(cron.schedule).toHaveBeenCalledWith('0 2 * * *', expect.any(Function));

    expect(cronCallback).not.toBeNull();
    await cronCallback!();

    // Transaction was called once
    expect(mockDb.transaction).toHaveBeenCalledOnce();

    // Inside the transaction: set_config AND the DELETE execute were both called
    expect(mockDb._tx.execute).toHaveBeenCalledTimes(2);

    await app.close();
  });

  it('skips purge when PASS_PURGE_DAYS is 0 — transaction should NOT be called', async () => {
    const mockDb = buildMockDb();
    const app = await buildApp(mockDb, buildMockConfig({ PASS_PURGE_DAYS: 0 }));

    expect(cronCallback).not.toBeNull();
    await cronCallback!();

    // Transaction must NOT have been invoked
    expect(mockDb.transaction).not.toHaveBeenCalled();

    await app.close();
  });

  it('registers an onClose hook to stop the cron', async () => {
    const mockDb = buildMockDb();
    const app = await buildApp(mockDb);

    await app.close();
    expect(mockStop).toHaveBeenCalledOnce();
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
