import { describe, it, expect, vi, beforeEach } from 'vitest';

// ---------------------------------------------------------------------------
// Module mocks
// ---------------------------------------------------------------------------

vi.mock('../plugins/database.js', () => ({
  withTenant: vi.fn(),
}));

vi.mock('drizzle-orm', () => ({
  eq: vi.fn((...args: unknown[]) => args),
  and: vi.fn((...args: unknown[]) => args),
  desc: vi.fn((col: unknown) => col),
}));

vi.mock('../db/schema.js', () => ({
  themes: {
    id: 'id',
    tenantId: 'tenantId',
    status: 'status',
    isDefault: 'isDefault',
    createdAt: 'createdAt',
  },
}));

// ---------------------------------------------------------------------------
// Imports (after mocks)
// ---------------------------------------------------------------------------

import { withTenant } from '../plugins/database.js';
import {
  createTheme,
  listThemes,
  getTheme,
  updateTheme,
  archiveTheme,
  setDefaultTheme,
} from './theme.service.js';
import type { ThemeConfig } from '../lib/renderers/types.js';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const TENANT_ID = 'tenant-uuid';
const THEME_ID = 'theme-uuid';

const VALID_CONFIG: ThemeConfig = {
  positions: {
    header: [{ field: 'school_name' }],
    primary: [{ field: 'last_name' }],
  },
  colors: { background: '#1a237e', foreground: '#ffffff', label: '#bbdefb' },
};

const THEME_ROW = {
  id: THEME_ID,
  tenantId: TENANT_ID,
  name: 'Test Theme',
  description: null,
  config: VALID_CONFIG,
  isDefault: false,
  status: 'active',
  createdAt: new Date(),
  updatedAt: new Date(),
};

function mockWithTenantReturning(returnValue: unknown) {
  vi.mocked(withTenant).mockImplementation(
    async (_db: unknown, _tenantId: unknown, fn: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        insert: vi.fn().mockReturnValue({
          values: vi.fn().mockReturnValue({
            returning: vi.fn().mockResolvedValue([returnValue]),
          }),
        }),
        select: vi.fn().mockReturnValue({
          from: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({
              orderBy: vi.fn().mockResolvedValue(returnValue),
              limit: vi.fn().mockResolvedValue(returnValue ? [returnValue] : []),
            }),
          }),
        }),
        update: vi.fn().mockReturnValue({
          set: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({
              returning: vi.fn().mockResolvedValue(returnValue ? [returnValue] : []),
            }),
          }),
        }),
      };
      return fn(tx);
    },
  );
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

beforeEach(() => vi.clearAllMocks());

describe('createTheme', () => {
  it('returns theme with preview', async () => {
    mockWithTenantReturning(THEME_ROW);
    const result = await createTheme({} as never, TENANT_ID, {
      name: 'Test Theme',
      config: VALID_CONFIG,
    });

    expect(result.id).toBe(THEME_ID);
    expect(result.name).toBe('Test Theme');
    expect(result.preview).toBeDefined();
    expect(result.preview.apple).toBeDefined();
    expect(result.preview.google).toBeDefined();
  });

  it('throws on invalid config (too many header fields)', async () => {
    await expect(
      createTheme({} as never, TENANT_ID, {
        name: 'Bad Theme',
        config: {
          ...VALID_CONFIG,
          positions: {
            header: [{ field: 'first_name' }, { field: 'last_name' }, { field: 'school_name' }],
          },
        },
      }),
    ).rejects.toMatchObject({ code: 'THEME_CONSTRAINT_VIOLATION' });
  });
});

describe('listThemes', () => {
  it('returns array of themes', async () => {
    mockWithTenantReturning([THEME_ROW]);
    const result = await listThemes({} as never, TENANT_ID);

    expect(Array.isArray(result)).toBe(true);
  });
});

describe('getTheme', () => {
  it('returns theme with preview', async () => {
    mockWithTenantReturning(THEME_ROW);
    const result = await getTheme({} as never, TENANT_ID, THEME_ID);

    expect(result.id).toBe(THEME_ID);
    expect(result.preview).toBeDefined();
  });

  it('throws THEME_NOT_FOUND when theme does not exist', async () => {
    mockWithTenantReturning(null);
    await expect(getTheme({} as never, TENANT_ID, 'missing'))
      .rejects.toMatchObject({ code: 'THEME_NOT_FOUND' });
  });
});

describe('updateTheme', () => {
  it('returns updated theme with preview', async () => {
    const updated = { ...THEME_ROW, name: 'Updated' };
    mockWithTenantReturning(updated);
    const result = await updateTheme({} as never, TENANT_ID, THEME_ID, { name: 'Updated' });

    expect(result.name).toBe('Updated');
    expect(result.preview).toBeDefined();
  });

  it('throws THEME_NOT_FOUND when theme does not exist', async () => {
    mockWithTenantReturning(null);
    await expect(updateTheme({} as never, TENANT_ID, 'missing', { name: 'X' }))
      .rejects.toMatchObject({ code: 'THEME_NOT_FOUND' });
  });

  it('validates config constraints when config is provided', async () => {
    await expect(
      updateTheme({} as never, TENANT_ID, THEME_ID, {
        config: {
          ...VALID_CONFIG,
          positions: {
            header: [{ field: 'first_name' }, { field: 'last_name' }, { field: 'school_name' }],
          },
        },
      }),
    ).rejects.toMatchObject({ code: 'THEME_CONSTRAINT_VIOLATION' });
  });
});

describe('archiveTheme', () => {
  it('archives an existing theme', async () => {
    vi.mocked(withTenant).mockImplementation(
      async (_db: unknown, _tenantId: unknown, fn: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          select: vi.fn().mockReturnValue({
            from: vi.fn().mockReturnValue({
              where: vi.fn().mockReturnValue({
                limit: vi.fn().mockResolvedValue([{ id: THEME_ID }]),
              }),
            }),
          }),
          update: vi.fn().mockReturnValue({
            set: vi.fn().mockReturnValue({
              where: vi.fn().mockResolvedValue([]),
            }),
          }),
        };
        return fn(tx);
      },
    );

    await expect(archiveTheme({} as never, TENANT_ID, THEME_ID)).resolves.toBeUndefined();
  });

  it('throws THEME_NOT_FOUND when theme does not exist', async () => {
    vi.mocked(withTenant).mockImplementation(
      async (_db: unknown, _tenantId: unknown, fn: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          select: vi.fn().mockReturnValue({
            from: vi.fn().mockReturnValue({
              where: vi.fn().mockReturnValue({
                limit: vi.fn().mockResolvedValue([]),
              }),
            }),
          }),
        };
        return fn(tx);
      },
    );

    await expect(archiveTheme({} as never, TENANT_ID, 'missing'))
      .rejects.toMatchObject({ code: 'THEME_NOT_FOUND' });
  });
});

describe('setDefaultTheme', () => {
  it('sets theme as default', async () => {
    const defaultTheme = { ...THEME_ROW, isDefault: true };
    vi.mocked(withTenant).mockImplementation(
      async (_db: unknown, _tenantId: unknown, fn: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          update: vi.fn().mockReturnValue({
            set: vi.fn().mockReturnValue({
              where: vi.fn().mockReturnValue({
                returning: vi.fn().mockResolvedValue([defaultTheme]),
              }),
            }),
          }),
        };
        return fn(tx);
      },
    );

    const result = await setDefaultTheme({} as never, TENANT_ID, THEME_ID);
    expect(result.isDefault).toBe(true);
  });

  it('throws THEME_NOT_FOUND when theme does not exist', async () => {
    vi.mocked(withTenant).mockImplementation(
      async (_db: unknown, _tenantId: unknown, fn: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          update: vi.fn().mockReturnValue({
            set: vi.fn().mockReturnValue({
              where: vi.fn().mockReturnValue({
                returning: vi.fn().mockResolvedValue([]),
              }),
            }),
          }),
        };
        return fn(tx);
      },
    );

    await expect(setDefaultTheme({} as never, TENANT_ID, 'missing'))
      .rejects.toMatchObject({ code: 'THEME_NOT_FOUND' });
  });
});
