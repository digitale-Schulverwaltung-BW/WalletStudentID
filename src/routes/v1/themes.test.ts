import { describe, it, expect, vi, beforeEach } from 'vitest';
import Fastify from 'fastify';

// Mock tenantAuth to inject tenantId without real API key checks
vi.mock('../../plugins/tenant-auth.js', () => ({
  tenantAuth: async (fastify: { addHook: (hook: string, fn: (...args: unknown[]) => void) => void }) => {
    fastify.addHook('onRequest', async (request: { tenantId?: string }) => {
      request.tenantId = 'tenant-uuid';
    });
  },
}));

vi.mock('../../services/theme.service.js', () => ({
  validateThemeConfig: vi.fn(),
  createTheme: vi.fn(),
  listThemes: vi.fn(),
  getTheme: vi.fn(),
  updateTheme: vi.fn(),
  archiveTheme: vi.fn(),
  setDefaultTheme: vi.fn(),
}));

import {
  validateThemeConfig,
  createTheme,
  listThemes,
  getTheme,
  updateTheme,
  archiveTheme,
  setDefaultTheme,
} from '../../services/theme.service.js';
import { themeRoutesPlugin } from './themes.js';
import { responseSchemasPlugin } from '../../schemas/index.js';
import { errorHandlerPlugin } from '../../plugins/error-handler.js';

const THEME_ID = '11111111-1111-1111-1111-111111111111';

const VALID_CONFIG = {
  positions: { header: [{ field: 'school_name' }] },
  colors: { background: '#1a237e', foreground: '#ffffff', label: '#bbdefb' },
};

const THEME_RECORD = {
  id: THEME_ID,
  tenantId: 'tenant-uuid',
  name: 'Test Theme',
  description: null,
  config: VALID_CONFIG,
  isDefault: false,
  status: 'active',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  preview: { apple: {}, google: {} },
};

async function buildApp() {
  const app = Fastify();
  app.decorate('db', {} as never);
  // Add tenantId to request type
  app.decorateRequest('tenantId', null);
  await app.register(responseSchemasPlugin);
  await app.register(errorHandlerPlugin);
  await app.register(themeRoutesPlugin, { prefix: '/v1/themes' });
  return app;
}

beforeEach(() => vi.clearAllMocks());

describe('POST /v1/themes/validate', () => {
  it('returns 200 with valid:true for valid config', async () => {
    vi.mocked(validateThemeConfig).mockReturnValue({ apple: {}, google: {} } as never);
    const app = await buildApp();

    const res = await app.inject({
      method: 'POST',
      url: '/v1/themes/validate',
      payload: { config: VALID_CONFIG },
    });

    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body)).toMatchObject({ valid: true });
  });
});

describe('POST /v1/themes', () => {
  it('returns 201 with created theme', async () => {
    vi.mocked(createTheme).mockResolvedValue(THEME_RECORD as never);
    const app = await buildApp();

    const res = await app.inject({
      method: 'POST',
      url: '/v1/themes',
      payload: { name: 'Test Theme', config: VALID_CONFIG },
    });

    expect(res.statusCode).toBe(201);
  });

  it('returns 400 for missing config', async () => {
    const app = await buildApp();

    const res = await app.inject({
      method: 'POST',
      url: '/v1/themes',
      payload: { name: 'No Config' },
    });

    expect(res.statusCode).toBe(400);
  });
});

describe('GET /v1/themes', () => {
  it('returns 200 with theme list', async () => {
    vi.mocked(listThemes).mockResolvedValue([THEME_RECORD] as never);
    const app = await buildApp();

    const res = await app.inject({ method: 'GET', url: '/v1/themes' });

    expect(res.statusCode).toBe(200);
  });
});

describe('GET /v1/themes/:themeId', () => {
  it('returns 200 with theme', async () => {
    vi.mocked(getTheme).mockResolvedValue(THEME_RECORD as never);
    const app = await buildApp();

    const res = await app.inject({ method: 'GET', url: `/v1/themes/${THEME_ID}` });

    expect(res.statusCode).toBe(200);
  });

  it('returns 404 when theme not found', async () => {
    const { NotFoundError } = await import('../../lib/errors.js');
    vi.mocked(getTheme).mockRejectedValue(new NotFoundError('THEME_NOT_FOUND', 'Not found'));
    const app = await buildApp();

    const res = await app.inject({ method: 'GET', url: `/v1/themes/${THEME_ID}` });

    expect(res.statusCode).toBe(404);
  });
});

describe('PATCH /v1/themes/:themeId', () => {
  it('returns 200 with updated theme', async () => {
    vi.mocked(updateTheme).mockResolvedValue({ ...THEME_RECORD, name: 'Updated' } as never);
    const app = await buildApp();

    const res = await app.inject({
      method: 'PATCH',
      url: `/v1/themes/${THEME_ID}`,
      payload: { name: 'Updated' },
    });

    expect(res.statusCode).toBe(200);
  });
});

describe('DELETE /v1/themes/:themeId', () => {
  it('returns 204 on successful archive', async () => {
    vi.mocked(archiveTheme).mockResolvedValue(undefined);
    const app = await buildApp();

    const res = await app.inject({ method: 'DELETE', url: `/v1/themes/${THEME_ID}` });

    expect(res.statusCode).toBe(204);
  });
});

describe('POST /v1/themes/:themeId/default', () => {
  it('returns 200 with updated theme', async () => {
    vi.mocked(setDefaultTheme).mockResolvedValue({ ...THEME_RECORD, isDefault: true } as never);
    const app = await buildApp();

    const res = await app.inject({ method: 'POST', url: `/v1/themes/${THEME_ID}/default` });

    expect(res.statusCode).toBe(200);
  });
});
