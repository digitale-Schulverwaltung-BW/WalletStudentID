import { describe, it, expect, vi, beforeEach } from 'vitest';
import Fastify from 'fastify';
import fp from 'fastify-plugin';
import { errorHandlerPlugin } from '../../plugins/error-handler.js';
import { withTenant } from '../../plugins/database.js';
import { responseSchemasPlugin } from '../../schemas/index.js';

// ---------------------------------------------------------------------------
// Module mocks — hoisted before any imports
// ---------------------------------------------------------------------------

vi.mock('../../services/bulk.service.js', () => ({
  insertBulkJob: vi.fn().mockResolvedValue('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
  createBulkJob: vi.fn().mockResolvedValue(undefined),
  getBulkJob: vi.fn(),
  updateBulkJob: vi.fn(),
  deleteBulkJob: vi.fn(),
}));

vi.mock('../../workers/bulk.worker.js', () => ({
  processBulkCreate: vi.fn(),
  processBulkUpdate: vi.fn(),
  processBulkDelete: vi.fn(),
}));

vi.mock('../../plugins/database.js', () => ({
  withTenant: vi.fn((_db, _tenantId, callback) =>
    callback({
      select: () => ({
        from: () => ({
          where: () => ({
            limit: () =>
              Promise.resolve([
                {
                  id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
                  status: 'queued',
                  operation: 'create',
                  total: 1,
                  succeeded: 0,
                  failed: 0,
                  pending: 1,
                  items: [],
                  createdAt: new Date(),
                  updatedAt: new Date(),
                },
              ]),
          }),
        }),
      }),
    }),
  ),
}));

vi.mock('../../plugins/tenant-auth.js', () => ({
  tenantAuth: fp(async (fastify) => {
    fastify.addHook('onRequest', async (request) => {
      (request as unknown as { tenantId: string }).tenantId = 'test-tenant-id';
    });
  }, { name: 'tenant-auth' }),
}));

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const TENANT_ID = 'test-tenant-id';
const JOB_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const OTHER_JOB_ID = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

const MOCK_BULK_ITEMS_CREATE = [
  {
    external_id: 'student-001',
    first_name: 'Jane',
    last_name: 'Doe',
    student_shortcode: 'jdoe',
    birthdate: '2000-01-01',
    valid_from: '2024-01-01T00:00:00Z',
    valid_until: '2025-01-01T00:00:00Z',
    school_name: 'Test School',
    school_url: 'https://school.example.com',
    verification_url: 'https://verify.example.com',
  },
];

// ---------------------------------------------------------------------------
// App builder
// ---------------------------------------------------------------------------

async function buildBulkApp() {
  const app = Fastify({ logger: false });

  await app.register(
    fp(
      async (fastify) => {
        fastify.decorate('db', {} as never);
        fastify.decorate('sql', {} as never);
        fastify.decorate('config', {
          DOWNLOAD_URL: 'https://api.example.com',
          STATUS_URL: 'https://api.example.com',
          LINK_SIGNING_SECRET: 'secret',
          GOOGLE_WALLET_ISSUER_ID: '12345',
          CREDENTIAL_ENCRYPTION_KEY: 'key',
        } as never);
        fastify.decorate('queue', {
          send: vi.fn().mockResolvedValue('job-id'),
        } as never);
      },
      { name: 'database' },
    ),
  );

  await app.register(errorHandlerPlugin);
  await app.register(responseSchemasPlugin);

  // Import and register bulk routes (mocked — will fail until Plan 02 implements them)
  try {
    const { bulkRoutesPlugin } = await import('./bulk.js');
    await app.register(bulkRoutesPlugin);
  } catch {
    // Route module doesn't exist yet — register a no-op so tests can collect
  }

  await app.ready();
  return app;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('POST /v1/passes/bulk — BULK-01: create bulk pass job', () => {
  let app: Awaited<ReturnType<typeof buildBulkApp>>;

  beforeEach(async () => {
    vi.clearAllMocks();
    app = await buildBulkApp();
  });

  it('returns 202 with jobId and statusUrl', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/passes/bulk',
      headers: { authorization: 'Bearer test-api-key' },
      payload: {
        items: MOCK_BULK_ITEMS_CREATE,
      },
    });

    expect(response.statusCode).toBe(202);
    const body = JSON.parse(response.body) as { jobId: string; statusUrl: string };
    expect(body.jobId).toBeDefined();
    expect(body.statusUrl).toMatch(/\/v1\/jobs\//);
  });

  it('returns 422 when items exceed BULK_MAX_ITEMS', async () => {
    const tooManyItems = Array.from({ length: 1001 }, (_, i) => ({
      external_id: `student-${i}`,
      first_name: 'Jane',
      last_name: 'Doe',
      student_shortcode: 'jdoe',
      birthdate: '2000-01-01',
      valid_from: '2024-01-01T00:00:00Z',
      valid_until: '2025-01-01T00:00:00Z',
      school_name: 'Test School',
      school_url: 'https://school.example.com',
      verification_url: 'https://verify.example.com',
    }));

    const response = await app.inject({
      method: 'POST',
      url: '/v1/passes/bulk',
      headers: { authorization: 'Bearer test-api-key' },
      payload: { items: tooManyItems },
    });

    expect(response.statusCode).toBe(422);
  });
});

describe('GET /v1/jobs/:jobId — BULK-02: poll bulk job status', () => {
  let app: Awaited<ReturnType<typeof buildBulkApp>>;

  beforeEach(async () => {
    vi.clearAllMocks();
    app = await buildBulkApp();
  });

  it('returns 200 with summary and items array', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/v1/jobs/${JOB_ID}`,
      headers: { authorization: 'Bearer test-api-key' },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body) as {
      id: string;
      status: string;
      total: number;
      succeeded: number;
      failed: number;
      pending: number;
      items: unknown[];
    };
    expect(body.id).toBeDefined();
    expect(body.status).toBeDefined();
    expect(typeof body.total).toBe('number');
    expect(typeof body.succeeded).toBe('number');
    expect(typeof body.failed).toBe('number');
    expect(typeof body.pending).toBe('number');
    expect(Array.isArray(body.items)).toBe(true);
  });

  it('returns 404 for a jobId belonging to a different tenant — BULK-06 isolation', async () => {
    vi.mocked(withTenant).mockImplementationOnce((_db, _tenantId, callback) =>
      Promise.resolve(
        (callback as (db: unknown) => unknown)({
          select: () => ({
            from: () => ({
              where: () => ({
                limit: () => Promise.resolve([]),
              }),
            }),
          }),
        }),
      ),
    );

    const response = await app.inject({
      method: 'GET',
      url: `/v1/jobs/${OTHER_JOB_ID}`,
      headers: { authorization: 'Bearer other-tenant-key' },
    });

    expect(response.statusCode).toBe(404);
  });
});

describe('PATCH /v1/passes/bulk — BULK-04: bulk update passes', () => {
  let app: Awaited<ReturnType<typeof buildBulkApp>>;

  beforeEach(async () => {
    vi.clearAllMocks();
    app = await buildBulkApp();
  });

  it('returns 202 with jobId', async () => {
    const response = await app.inject({
      method: 'PATCH',
      url: '/v1/passes/bulk',
      headers: { authorization: 'Bearer test-api-key' },
      payload: {
        items: [
          {
            id: 'cccccccc-cccc-cccc-cccc-cccccccccccc',
            student: {
              first_name: 'Jane',
              last_name: 'Doe',
              student_shortcode: 'jdoe',
              birthdate: '2000-01-01',
              valid_from: '2024-01-01T00:00:00Z',
              valid_until: '2025-01-01T00:00:00Z',
              school_name: 'Updated School',
              school_url: 'https://school.example.com',
              verification_url: 'https://verify.example.com',
            },
          },
        ],
      },
    });

    expect(response.statusCode).toBe(202);
    const body = JSON.parse(response.body) as { jobId: string };
    expect(body.jobId).toBeDefined();
  });
});

describe('DELETE /v1/passes/bulk — BULK-05: bulk delete/void passes', () => {
  let app: Awaited<ReturnType<typeof buildBulkApp>>;

  beforeEach(async () => {
    vi.clearAllMocks();
    app = await buildBulkApp();
  });

  it('returns 202 with jobId', async () => {
    const response = await app.inject({
      method: 'DELETE',
      url: '/v1/passes/bulk',
      headers: { authorization: 'Bearer test-api-key' },
      payload: {
        ids: [
          'dddddddd-dddd-dddd-dddd-dddddddddddd',
          'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',
        ],
      },
    });

    expect(response.statusCode).toBe(202);
    const body = JSON.parse(response.body) as { jobId: string };
    expect(body.jobId).toBeDefined();
  });
});
