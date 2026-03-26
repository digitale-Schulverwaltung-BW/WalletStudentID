import { describe, it, expect, vi, beforeEach } from 'vitest';
import Fastify from 'fastify';

vi.mock('../../services/tenant.service.js', () => ({
  createTenant: vi.fn(),
  getTenant: vi.fn(),
  updateTenant: vi.fn(),
  listTenants: vi.fn(),
}));

import { createTenant, getTenant, updateTenant, listTenants } from '../../services/tenant.service.js';
import { tenantRoutesPlugin } from './tenants.js';
import { responseSchemasPlugin } from '../../schemas/index.js';
import { errorHandlerPlugin } from '../../plugins/error-handler.js';

const TENANT = {
  id: '11111111-1111-1111-1111-111111111111',
  name: 'Test School',
  slug: 'test-school',
  status: 'active',
  contactEmail: 'admin@test.example',
  contactName: 'Admin',
  settings: {},
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

async function buildApp() {
  const app = Fastify();
  app.decorate('db', {} as never);
  await app.register(responseSchemasPlugin);
  await app.register(errorHandlerPlugin);
  await app.register(tenantRoutesPlugin, { prefix: '/v1' });
  return app;
}

beforeEach(() => vi.clearAllMocks());

describe('POST /v1/tenants', () => {
  it('returns 201 with created tenant', async () => {
    vi.mocked(createTenant).mockResolvedValue(TENANT as never);
    const app = await buildApp();

    const res = await app.inject({
      method: 'POST',
      url: '/v1/tenants',
      payload: { name: 'Test School', slug: 'test-school' },
    });

    expect(res.statusCode).toBe(201);
    expect(JSON.parse(res.body)).toMatchObject({ name: 'Test School', slug: 'test-school' });
  });

  it('returns 400 for invalid slug', async () => {
    const app = await buildApp();

    const res = await app.inject({
      method: 'POST',
      url: '/v1/tenants',
      payload: { name: 'Test', slug: 'A' }, // too short
    });

    expect(res.statusCode).toBe(400);
  });
});

describe('GET /v1/tenants', () => {
  it('returns 200 with tenant list', async () => {
    vi.mocked(listTenants).mockResolvedValue({ tenants: [TENANT], total: 1 } as never);
    const app = await buildApp();

    const res = await app.inject({ method: 'GET', url: '/v1/tenants' });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.tenants).toHaveLength(1);
    expect(body.total).toBe(1);
  });
});

describe('GET /v1/tenants/:tenantId', () => {
  it('returns 200 with single tenant', async () => {
    vi.mocked(getTenant).mockResolvedValue(TENANT as never);
    const app = await buildApp();

    const res = await app.inject({ method: 'GET', url: `/v1/tenants/${TENANT.id}` });

    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body)).toMatchObject({ id: TENANT.id });
  });

  it('returns 404 when tenant not found', async () => {
    const { NotFoundError } = await import('../../lib/errors.js');
    vi.mocked(getTenant).mockRejectedValue(new NotFoundError('TENANT_NOT_FOUND', 'Not found'));
    const app = await buildApp();

    const res = await app.inject({ method: 'GET', url: `/v1/tenants/${TENANT.id}` });

    expect(res.statusCode).toBe(404);
  });
});

describe('PATCH /v1/tenants/:tenantId', () => {
  it('returns 200 with updated tenant', async () => {
    vi.mocked(updateTenant).mockResolvedValue({ ...TENANT, name: 'Updated' } as never);
    const app = await buildApp();

    const res = await app.inject({
      method: 'PATCH',
      url: `/v1/tenants/${TENANT.id}`,
      payload: { name: 'Updated' },
    });

    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body)).toMatchObject({ name: 'Updated' });
  });
});
