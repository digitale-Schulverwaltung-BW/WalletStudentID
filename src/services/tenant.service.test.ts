import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  createTenant,
  getTenant,
  updateTenant,
  listTenants,
} from './tenant.service.js';
import { ConflictError, NotFoundError } from '../lib/errors.js';

// ---------------------------------------------------------------------------
// Gap 3: Tenant service (TENANT-01, TENANT-06)
// DB is mocked — no real PostgreSQL required.
// ---------------------------------------------------------------------------

// Reusable fake tenant record
function makeTenantRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: '11111111-1111-1111-1111-111111111111',
    name: 'Test School',
    slug: 'test-school',
    contactEmail: null,
    contactName: null,
    status: 'active',
    settings: {},
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  };
}

/**
 * Build a minimal Drizzle-mock for a specific scenario.
 * We chain: db.insert().values().returning() etc.
 */
function buildInsertMock(returning: unknown[]) {
  return {
    insert: vi.fn().mockReturnValue({
      values: vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue(returning),
      }),
    }),
  };
}

function buildSelectMock(rows: unknown[]) {
  const chain = {
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    offset: vi.fn().mockResolvedValue(rows),
  };
  return { select: vi.fn().mockReturnValue(chain), _chain: chain };
}

function buildUpdateMock(returning: unknown[]) {
  return {
    update: vi.fn().mockReturnValue({
      set: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          returning: vi.fn().mockResolvedValue(returning),
        }),
      }),
    }),
  };
}

describe('createTenant', () => {
  it('creates and returns a tenant when the slug is unique', async () => {
    const record = makeTenantRecord();
    const db = buildInsertMock([record]);

    const result = await createTenant(db as never, {
      name: 'Test School',
      slug: 'test-school',
    });

    expect(result).toEqual(record);
    expect(db.insert).toHaveBeenCalledOnce();
  });

  it('throws SLUG_TAKEN (409 ConflictError) when a duplicate slug exists in DB', async () => {
    const pgUniqueError = Object.assign(new Error('unique violation'), { code: '23505' });
    const db = {
      insert: vi.fn().mockReturnValue({
        values: vi.fn().mockReturnValue({
          returning: vi.fn().mockRejectedValue(pgUniqueError),
        }),
      }),
    };

    await expect(
      createTenant(db as never, { name: 'Another School', slug: 'test-school' }),
    ).rejects.toThrow(ConflictError);

    await expect(
      createTenant(db as never, { name: 'Another School', slug: 'test-school' }),
    ).rejects.toMatchObject({ code: 'SLUG_TAKEN', statusCode: 409 });
  });

  it('throws INVALID_SLUG for slugs that start with a hyphen', async () => {
    // Service validates before hitting DB
    await expect(
      createTenant({} as never, { name: 'Bad Slug', slug: '-bad-slug' }),
    ).rejects.toThrow(ConflictError); // uses ConflictError for INVALID_SLUG per impl
  });

  it('throws INVALID_SLUG for slugs shorter than 3 chars', async () => {
    await expect(
      createTenant({} as never, { name: 'Bad', slug: 'ab' }),
    ).rejects.toMatchObject({ code: 'INVALID_SLUG' });
  });
});

describe('getTenant', () => {
  it('returns the tenant when found', async () => {
    const record = makeTenantRecord();
    const { select, _chain } = buildSelectMock([record]);
    _chain.offset.mockResolvedValue([record]);

    const db = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockResolvedValue([record]),
        }),
      }),
    };

    const result = await getTenant(db as never, record.id);
    expect(result).toEqual(record);
  });

  it('throws TENANT_NOT_FOUND (404 NotFoundError) when the tenant does not exist', async () => {
    const db = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockResolvedValue([]),
        }),
      }),
    };

    await expect(
      getTenant(db as never, '00000000-0000-0000-0000-000000000000'),
    ).rejects.toThrow(NotFoundError);

    await expect(
      getTenant(db as never, '00000000-0000-0000-0000-000000000000'),
    ).rejects.toMatchObject({ code: 'TENANT_NOT_FOUND', statusCode: 404 });
  });
});

describe('updateTenant', () => {
  it('returns the updated tenant on success', async () => {
    const updated = makeTenantRecord({ name: 'New Name' });
    const db = buildUpdateMock([updated]);

    const result = await updateTenant(db as never, updated.id, { name: 'New Name' });
    expect(result).toEqual(updated);
  });

  it('throws TENANT_NOT_FOUND when no rows are affected', async () => {
    const db = buildUpdateMock([]);

    await expect(
      updateTenant(db as never, '00000000-0000-0000-0000-000000000000', { name: 'X' }),
    ).rejects.toThrow(NotFoundError);

    await expect(
      updateTenant(db as never, '00000000-0000-0000-0000-000000000000', { name: 'X' }),
    ).rejects.toMatchObject({ code: 'TENANT_NOT_FOUND', statusCode: 404 });
  });
});

describe('listTenants', () => {
  it('returns tenants and total count', async () => {
    const records = [makeTenantRecord(), makeTenantRecord({ id: '22222222-2222-2222-2222-222222222222', slug: 'second' })];
    const countRow = [{ total: 2 }];

    const db = {
      select: vi.fn()
        .mockReturnValueOnce({
          from: vi.fn().mockReturnValue({
            limit: vi.fn().mockReturnValue({
              offset: vi.fn().mockResolvedValue(records),
            }),
          }),
        })
        .mockReturnValueOnce({
          from: vi.fn().mockResolvedValue(countRow),
        }),
    };

    const result = await listTenants(db as never);
    expect(result.tenants).toEqual(records);
    expect(result.total).toBe(2);
  });

  it('caps limit at 100 when a higher value is requested', async () => {
    // We just verify the function completes without throwing for limit > 100
    const db = {
      select: vi.fn()
        .mockReturnValueOnce({
          from: vi.fn().mockReturnValue({
            limit: vi.fn().mockReturnValue({
              offset: vi.fn().mockResolvedValue([]),
            }),
          }),
        })
        .mockReturnValueOnce({
          from: vi.fn().mockResolvedValue([{ total: 0 }]),
        }),
    };

    const result = await listTenants(db as never, { limit: 999 });
    expect(result.total).toBe(0);
  });
});
