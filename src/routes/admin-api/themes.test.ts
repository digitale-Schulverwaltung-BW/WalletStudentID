import { describe, it, expect, vi, beforeEach } from 'vitest';
import Fastify from 'fastify';
import fp from 'fastify-plugin';
import { errorHandlerPlugin } from '../../plugins/error-handler.js';
import { adminApiThemesRoutes } from './themes.js';
import { responseSchemasPlugin } from '../../schemas/index.js';
import {
  listThemes,
  getTheme,
  createTheme,
  updateTheme,
  archiveTheme,
  setDefaultTheme,
} from '../../services/theme.service.js';

// ---------------------------------------------------------------------------
// Mock all 6 theme service functions
// ---------------------------------------------------------------------------

vi.mock('../../services/theme.service.js', () => ({
  listThemes: vi.fn(),
  getTheme: vi.fn(),
  createTheme: vi.fn(),
  updateTheme: vi.fn(),
  archiveTheme: vi.fn(),
  setDefaultTheme: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// Mock theme records
// ---------------------------------------------------------------------------

const MOCK_THEME_1 = {
  id: 'theme-uuid-1',
  tenantId: 'tenant-uuid',
  name: 'Blue Theme',
  description: 'University blue',
  config: {
    colors: { background: '#003366', foreground: '#ffffff', label: '#aaccff' },
    positions: { header: [], primary: [], secondary: [], auxiliary: [], back: [] },
    images: {},
  },
  isDefault: false,
  status: 'active' as const,
  createdAt: new Date('2024-01-15T10:00:00.000Z'),
  updatedAt: new Date('2024-01-15T10:00:00.000Z'),
};

const MOCK_THEME_WITH_PREVIEW = {
  ...MOCK_THEME_1,
  preview: {
    apple: {
      passStyle: 'generic' as const,
      generic: {},
      backgroundColor: 'rgb(0, 51, 102)',
      foregroundColor: 'rgb(255, 255, 255)',
      labelColor: 'rgb(170, 204, 255)',
      passTypeIdentifier: 'pass.com.example',
      serialNumber: '00000000-0000-0000-0000-000000000000',
      barcode: { format: 'PKBarcodeFormatQR' as const, message: '', messageEncoding: 'iso-8859-1' },
    },
    google: {
      id: '0000000000000000000.tenant-uuid_00000000',
      classId: '0000000000000000000.tenant-uuid.theme-uuid-1',
      state: 'ACTIVE' as const,
      cardTitle: { defaultValue: { language: 'en-US', value: 'Student ID' } },
      barcode: { type: 'QR_CODE' as const, value: '' },
      hexBackgroundColor: '#003366',
    },
  },
};

const MOCK_THEME_DEFAULT = {
  ...MOCK_THEME_1,
  id: 'theme-uuid-2',
  name: 'Default Theme',
  isDefault: true,
};

// ---------------------------------------------------------------------------
// Helper: build a minimal Fastify test app
// ---------------------------------------------------------------------------

function buildApp(
  role: 'platform_admin' | 'tenant_admin' = 'tenant_admin',
  tenantId = 'tenant-uuid',
) {
  return async () => {
    const app = Fastify({ logger: false });

    await app.register(
      fp(
        async (fastify) => {
          fastify.decorate('db', {} as never);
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
        tenant_id: role === 'tenant_admin' ? tenantId : null,
        tenant_slug: role === 'tenant_admin' ? 'test-school' : null,
      };
    });

    await app.register(adminApiThemesRoutes, { prefix: '/admin/api' });
    await app.ready();
    return app;
  };
}

// ---------------------------------------------------------------------------
// 403 guard — all routes reject non-tenant_admin sessions
// ---------------------------------------------------------------------------

describe('adminApiThemesRoutes — 403 guard', () => {
  it('rejects platform_admin role on GET /themes with 403', async () => {
    const build = buildApp('platform_admin');
    const app = await build();

    const res = await app.inject({ method: 'GET', url: '/admin/api/themes' });

    expect(res.statusCode).toBe(403);
    const body = JSON.parse(res.body) as { error: { code: string } };
    expect(body.error.code).toBe('FORBIDDEN');
  });

  it('rejects platform_admin role on POST /themes with 403', async () => {
    const build = buildApp('platform_admin');
    const app = await build();

    const res = await app.inject({
      method: 'POST',
      url: '/admin/api/themes',
      payload: { name: 'Test', config: {} },
    });

    expect(res.statusCode).toBe(403);
  });

  it('rejects platform_admin role on PATCH /themes/:themeId with 403', async () => {
    const build = buildApp('platform_admin');
    const app = await build();

    const res = await app.inject({
      method: 'PATCH',
      url: '/admin/api/themes/theme-uuid-1',
      payload: { name: 'New Name' },
    });

    expect(res.statusCode).toBe(403);
  });

  it('rejects platform_admin role on DELETE /themes/:themeId with 403', async () => {
    const build = buildApp('platform_admin');
    const app = await build();

    const res = await app.inject({ method: 'DELETE', url: '/admin/api/themes/theme-uuid-1' });

    expect(res.statusCode).toBe(403);
  });

  it('rejects platform_admin role on POST /themes/:themeId/default with 403', async () => {
    const build = buildApp('platform_admin');
    const app = await build();

    const res = await app.inject({
      method: 'POST',
      url: '/admin/api/themes/theme-uuid-1/default',
    });

    expect(res.statusCode).toBe(403);
  });
});

// ---------------------------------------------------------------------------
// GET /admin/api/themes — list themes
// ---------------------------------------------------------------------------

describe('GET /admin/api/themes', () => {
  it('returns 200 with themes array scoped to session tenant_id', async () => {
    vi.mocked(listThemes).mockResolvedValue([MOCK_THEME_1]);

    const build = buildApp('tenant_admin', 'tenant-uuid');
    const app = await build();

    const res = await app.inject({ method: 'GET', url: '/admin/api/themes' });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as { themes: typeof MOCK_THEME_1[] };
    expect(Array.isArray(body.themes)).toBe(true);
    expect(body.themes).toHaveLength(1);
    expect(body.themes[0].id).toBe('theme-uuid-1');
    expect(vi.mocked(listThemes)).toHaveBeenCalledWith(expect.anything(), 'tenant-uuid');
  });

  it('returns 200 with empty array when no themes exist', async () => {
    vi.mocked(listThemes).mockResolvedValue([]);

    const build = buildApp();
    const app = await build();

    const res = await app.inject({ method: 'GET', url: '/admin/api/themes' });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as { themes: unknown[] };
    expect(body.themes).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// GET /admin/api/themes/:themeId — single theme
// ---------------------------------------------------------------------------

describe('GET /admin/api/themes/:themeId', () => {
  it('returns 200 with theme when found', async () => {
    vi.mocked(getTheme).mockResolvedValue(MOCK_THEME_WITH_PREVIEW);

    const build = buildApp();
    const app = await build();

    const res = await app.inject({ method: 'GET', url: '/admin/api/themes/theme-uuid-1' });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as { theme: typeof MOCK_THEME_WITH_PREVIEW };
    expect(body.theme.id).toBe('theme-uuid-1');
    expect(vi.mocked(getTheme)).toHaveBeenCalledWith(
      expect.anything(),
      'tenant-uuid',
      'theme-uuid-1',
    );
  });

  it('returns 404 when theme not found', async () => {
    const { NotFoundError } = await import('../../lib/errors.js');
    vi.mocked(getTheme).mockRejectedValue(
      new NotFoundError('THEME_NOT_FOUND', 'Theme not found'),
    );

    const build = buildApp();
    const app = await build();

    const res = await app.inject({ method: 'GET', url: '/admin/api/themes/nonexistent' });

    expect(res.statusCode).toBe(404);
    const body = JSON.parse(res.body) as { error: { code: string } };
    expect(body.error.code).toBe('THEME_NOT_FOUND');
  });
});

// ---------------------------------------------------------------------------
// POST /admin/api/themes — create theme
// ---------------------------------------------------------------------------

describe('POST /admin/api/themes', () => {
  it('returns 201 with created theme', async () => {
    vi.mocked(createTheme).mockResolvedValue(MOCK_THEME_WITH_PREVIEW);

    const build = buildApp();
    const app = await build();

    const payload = {
      name: 'Blue Theme',
      description: 'University blue',
      config: MOCK_THEME_1.config,
    };

    const res = await app.inject({
      method: 'POST',
      url: '/admin/api/themes',
      payload,
    });

    expect(res.statusCode).toBe(201);
    const body = JSON.parse(res.body) as { theme: typeof MOCK_THEME_WITH_PREVIEW };
    expect(body.theme.id).toBe('theme-uuid-1');
    expect(vi.mocked(createTheme)).toHaveBeenCalledWith(
      expect.anything(),
      'tenant-uuid',
      expect.objectContaining({ name: 'Blue Theme' }),
    );
  });

  it('returns 201 with isDefault flag when provided', async () => {
    const defaultThemeResult = { ...MOCK_THEME_WITH_PREVIEW, isDefault: true };
    vi.mocked(createTheme).mockResolvedValue(defaultThemeResult);

    const build = buildApp();
    const app = await build();

    const res = await app.inject({
      method: 'POST',
      url: '/admin/api/themes',
      payload: { name: 'Default Theme', config: MOCK_THEME_1.config, isDefault: true },
    });

    expect(res.statusCode).toBe(201);
  });
});

// ---------------------------------------------------------------------------
// PATCH /admin/api/themes/:themeId — update theme
// ---------------------------------------------------------------------------

describe('PATCH /admin/api/themes/:themeId', () => {
  it('returns 200 with updated theme', async () => {
    const updated = { ...MOCK_THEME_WITH_PREVIEW, name: 'Updated Name' };
    vi.mocked(updateTheme).mockResolvedValue(updated);

    const build = buildApp();
    const app = await build();

    const res = await app.inject({
      method: 'PATCH',
      url: '/admin/api/themes/theme-uuid-1',
      payload: { name: 'Updated Name' },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as { theme: typeof updated };
    expect(body.theme.name).toBe('Updated Name');
    expect(vi.mocked(updateTheme)).toHaveBeenCalledWith(
      expect.anything(),
      'tenant-uuid',
      'theme-uuid-1',
      expect.objectContaining({ name: 'Updated Name' }),
    );
  });

  it('returns 404 when theme not found', async () => {
    const { NotFoundError } = await import('../../lib/errors.js');
    vi.mocked(updateTheme).mockRejectedValue(
      new NotFoundError('THEME_NOT_FOUND', 'Theme not found'),
    );

    const build = buildApp();
    const app = await build();

    const res = await app.inject({
      method: 'PATCH',
      url: '/admin/api/themes/nonexistent',
      payload: { name: 'New Name' },
    });

    expect(res.statusCode).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// DELETE /admin/api/themes/:themeId — archive (soft delete)
// ---------------------------------------------------------------------------

describe('DELETE /admin/api/themes/:themeId', () => {
  it('returns 204 on successful archive', async () => {
    vi.mocked(archiveTheme).mockResolvedValue(undefined);

    const build = buildApp();
    const app = await build();

    const res = await app.inject({ method: 'DELETE', url: '/admin/api/themes/theme-uuid-1' });

    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');
    expect(vi.mocked(archiveTheme)).toHaveBeenCalledWith(
      expect.anything(),
      'tenant-uuid',
      'theme-uuid-1',
    );
  });

  it('returns 404 when theme not found', async () => {
    const { NotFoundError } = await import('../../lib/errors.js');
    vi.mocked(archiveTheme).mockRejectedValue(
      new NotFoundError('THEME_NOT_FOUND', 'Theme not found'),
    );

    const build = buildApp();
    const app = await build();

    const res = await app.inject({ method: 'DELETE', url: '/admin/api/themes/nonexistent' });

    expect(res.statusCode).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// POST /admin/api/themes/:themeId/default — set default theme
// ---------------------------------------------------------------------------

describe('POST /admin/api/themes/:themeId/default', () => {
  it('returns 200 with updated theme record', async () => {
    vi.mocked(setDefaultTheme).mockResolvedValue(MOCK_THEME_DEFAULT);

    const build = buildApp();
    const app = await build();

    const res = await app.inject({
      method: 'POST',
      url: '/admin/api/themes/theme-uuid-2/default',
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as { theme: typeof MOCK_THEME_DEFAULT };
    expect(body.theme.isDefault).toBe(true);
    expect(vi.mocked(setDefaultTheme)).toHaveBeenCalledWith(
      expect.anything(),
      'tenant-uuid',
      'theme-uuid-2',
    );
  });

  it('returns 404 when theme not found', async () => {
    const { NotFoundError } = await import('../../lib/errors.js');
    vi.mocked(setDefaultTheme).mockRejectedValue(
      new NotFoundError('THEME_NOT_FOUND', 'Theme not found'),
    );

    const build = buildApp();
    const app = await build();

    const res = await app.inject({
      method: 'POST',
      url: '/admin/api/themes/nonexistent/default',
    });

    expect(res.statusCode).toBe(404);
  });
});
