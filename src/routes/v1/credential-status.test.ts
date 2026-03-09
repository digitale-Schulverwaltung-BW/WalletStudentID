import { describe, it, expect, vi, beforeEach } from 'vitest';
import Fastify from 'fastify';
import fp from 'fastify-plugin';
import { errorHandlerPlugin } from '../../plugins/error-handler.js';

// ---------------------------------------------------------------------------
// Module mocks — hoisted before any imports
// ---------------------------------------------------------------------------

vi.mock('../../plugins/tenant-auth.js', () => ({
  tenantAuth: fp(async (fastify) => {
    fastify.addHook('onRequest', async (request, reply) => {
      const authHeader = (request as unknown as { headers: Record<string, string> }).headers['authorization'];
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return reply.code(401).send({
          error: { code: 'MISSING_API_KEY', message: 'Authorization header with Bearer token required' },
        });
      }
      (request as unknown as { tenantId: string }).tenantId = 'test-tenant-id';
    });
  }, { name: 'tenant-auth' }),
}));

vi.mock('drizzle-orm', async (importOriginal) => {
  const actual = await importOriginal<typeof import('drizzle-orm')>();
  return {
    ...actual,
    eq: vi.fn(actual.eq),
    and: vi.fn(actual.and),
  };
});

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const TENANT_ID = 'test-tenant-id';
const CRED_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

// A cert expiring 45 days from now
const EXPIRES_AT = new Date(Date.now() + 45 * 24 * 60 * 60 * 1000).toISOString();

const MOCK_ROW = {
  id: CRED_ID,
  status: 'active' as const,
  metadata: {
    passTypeId: 'pass.com.example.student',
    expiresAt: EXPIRES_AT,
    cert_alerts_sent: [60],
  },
};

// ---------------------------------------------------------------------------
// App builder
// ---------------------------------------------------------------------------

async function buildApp(dbRows: typeof MOCK_ROW[] = [MOCK_ROW]) {
  const app = Fastify({ logger: false });

  const mockSelect = vi.fn().mockReturnValue({
    from: vi.fn().mockReturnValue({
      where: vi.fn().mockResolvedValue(dbRows),
    }),
  });

  await app.register(
    fp(
      async (fastify) => {
        fastify.decorate('db', { select: mockSelect } as never);
        fastify.decorate('sql', {} as never);
        fastify.decorate('config', {} as never);
      },
      { name: 'database' },
    ),
  );

  await app.register(errorHandlerPlugin);

  // Dynamic import to avoid top-level import before mocks are set up
  const { credentialStatusPlugin } = await import('./credential-status.js');
  await app.register(credentialStatusPlugin, { prefix: '/v1' });

  await app.ready();
  return app;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('GET /v1/credentials/status', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 200 with credentials array for authenticated tenant', async () => {
    const app = await buildApp([MOCK_ROW]);

    const res = await app.inject({
      method: 'GET',
      url: '/v1/credentials/status',
      headers: { authorization: 'Bearer valid-api-key' },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as { credentials: unknown[] };
    expect(Array.isArray(body.credentials)).toBe(true);
    expect(body.credentials).toHaveLength(1);

    const cred = body.credentials[0] as {
      id: string;
      passTypeId: string;
      status: string;
      expiresAt: string;
      daysRemaining: number;
      alertsSent: number[];
    };
    expect(cred.id).toBe(CRED_ID);
    expect(cred.passTypeId).toBe('pass.com.example.student');
    expect(cred.status).toBe('active');
    expect(cred.expiresAt).toBe(new Date(EXPIRES_AT).toISOString());
    expect(typeof cred.daysRemaining).toBe('number');
    expect(cred.daysRemaining).toBeGreaterThan(0);
    expect(cred.alertsSent).toEqual([60]);
  });

  it('returns daysRemaining and alertsSent for each credential', async () => {
    const rowWithNoAlerts = {
      id: CRED_ID,
      status: 'active' as const,
      metadata: {
        passTypeId: 'pass.com.example.student',
        expiresAt: new Date(Date.now() + 25 * 24 * 60 * 60 * 1000).toISOString(),
        // no cert_alerts_sent — should default to []
      },
    };

    const app = await buildApp([rowWithNoAlerts]);

    const res = await app.inject({
      method: 'GET',
      url: '/v1/credentials/status',
      headers: { authorization: 'Bearer valid-api-key' },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as { credentials: Array<{ daysRemaining: number; alertsSent: number[] }> };
    const cred = body.credentials[0];
    expect(cred.daysRemaining).toBeGreaterThan(0);
    expect(cred.alertsSent).toEqual([]);
  });

  it('returns 401 when no auth header', async () => {
    const app = await buildApp();

    const res = await app.inject({
      method: 'GET',
      url: '/v1/credentials/status',
      // No authorization header
    });

    expect(res.statusCode).toBe(401);
  });
});
