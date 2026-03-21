import { describe, it, expect, vi, beforeEach } from 'vitest';
import Fastify from 'fastify';
import fp from 'fastify-plugin';
import { errorHandlerPlugin } from '../../plugins/error-handler.js';
import { adminApiTenantsRoutes } from './tenants.js';
import { responseSchemasPlugin } from '../../schemas/index.js';
import {
  listTenants,
  createTenant,
  updateTenant,
  deleteTenant,
} from '../../services/tenant.service.js';

// ---------------------------------------------------------------------------
// PLAT-01: List all tenants with pass count and cert health
// PLAT-02: Create tenant
// PLAT-03: Rename tenant
// PLAT-04: Delete tenant
// CRED-04: Cert health includes days remaining for Apple cert
// ---------------------------------------------------------------------------

vi.mock('../../services/tenant.service.js', () => ({
  listTenants: vi.fn(),
  createTenant: vi.fn(),
  getTenant: vi.fn(),
  updateTenant: vi.fn(),
  deleteTenant: vi.fn(),
}));

vi.mock('../../db/schema.js', () => ({
  passes: { tenantId: 'tenantId', status: 'status' },
  tenantCredentials: { tenantId: 'tenantId', platform: 'platform', status: 'status', metadata: 'metadata' },
  tenants: {},
}));

// drizzle-orm: mock eq, and, count so they pass through without real DB
vi.mock('drizzle-orm', () => ({
  eq: vi.fn((field: unknown, val: unknown) => ({ field, val })),
  and: vi.fn((...args: unknown[]) => args),
  count: vi.fn(() => 'count()'),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// Helper: build a db mock where each .select() call starts a new chain,
// returning the next value in queryResults.
// ---------------------------------------------------------------------------
function makeDbMock(queryResults: unknown[][]) {
  let callIndex = 0;

  return {
    select: vi.fn(() => {
      const result = queryResults[callIndex++] ?? [];
      const resultPromise = Promise.resolve(result);
      const chain = {
        from: vi.fn(() => chain),
        where: vi.fn(() => chain),
        groupBy: vi.fn(() => resultPromise),
        // Make the chain itself awaitable (for the credentials query which ends in .where())
        then: resultPromise.then.bind(resultPromise),
        catch: resultPromise.catch.bind(resultPromise),
        finally: resultPromise.finally.bind(resultPromise),
      };
      return chain;
    }),
  };
}

function buildApp(
  role: 'platform_admin' | 'tenant_admin' = 'platform_admin',
  dbOverride?: ReturnType<typeof makeDbMock>,
) {
  return async () => {
    const app = Fastify({ logger: false });

    const db = dbOverride ?? makeDbMock([[], []]);

    await app.register(
      fp(
        async (fastify) => {
          fastify.decorate('db', db as never);
          fastify.decorate('config', {} as never);
        },
        { name: 'database' },
      ),
    );

    await app.register(errorHandlerPlugin);
    await app.register(responseSchemasPlugin);

    // Inject adminSession to simulate authenticated request
    app.addHook('onRequest', async (request) => {
      request.adminSession = {
        role,
        tenant_id: role === 'tenant_admin' ? 'tenant-uuid-123' : null,
        tenant_slug: role === 'tenant_admin' ? 'test-school' : null,
      };
    });

    await app.register(adminApiTenantsRoutes, { prefix: '/admin/api' });
    await app.ready();
    return app;
  };
}

describe('GET /admin/api/tenants', () => {
  it('PLAT-01: returns all tenants with pass count and cert health', async () => {
    const mockTenants = [
      { id: 'tenant-1', name: 'School A', slug: 'school-a', status: 'active' },
      { id: 'tenant-2', name: 'School B', slug: 'school-b', status: 'active' },
    ];
    vi.mocked(listTenants).mockResolvedValue({
      tenants: mockTenants,
      total: 2,
    } as never);

    const db = makeDbMock([
      // First query: pass count rows
      [{ tenantId: 'tenant-1', ct: 5 }],
      // Second query: credential rows
      [
        {
          tenantId: 'tenant-1',
          metadata: { expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString() },
        },
      ],
    ]);

    const build = buildApp('platform_admin', db);
    const app = await build();

    const res = await app.inject({
      method: 'GET',
      url: '/admin/api/tenants',
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as {
      tenants: Array<{
        id: string;
        name: string;
        slug: string;
        activePassCount: number;
        appleCertDaysRemaining: number | null;
      }>;
    };
    expect(Array.isArray(body.tenants)).toBe(true);

    const t1 = body.tenants.find((t) => t.id === 'tenant-1');
    expect(t1).toBeDefined();
    expect(t1!.activePassCount).toBe(5);
    expect(t1!.appleCertDaysRemaining === null || typeof t1!.appleCertDaysRemaining === 'number').toBe(true);

    const t2 = body.tenants.find((t) => t.id === 'tenant-2');
    expect(t2).toBeDefined();
    expect(t2!.activePassCount).toBe(0);
    expect(t2!.appleCertDaysRemaining).toBeNull();
  });

  it('CRED-04: cert health includes days remaining for Apple cert', async () => {
    const futureDate = new Date(Date.now() + 45 * 24 * 60 * 60 * 1000).toISOString();
    const mockTenants = [{ id: 'tenant-1', name: 'School A', slug: 'school-a', status: 'active' }];
    vi.mocked(listTenants).mockResolvedValue({
      tenants: mockTenants,
      total: 1,
    } as never);

    const db = makeDbMock([
      // Pass counts: none
      [],
      // Credentials
      [{ tenantId: 'tenant-1', metadata: { expiresAt: futureDate } }],
    ]);

    const build = buildApp('platform_admin', db);
    const app = await build();

    const res = await app.inject({ method: 'GET', url: '/admin/api/tenants' });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as {
      tenants: Array<{ id: string; appleCertDaysRemaining: number | null }>;
    };
    const t1 = body.tenants.find((t) => t.id === 'tenant-1');
    expect(t1).toBeDefined();
    expect(typeof t1!.appleCertDaysRemaining).toBe('number');
    // ~45 days — allow ±2 days for timing
    expect(t1!.appleCertDaysRemaining).toBeGreaterThan(40);
    expect(t1!.appleCertDaysRemaining).toBeLessThan(50);
  });

  it('returns 403 for tenant_admin role', async () => {
    const build = buildApp('tenant_admin');
    const app = await build();

    const res = await app.inject({ method: 'GET', url: '/admin/api/tenants' });

    expect(res.statusCode).toBe(403);
    const body = JSON.parse(res.body) as { error: { code: string } };
    expect(body.error.code).toBe('FORBIDDEN');
  });
});

describe('POST /admin/api/tenants', () => {
  it('PLAT-02: creates tenant with name and slug', async () => {
    const newTenant = { id: 'new-id', name: 'New School', slug: 'new-school', status: 'active' };
    vi.mocked(createTenant).mockResolvedValue(newTenant as never);

    const build = buildApp('platform_admin');
    const app = await build();

    const res = await app.inject({
      method: 'POST',
      url: '/admin/api/tenants',
      payload: { name: 'New School', slug: 'new-school' },
    });

    expect(res.statusCode).toBe(201);
    const body = JSON.parse(res.body) as { tenant: typeof newTenant };
    expect(body.tenant.id).toBe('new-id');
    expect(body.tenant.name).toBe('New School');
    expect(body.tenant.slug).toBe('new-school');
    expect(vi.mocked(createTenant)).toHaveBeenCalledOnce();
  });

  it('PLAT-02: returns 400 for missing slug', async () => {
    const build = buildApp('platform_admin');
    const app = await build();

    const res = await app.inject({
      method: 'POST',
      url: '/admin/api/tenants',
      payload: { name: 'New School' },
    });

    expect(res.statusCode).toBe(400);
    const body = JSON.parse(res.body) as { error: { code: string } };
    expect(body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 400 for missing name', async () => {
    const build = buildApp('platform_admin');
    const app = await build();

    const res = await app.inject({
      method: 'POST',
      url: '/admin/api/tenants',
      payload: { slug: 'new-school' },
    });

    expect(res.statusCode).toBe(400);
    const body = JSON.parse(res.body) as { error: { code: string } };
    expect(body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 403 for tenant_admin role', async () => {
    const build = buildApp('tenant_admin');
    const app = await build();

    const res = await app.inject({
      method: 'POST',
      url: '/admin/api/tenants',
      payload: { name: 'Test', slug: 'test' },
    });

    expect(res.statusCode).toBe(403);
  });
});

describe('PATCH /admin/api/tenants/:tenantId', () => {
  it('PLAT-03: renames tenant', async () => {
    const updated = { id: 'tenant-1', name: 'Renamed School', slug: 'school-a', status: 'active' };
    vi.mocked(updateTenant).mockResolvedValue(updated as never);

    const build = buildApp('platform_admin');
    const app = await build();

    const res = await app.inject({
      method: 'PATCH',
      url: '/admin/api/tenants/tenant-1',
      payload: { name: 'Renamed School' },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as { tenant: typeof updated };
    expect(body.tenant.name).toBe('Renamed School');
    expect(vi.mocked(updateTenant)).toHaveBeenCalledWith(
      expect.anything(),
      'tenant-1',
      { name: 'Renamed School' },
    );
  });

  it('returns 400 for missing name', async () => {
    const build = buildApp('platform_admin');
    const app = await build();

    const res = await app.inject({
      method: 'PATCH',
      url: '/admin/api/tenants/tenant-1',
      payload: {},
    });

    expect(res.statusCode).toBe(400);
    const body = JSON.parse(res.body) as { error: { code: string } };
    expect(body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 403 for tenant_admin role', async () => {
    const build = buildApp('tenant_admin');
    const app = await build();

    const res = await app.inject({
      method: 'PATCH',
      url: '/admin/api/tenants/tenant-1',
      payload: { name: 'Test' },
    });

    expect(res.statusCode).toBe(403);
  });
});

describe('DELETE /admin/api/tenants/:tenantId', () => {
  it('PLAT-04: deletes tenant, returns 204', async () => {
    vi.mocked(deleteTenant).mockResolvedValue(undefined);

    const build = buildApp('platform_admin');
    const app = await build();

    const res = await app.inject({
      method: 'DELETE',
      url: '/admin/api/tenants/tenant-1',
    });

    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');
    expect(vi.mocked(deleteTenant)).toHaveBeenCalledWith(expect.anything(), 'tenant-1');
  });

  it('returns 403 for tenant_admin role', async () => {
    const build = buildApp('tenant_admin');
    const app = await build();

    const res = await app.inject({
      method: 'DELETE',
      url: '/admin/api/tenants/tenant-1',
    });

    expect(res.statusCode).toBe(403);
  });
});
