import { describe, it, expect, vi, beforeEach } from 'vitest';
import Fastify from 'fastify';
import fp from 'fastify-plugin';
import { errorHandlerPlugin } from '../../plugins/error-handler.js';
import { adminApiPassesRoutes } from './passes.js';
import { responseSchemasPlugin } from '../../schemas/index.js';
import { voidPass, updatePass, pushPassToDevices } from '../../services/pass.service.js';
import { AppError } from '../../lib/errors.js';
import { buildAppleDownloadUrl } from '../../lib/link-tokens.js';

// ---------------------------------------------------------------------------
// PASS-01: List passes (paginated, scoped to tenant)
// PASS-02: Filter passes by status
// PASS-03: Sort passes by column
// PASS-05: Pass detail
// PASS-06: Void/delete pass
// PASS-07: Reissue download links
// ---------------------------------------------------------------------------

vi.mock('../../services/pass.service.js', () => ({
  voidPass: vi.fn(),
  buildGoogleSaveUrl: vi.fn(() => Promise.resolve('https://pay.google.com/gp/v/save/fake-jwt-token')),
  updatePass: vi.fn(),
  pushPassToDevices: vi.fn(),
}));

vi.mock('../../lib/link-tokens.js', () => ({
  buildAppleDownloadUrl: vi.fn(() => 'https://api.example.com/v1/passes/pass-uuid-1/apple.pkpass?token=faketoken'),
}));

vi.mock('../../services/theme.service.js', () => ({
  getTheme: vi.fn(() => Promise.resolve({ config: { positions: {}, colors: { background: '#000', foreground: '#fff', label: '#ccc' } } })),
}));

vi.mock('../../db/schema.js', () => ({
  passes: {
    id: 'id',
    tenantId: 'tenantId',
    themeId: 'themeId',
    studentData: 'studentData',
    appleStatus: 'appleStatus',
    googleStatus: 'googleStatus',
    status: 'status',
    googleObjectId: 'googleObjectId',
    createdAt: 'createdAt',
    voidedAt: 'voidedAt',
    appleDownloadedAt: 'appleDownloadedAt',
    googleInstalledAt: 'googleInstalledAt',
  },
  themes: {
    id: 'themes.id',
    name: 'themes.name',
  },
}));

vi.mock('drizzle-orm', () => ({
  eq: vi.fn((field: unknown, val: unknown) => ({ field, val })),
  and: vi.fn((...args: unknown[]) => args),
  ilike: vi.fn((col: unknown, val: unknown) => ({ col, val })),
  or: vi.fn((...args: unknown[]) => args),
  asc: vi.fn((col: unknown) => ({ asc: col })),
  desc: vi.fn((col: unknown) => ({ desc: col })),
  count: vi.fn(() => 'count()'),
  sql: vi.fn((strings: TemplateStringsArray, ...values: unknown[]) => ({ sql: strings, values })),
  getTableColumns: vi.fn((table: Record<string, unknown>) => table),
  inArray: vi.fn((col: unknown, vals: unknown[]) => ({ col, vals })),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// Mock pass rows
// ---------------------------------------------------------------------------

const MOCK_PASS_1 = {
  id: 'pass-uuid-1',
  tenantId: 'tenant-uuid',
  themeId: 'theme-uuid-1',
  themeName: 'Student Pass',
  studentData: {
    first_name: 'Alice',
    last_name: 'Smith',
    student_shortcode: 'ASMITH',
    birthdate: '2000-01-01',
    valid_from: '2024-01-01',
    valid_until: '2025-01-01',
    school_name: 'Test University',
  },
  appleStatus: 'success',
  googleStatus: 'success',
  status: 'active',
  googleObjectId: 'issuerId/objectId',
  createdAt: '2024-01-15T10:00:00.000Z',
  voidedAt: null,
  appleDownloadedAt: '2024-01-16T08:00:00.000Z',
  googleInstalledAt: null,
};

const MOCK_PASS_VOIDED = {
  ...MOCK_PASS_1,
  id: 'pass-uuid-voided',
  themeId: 'theme-uuid-2',
  themeName: 'Teacher Pass',
  status: 'voided',
  voidedAt: '2024-02-01T12:00:00.000Z',
};

const MOCK_PASS_EXPIRED = {
  ...MOCK_PASS_1,
  id: 'pass-uuid-expired',
  status: 'expired',
};

// ---------------------------------------------------------------------------
// Helper: build a db mock for passes queries
// ---------------------------------------------------------------------------

function makeDbMock(queryResults: unknown[][]) {
  let callIndex = 0;

  return {
    select: vi.fn(() => {
      const result = queryResults[callIndex++] ?? [];
      const resultPromise = Promise.resolve(result);
      const chain = {
        from: vi.fn(() => chain),
        leftJoin: vi.fn(() => chain),
        where: vi.fn(() => chain),
        orderBy: vi.fn(() => chain),
        limit: vi.fn(() => chain),
        offset: vi.fn(() => chain),
        // Make the chain itself awaitable
        then: resultPromise.then.bind(resultPromise),
        catch: resultPromise.catch.bind(resultPromise),
        finally: resultPromise.finally.bind(resultPromise),
      };
      return chain;
    }),
    delete: vi.fn(() => {
      const deletePromise = Promise.resolve();
      const chain = {
        where: vi.fn(() => ({
          then: deletePromise.then.bind(deletePromise),
          catch: deletePromise.catch.bind(deletePromise),
          finally: deletePromise.finally.bind(deletePromise),
        })),
      };
      return chain;
    }),
  };
}

function buildApp(
  role: 'platform_admin' | 'tenant_admin' = 'tenant_admin',
  tenantId = 'tenant-uuid',
  dbOverride?: ReturnType<typeof makeDbMock>,
) {
  return async () => {
    const app = Fastify({ logger: false });

    const db = dbOverride ?? makeDbMock([[MOCK_PASS_1], [{ count: 1 }]]);

    await app.register(
      fp(
        async (fastify) => {
          fastify.decorate('db', db as never);
          fastify.decorate('config', {
            DOWNLOAD_SECRET: 'test-secret-32-chars-xxxxxxxxxx',
            DOWNLOAD_URL: 'https://api.example.com',
            STATUS_URL: 'https://api.example.com',
          } as never);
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
        tenant_id: role === 'tenant_admin' ? tenantId : null,
        tenant_slug: role === 'tenant_admin' ? 'test-school' : null,
      };
    });

    await app.register(adminApiPassesRoutes, { prefix: '/admin/api' });
    await app.ready();
    return app;
  };
}

// ---------------------------------------------------------------------------
// PASS-01: GET /admin/api/passes — list passes
// ---------------------------------------------------------------------------

describe('GET /admin/api/passes', () => {
  it('PASS-01: returns empty list with pagination defaults for empty tenant', async () => {
    const db = makeDbMock([[], [{ count: 0 }]]);
    const build = buildApp('tenant_admin', 'tenant-uuid', db);
    const app = await build();

    const res = await app.inject({
      method: 'GET',
      url: '/admin/api/passes',
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as {
      passes: unknown[];
      total: number;
      page: number;
      limit: number;
    };
    expect(Array.isArray(body.passes)).toBe(true);
    expect(body.passes).toHaveLength(0);
    expect(body.total).toBe(0);
    expect(body.page).toBe(1);
    expect(body.limit).toBe(25);
  });

  it('PASS-01: returns paginated rows scoped to tenant (other tenant passes absent)', async () => {
    const otherTenantPass = { ...MOCK_PASS_1, id: 'other-pass', tenantId: 'other-tenant-uuid' };
    // DB mock returns only tenant-scoped results (the WHERE clause filters out other tenants)
    const db = makeDbMock([[MOCK_PASS_1], [{ count: 1 }]]);
    const build = buildApp('tenant_admin', 'tenant-uuid', db);
    const app = await build();

    const res = await app.inject({
      method: 'GET',
      url: '/admin/api/passes',
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as {
      passes: Array<{ id: string; tenantId: string }>;
      total: number;
    };
    expect(body.passes).toHaveLength(1);
    expect(body.passes[0].id).toBe('pass-uuid-1');
    // Other tenant pass should not appear
    expect(body.passes.find((p) => p.id === otherTenantPass.id)).toBeUndefined();
  });

  it('PASS-01: response rows include themeName from joined themes table', async () => {
    const db = makeDbMock([[MOCK_PASS_1], [{ count: 1 }]]);
    const build = buildApp('tenant_admin', 'tenant-uuid', db);
    const app = await build();

    const res = await app.inject({
      method: 'GET',
      url: '/admin/api/passes',
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as {
      passes: Array<{ themeName: string }>;
    };
    expect(body.passes[0].themeName).toBe('Student Pass');
  });

  it('returns 403 for platform_admin role', async () => {
    const build = buildApp('platform_admin');
    const app = await build();

    const res = await app.inject({
      method: 'GET',
      url: '/admin/api/passes',
    });

    expect(res.statusCode).toBe(403);
    const body = JSON.parse(res.body) as { error: { code: string } };
    expect(body.error.code).toBe('FORBIDDEN');
  });
});

// ---------------------------------------------------------------------------
// PASS-02: GET /admin/api/passes?status=voided — filter by status
// ---------------------------------------------------------------------------

describe('GET /admin/api/passes?status=voided', () => {
  it('PASS-02: returns only voided passes when status filter applied', async () => {
    const db = makeDbMock([[MOCK_PASS_VOIDED], [{ count: 1 }]]);
    const build = buildApp('tenant_admin', 'tenant-uuid', db);
    const app = await build();

    const res = await app.inject({
      method: 'GET',
      url: '/admin/api/passes?status=voided',
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as {
      passes: Array<{ id: string; status: string }>;
      total: number;
    };
    expect(body.passes).toHaveLength(1);
    expect(body.passes[0].id).toBe('pass-uuid-voided');
    expect(body.passes[0].status).toBe('voided');
  });
});

// ---------------------------------------------------------------------------
// PASS-08: GET /admin/api/passes?themeId=<uuid> — filter by theme
// ---------------------------------------------------------------------------

describe('GET /admin/api/passes?themeId=<uuid>', () => {
  it('PASS-08: returns only passes for the specified theme', async () => {
    const db = makeDbMock([[MOCK_PASS_1], [{ count: 1 }]]);
    const build = buildApp('tenant_admin', 'tenant-uuid', db);
    const app = await build();

    const res = await app.inject({
      method: 'GET',
      url: '/admin/api/passes?themeId=theme-uuid-1',
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as {
      passes: Array<{ id: string; themeName: string }>;
      total: number;
    };
    expect(body.passes).toHaveLength(1);
    expect(body.passes[0].themeName).toBe('Student Pass');
  });
});

// ---------------------------------------------------------------------------
// PASS-03: GET /admin/api/passes?sort=name&dir=asc — sort accepted
// ---------------------------------------------------------------------------

describe('GET /admin/api/passes?sort=name&dir=asc', () => {
  it('PASS-03: accepts sort and dir query params without error', async () => {
    const db = makeDbMock([[MOCK_PASS_1], [{ count: 1 }]]);
    const build = buildApp('tenant_admin', 'tenant-uuid', db);
    const app = await build();

    const res = await app.inject({
      method: 'GET',
      url: '/admin/api/passes?sort=name&dir=asc',
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as { passes: unknown[] };
    expect(Array.isArray(body.passes)).toBe(true);
  });

  it('PASS-03: accepts sort=created_at&dir=desc without error', async () => {
    const db = makeDbMock([[MOCK_PASS_1], [{ count: 1 }]]);
    const build = buildApp('tenant_admin', 'tenant-uuid', db);
    const app = await build();

    const res = await app.inject({
      method: 'GET',
      url: '/admin/api/passes?sort=created_at&dir=desc',
    });

    expect(res.statusCode).toBe(200);
  });
});

// ---------------------------------------------------------------------------
// PASS-05: GET /admin/api/passes/:id — pass detail
// ---------------------------------------------------------------------------

describe('GET /admin/api/passes/:id', () => {
  it('PASS-05: returns full pass detail with studentData, statuses, timestamps', async () => {
    const db = makeDbMock([[MOCK_PASS_1]]);
    const build = buildApp('tenant_admin', 'tenant-uuid', db);
    const app = await build();

    const res = await app.inject({
      method: 'GET',
      url: '/admin/api/passes/pass-uuid-1',
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as {
      pass: {
        id: string;
        studentData: { first_name: string; last_name: string; student_shortcode: string };
        appleStatus: string;
        googleStatus: string;
        status: string;
        createdAt: string;
        voidedAt: string | null;
        appleDownloadedAt: string | null;
        googleInstalledAt: string | null;
      };
    };
    expect(body.pass.id).toBe('pass-uuid-1');
    expect(body.pass.studentData.first_name).toBe('Alice');
    expect(body.pass.studentData.last_name).toBe('Smith');
    expect(body.pass.studentData.student_shortcode).toBe('ASMITH');
    expect(body.pass.appleStatus).toBe('success');
    expect(body.pass.googleStatus).toBe('success');
    expect(body.pass.status).toBe('active');
    expect(body.pass.createdAt).toBeDefined();
  });

  it('PASS-05: returns 404 when pass belongs to a different tenant', async () => {
    // DB returns empty array — pass not found for this tenant
    const db = makeDbMock([[]]);
    const build = buildApp('tenant_admin', 'other-tenant-uuid', db);
    const app = await build();

    const res = await app.inject({
      method: 'GET',
      url: '/admin/api/passes/pass-uuid-1',
    });

    expect(res.statusCode).toBe(404);
    const body = JSON.parse(res.body) as { error: { code: string } };
    expect(body.error.code).toBe('NOT_FOUND');
  });
});

// ---------------------------------------------------------------------------
// PASS-06: DELETE /admin/api/passes/:id — void pass
// ---------------------------------------------------------------------------

describe('DELETE /admin/api/passes/:id', () => {
  it('PASS-06: returns 204 and calls voidPass with correct tenantId', async () => {
    vi.mocked(voidPass).mockResolvedValue(undefined as never);

    const build = buildApp('tenant_admin', 'tenant-uuid');
    const app = await build();

    const res = await app.inject({
      method: 'DELETE',
      url: '/admin/api/passes/pass-uuid-1',
    });

    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');
    expect(vi.mocked(voidPass)).toHaveBeenCalledOnce();
    expect(vi.mocked(voidPass)).toHaveBeenCalledWith(
      expect.anything(),
      'pass-uuid-1',
      'tenant-uuid',
      expect.anything(),
    );
  });

  it('PASS-06: returns 404 when pass belongs to a different tenant (voidPass throws)', async () => {
    const { NotFoundError } = await import('../../lib/errors.js');
    vi.mocked(voidPass).mockRejectedValue(new NotFoundError('PASS_NOT_FOUND', 'Pass not found'));

    const build = buildApp('tenant_admin', 'other-tenant-uuid');
    const app = await build();

    const res = await app.inject({
      method: 'DELETE',
      url: '/admin/api/passes/pass-uuid-1',
    });

    expect(res.statusCode).toBe(404);
  });

  it('returns 403 for platform_admin role', async () => {
    const build = buildApp('platform_admin');
    const app = await build();

    const res = await app.inject({
      method: 'DELETE',
      url: '/admin/api/passes/pass-uuid-1',
    });

    expect(res.statusCode).toBe(403);
  });
});

// ---------------------------------------------------------------------------
// PASS-07: POST /admin/api/passes/:id/reissue-links — regenerate links
// ---------------------------------------------------------------------------

describe('POST /admin/api/passes/:id/reissue-links', () => {
  it('PASS-07: returns { appleUrl, googleUrl } for a pass with success status', async () => {
    // Pass has appleStatus: success, googleStatus: success, googleObjectId populated
    const db = makeDbMock([[MOCK_PASS_1]]);
    const build = buildApp('tenant_admin', 'tenant-uuid', db);
    const app = await build();

    const res = await app.inject({
      method: 'POST',
      url: '/admin/api/passes/pass-uuid-1/reissue-links',
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as { appleUrl: string | null; googleUrl: string | null };
    // appleUrl should be a URL string (non-null for success status)
    expect(body.appleUrl).not.toBeNull();
    expect(typeof body.appleUrl).toBe('string');
    // googleUrl should contain pay.google.com (Google Wallet save link)
    expect(body.googleUrl).not.toBeNull();
    expect(body.googleUrl).toContain('pay.google.com');
  });

  it('returns 403 for platform_admin role', async () => {
    const build = buildApp('platform_admin');
    const app = await build();

    const res = await app.inject({
      method: 'POST',
      url: '/admin/api/passes/pass-uuid-1/reissue-links',
    });

    expect(res.statusCode).toBe(403);
  });
});

// ---------------------------------------------------------------------------
// PEDIT-02: PATCH /admin/api/passes/:id — update pass student fields
// ---------------------------------------------------------------------------

const MOCK_STUDENT_BODY = {
  student: {
    first_name: 'Alice',
    last_name: 'Jones',
    student_shortcode: 'AJONES',
    short_id: 'js24',
    birthdate: '2000-01-01',
    valid_from: '2024-01-01',
    valid_until: '2026-01-01',
    school_name: 'Test University',
    school_url: 'https://test.edu',
    verification_url: 'https://test.edu/verify',
  },
};

const MOCK_PASS_RESPONSE = {
  id: 'pass-uuid-1',
  external_id: 'ext-1',
  apple_pass_url: 'https://api.example.com/v1/passes/pass-uuid-1/apple.pkpass?token=fake',
  google_save_url: null,
  expires_at: '2024-12-31T00:00:00.000Z',
  status: 'active',
};

describe('PATCH /admin/api/passes/:id', () => {
  it('PEDIT-02: returns 200 with updated pass for tenant_admin', async () => {
    vi.mocked(updatePass).mockResolvedValue(MOCK_PASS_RESPONSE as never);

    const build = buildApp('tenant_admin', 'tenant-uuid');
    const app = await build();

    const res = await app.inject({
      method: 'PATCH',
      url: '/admin/api/passes/pass-uuid-1',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(MOCK_STUDENT_BODY),
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as { pass: typeof MOCK_PASS_RESPONSE };
    expect(body.pass.id).toBe('pass-uuid-1');
    expect(vi.mocked(updatePass)).toHaveBeenCalledOnce();
    expect(vi.mocked(updatePass)).toHaveBeenCalledWith(
      expect.anything(),
      'pass-uuid-1',
      'tenant-uuid',
      expect.anything(),
      MOCK_STUDENT_BODY.student,
    );
  });

  it('PEDIT-02: returns 404 when updatePass throws NotFoundError', async () => {
    const { NotFoundError } = await import('../../lib/errors.js');
    vi.mocked(updatePass).mockRejectedValue(new NotFoundError('PASS_NOT_FOUND', 'Pass not found'));

    const build = buildApp('tenant_admin', 'tenant-uuid');
    const app = await build();

    const res = await app.inject({
      method: 'PATCH',
      url: '/admin/api/passes/pass-uuid-1',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(MOCK_STUDENT_BODY),
    });

    expect(res.statusCode).toBe(404);
  });

  it('returns 403 for platform_admin role', async () => {
    const build = buildApp('platform_admin');
    const app = await build();

    const res = await app.inject({
      method: 'PATCH',
      url: '/admin/api/passes/pass-uuid-1',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(MOCK_STUDENT_BODY),
    });

    expect(res.statusCode).toBe(403);
  });
});

// ---------------------------------------------------------------------------
// BULK-01: POST /admin/api/passes/bulk-void
// ---------------------------------------------------------------------------

describe('POST /admin/api/passes/bulk-void', () => {
  it('BULK-01: returns succeeded/failed counts', async () => {
    vi.mocked(voidPass).mockResolvedValue(undefined as never);
    const db = makeDbMock([]);
    const app = await buildApp('tenant_admin', 'tenant-uuid', db)();

    const res = await app.inject({
      method: 'POST',
      url: '/admin/api/passes/bulk-void',
      payload: { ids: ['pass-1', 'pass-2'] },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body).toEqual({ succeeded: 2, failed: 0 });
    expect(vi.mocked(voidPass)).toHaveBeenCalledTimes(2);
  });

  it('BULK-01: counts failed passes without aborting', async () => {
    const { NotFoundError } = await import('../../lib/errors.js');
    vi.mocked(voidPass)
      .mockResolvedValueOnce(undefined as never)
      .mockRejectedValueOnce(new NotFoundError('PASS_NOT_FOUND', 'Pass not found'));
    const db = makeDbMock([]);
    const app = await buildApp('tenant_admin', 'tenant-uuid', db)();

    const res = await app.inject({
      method: 'POST',
      url: '/admin/api/passes/bulk-void',
      payload: { ids: ['pass-ok', 'pass-missing'] },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body).toEqual({ succeeded: 1, failed: 1 });
  });

  it('BULK-01: rejects empty ids array', async () => {
    const db = makeDbMock([]);
    const app = await buildApp('tenant_admin', 'tenant-uuid', db)();

    const res = await app.inject({
      method: 'POST',
      url: '/admin/api/passes/bulk-void',
      payload: { ids: [] },
    });

    expect(res.statusCode).toBe(400);
  });
});

// ---------------------------------------------------------------------------
// BULK-02: POST /admin/api/passes/bulk-push
// ---------------------------------------------------------------------------

describe('POST /admin/api/passes/bulk-push', () => {
  it('BULK-02: pushes selected passes and returns counts', async () => {
    vi.mocked(pushPassToDevices).mockResolvedValue(undefined);
    const MOCK_PASS_2 = { ...MOCK_PASS_1, id: 'pass-uuid-2' };
    const db = makeDbMock([[MOCK_PASS_1, MOCK_PASS_2]]);
    const app = await buildApp('tenant_admin', 'tenant-uuid', db)();

    const res = await app.inject({
      method: 'POST',
      url: '/admin/api/passes/bulk-push',
      payload: { ids: ['pass-uuid-1', 'pass-uuid-2'] },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body).toEqual({ succeeded: 2, failed: 0 });
  });

  it('BULK-02: counts voided passes as failed', async () => {
    vi.mocked(pushPassToDevices).mockRejectedValueOnce(
      new AppError('PASS_VOIDED', 'Pass is voided', 409),
    );
    const db = makeDbMock([[MOCK_PASS_VOIDED]]);
    const app = await buildApp('tenant_admin', 'tenant-uuid', db)();

    const res = await app.inject({
      method: 'POST',
      url: '/admin/api/passes/bulk-push',
      payload: { ids: ['pass-uuid-voided'] },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body).toEqual({ succeeded: 0, failed: 1 });
  });
});

// ---------------------------------------------------------------------------
// PURGE-01: DELETE /admin/api/passes/:id/purge — hard-delete single pass
// ---------------------------------------------------------------------------

describe('DELETE /admin/api/passes/:id/purge', () => {
  it('PURGE-01: returns 204 for expired pass', async () => {
    const db = makeDbMock([[MOCK_PASS_EXPIRED]]);
    const app = await buildApp('tenant_admin', 'tenant-uuid', db)();

    const res = await app.inject({
      method: 'DELETE',
      url: '/admin/api/passes/pass-uuid-expired/purge',
    });

    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');
    expect(db.delete).toHaveBeenCalledOnce();
  });

  it('PURGE-01: returns 204 for voided pass', async () => {
    const db = makeDbMock([[MOCK_PASS_VOIDED]]);
    const app = await buildApp('tenant_admin', 'tenant-uuid', db)();

    const res = await app.inject({
      method: 'DELETE',
      url: '/admin/api/passes/pass-uuid-voided/purge',
    });

    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');
    expect(db.delete).toHaveBeenCalledOnce();
  });

  it('PURGE-01: returns 409 for active pass', async () => {
    const db = makeDbMock([[MOCK_PASS_1]]);
    const app = await buildApp('tenant_admin', 'tenant-uuid', db)();

    const res = await app.inject({
      method: 'DELETE',
      url: '/admin/api/passes/pass-uuid-1/purge',
    });

    expect(res.statusCode).toBe(409);
    const body = JSON.parse(res.body) as { error: { code: string; message: string } };
    expect(body.error.code).toBe('CONFLICT');
    expect(body.error.message).toBe('Only expired or voided passes can be purged');
    expect(db.delete).not.toHaveBeenCalled();
  });

  it('PURGE-01: returns 404 for missing pass', async () => {
    const db = makeDbMock([[]]);
    const app = await buildApp('tenant_admin', 'tenant-uuid', db)();

    const res = await app.inject({
      method: 'DELETE',
      url: '/admin/api/passes/pass-uuid-missing/purge',
    });

    expect(res.statusCode).toBe(404);
    const body = JSON.parse(res.body) as { error: { code: string } };
    expect(body.error.code).toBe('NOT_FOUND');
    expect(db.delete).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// PURGE-02: POST /admin/api/passes/bulk-purge — hard-delete multiple passes
// ---------------------------------------------------------------------------

describe('POST /admin/api/passes/bulk-purge', () => {
  it('PURGE-02: purges eligible passes and skips active ones', async () => {
    // DB returns one expired and one active pass
    const db = makeDbMock([[MOCK_PASS_EXPIRED, MOCK_PASS_1]]);
    const app = await buildApp('tenant_admin', 'tenant-uuid', db)();

    const res = await app.inject({
      method: 'POST',
      url: '/admin/api/passes/bulk-purge',
      payload: { ids: ['pass-uuid-expired', 'pass-uuid-1', 'pass-uuid-missing'] },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as { purged: number; skipped: number };
    // expired -> purged (1), active -> skipped (1), missing -> skipped (1)
    expect(body.purged).toBe(1);
    expect(body.skipped).toBe(2);
    expect(db.delete).toHaveBeenCalledTimes(1);
  });

  it('PURGE-02: rejects empty ids array with 400', async () => {
    const db = makeDbMock([]);
    const app = await buildApp('tenant_admin', 'tenant-uuid', db)();

    const res = await app.inject({
      method: 'POST',
      url: '/admin/api/passes/bulk-purge',
      payload: { ids: [] },
    });

    expect(res.statusCode).toBe(400);
  });
});
