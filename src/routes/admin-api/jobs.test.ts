import { describe, it, expect, vi, beforeEach } from 'vitest';
import Fastify from 'fastify';
import fp from 'fastify-plugin';
import { errorHandlerPlugin } from '../../plugins/error-handler.js';
import { adminSessionPlugin } from '../../plugins/admin-session.js';
import { adminApiJobsRoutes } from './jobs.js';
import { responseSchemasPlugin } from '../../schemas/index.js';

// ---------------------------------------------------------------------------
// JOBS-01: List bulk jobs (platform admin only)
// ---------------------------------------------------------------------------

const mockDbSelect = vi.fn();

vi.mock('../../db/schema.js', () => ({
  bulkJobs: { id: 'id', tenantId: 'tenant_id', createdAt: 'created_at' },
  tenants: { id: 'id', name: 'name' },
}));

beforeEach(() => {
  vi.clearAllMocks();
});

const JWT_ADMIN_SECRET = 'test-secret-32-chars-minimum!!';

import jwt from 'jsonwebtoken';

function buildJobsApp() {
  return async () => {
    const app = Fastify({ logger: false });

    await app.register(
      fp(
        async (fastify) => {
          fastify.decorate('db', {
            select: mockDbSelect,
          } as never);
          fastify.decorate('config', {
            JWT_ADMIN_SECRET,
          } as never);
        },
        { name: 'database' },
      ),
    );

    await app.register(errorHandlerPlugin);
    await app.register(responseSchemasPlugin);
    await app.register(adminSessionPlugin, { prefix: '/admin/api' });
    await app.register(adminApiJobsRoutes, { prefix: '/admin/api' });
    await app.ready();
    return app;
  };
}

function makePlatformToken(): string {
  return jwt.sign({ role: 'platform_admin', tenant_id: null, tenant_slug: null }, JWT_ADMIN_SECRET);
}

function makeTenantToken(): string {
  return jwt.sign(
    { role: 'tenant_admin', tenant_id: 'tenant-uuid', tenant_slug: 'test-school' },
    JWT_ADMIN_SECRET,
  );
}

describe('GET /admin/api/jobs', () => {
  it('JOBS-01: returns last 50 jobs newest first, includes tenantName', async () => {
    const mockJobs = [
      {
        id: 'job-1',
        tenantId: 'tenant-uuid',
        tenantName: 'Test School',
        operation: 'create',
        status: 'completed',
        total: 100,
        succeeded: 98,
        failed: 2,
        createdAt: new Date('2026-01-02T10:00:00Z'),
      },
      {
        id: 'job-2',
        tenantId: 'tenant-uuid',
        tenantName: 'Test School',
        operation: 'update',
        status: 'processing',
        total: 50,
        succeeded: 20,
        failed: 0,
        createdAt: new Date('2026-01-01T10:00:00Z'),
      },
    ];

    // Chain: .select().from().leftJoin().orderBy().limit() => returns mockJobs
    const limitMock = vi.fn().mockResolvedValue(mockJobs);
    const orderByMock = vi.fn().mockReturnValue({ limit: limitMock });
    const leftJoinMock = vi.fn().mockReturnValue({ orderBy: orderByMock });
    const fromMock = vi.fn().mockReturnValue({ leftJoin: leftJoinMock });
    mockDbSelect.mockReturnValue({ from: fromMock });

    const build = buildJobsApp();
    const app = await build();

    const res = await app.inject({
      method: 'GET',
      url: '/admin/api/jobs',
      headers: { authorization: `Bearer ${makePlatformToken()}` },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as { jobs: typeof mockJobs };
    expect(body.jobs).toHaveLength(2);
    expect(body.jobs[0].id).toBe('job-1');
    expect(body.jobs[0].tenantName).toBe('Test School');
    expect(body.jobs[0].operation).toBe('create');
    expect(body.jobs[0].status).toBe('completed');
    expect(body.jobs[0].total).toBe(100);
    expect(body.jobs[0].succeeded).toBe(98);
    expect(body.jobs[0].failed).toBe(2);

    // Verify limit(50) was called
    expect(limitMock).toHaveBeenCalledWith(50);
  });

  it('JOBS-01: returns 403 for tenant_admin role', async () => {
    const build = buildJobsApp();
    const app = await build();

    const res = await app.inject({
      method: 'GET',
      url: '/admin/api/jobs',
      headers: { authorization: `Bearer ${makeTenantToken()}` },
    });

    expect(res.statusCode).toBe(403);
    const body = JSON.parse(res.body) as { error: { code: string } };
    expect(body.error.code).toBe('FORBIDDEN');
  });
});
