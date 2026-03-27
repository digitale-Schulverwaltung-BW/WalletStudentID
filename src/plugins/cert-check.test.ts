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

const mockCheckCertificates = vi.fn();

vi.mock('../services/cert-alert.service.js', () => ({
  checkCertificates: (...args: unknown[]) => mockCheckCertificates(...args),
}));

// Import after mocks
import { certCheckPlugin } from './cert-check.js';
import cron from 'node-cron';

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

async function buildApp() {
  const app = Fastify({ logger: false });

  await app.register(
    fp(
      async (fastify) => {
        fastify.decorate('db', {} as never);
      },
      { name: 'database' },
    ),
  );

  await app.register(certCheckPlugin);
  await app.ready();
  return app;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('cert-check plugin', () => {
  beforeEach(() => {
    cronCallback = null;
    mockStop.mockClear();
    mockCheckCertificates.mockReset();
    vi.mocked(cron.schedule).mockClear();
  });

  it('registers cron schedule at "0 5 * * *" and stops on close', async () => {
    const app = await buildApp();

    // Cron was registered with the correct expression
    expect(cron.schedule).toHaveBeenCalledWith('0 5 * * *', expect.any(Function));

    // Closing the app should stop the cron task
    await app.close();
    expect(mockStop).toHaveBeenCalledOnce();
  });

  it('cron callback: calls checkCertificates with fastify instance', async () => {
    mockCheckCertificates.mockResolvedValue(undefined);
    const app = await buildApp();

    expect(cronCallback).not.toBeNull();
    await cronCallback!();

    expect(mockCheckCertificates).toHaveBeenCalledOnce();
    // The first argument should be the fastify instance (has log, db, etc.)
    const arg = mockCheckCertificates.mock.calls[0]![0];
    expect(arg).toHaveProperty('log');

    await app.close();
  });

  it('cron callback: logs error when checkCertificates throws', async () => {
    const certError = new Error('Certificate file not found');
    mockCheckCertificates.mockRejectedValue(certError);
    const app = await buildApp();

    expect(cronCallback).not.toBeNull();

    // Should NOT throw — error is caught and logged
    await expect(cronCallback!()).resolves.toBeUndefined();

    await app.close();
  });
});
