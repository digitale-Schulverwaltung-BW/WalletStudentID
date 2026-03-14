import { eq, count } from 'drizzle-orm';
import { tenants } from '../db/schema.js';
import { NotFoundError, ConflictError } from '../lib/errors.js';
import type { Database } from '../plugins/database.js';

const SLUG_REGEX = /^[a-z0-9][a-z0-9-]*[a-z0-9]$/;

interface CreateTenantData {
  name: string;
  slug: string;
  contactEmail?: string;
  contactName?: string;
  settings?: Record<string, unknown>;
}

interface UpdateTenantData {
  name?: string;
  contactEmail?: string;
  contactName?: string;
  status?: 'active' | 'inactive';
  settings?: Record<string, unknown>;
}

interface ListTenantsOptions {
  status?: 'active' | 'inactive';
  limit?: number;
  offset?: number;
}

export async function createTenant(db: Database, data: CreateTenantData) {
  // Validate slug format
  if (!SLUG_REGEX.test(data.slug) || data.slug.length < 3 || data.slug.length > 50) {
    throw new ConflictError(
      'INVALID_SLUG',
      'Slug must be 3-50 chars, lowercase alphanumeric with hyphens, and cannot start or end with a hyphen',
    );
  }

  try {
    const [tenant] = await db
      .insert(tenants)
      .values({
        name: data.name,
        slug: data.slug,
        contactEmail: data.contactEmail ?? null,
        contactName: data.contactName ?? null,
        settings: data.settings ?? {},
      })
      .returning();

    return tenant;
  } catch (error) {
    // Detect unique constraint violation (postgres error code 23505)
    if (
      error instanceof Error &&
      'code' in error &&
      (error as { code: string }).code === '23505'
    ) {
      throw new ConflictError('SLUG_TAKEN', 'A tenant with this slug already exists');
    }
    throw error;
  }
}

export async function getTenant(db: Database, tenantId: string) {
  const [tenant] = await db
    .select()
    .from(tenants)
    .where(eq(tenants.id, tenantId));

  if (!tenant) {
    throw new NotFoundError('TENANT_NOT_FOUND', 'Tenant not found');
  }

  return tenant;
}

export async function updateTenant(
  db: Database,
  tenantId: string,
  data: UpdateTenantData,
) {
  const updateData: Partial<typeof tenants.$inferInsert> = {
    updatedAt: new Date(),
  };

  if (data.name !== undefined) updateData.name = data.name;
  if (data.contactEmail !== undefined) updateData.contactEmail = data.contactEmail;
  if (data.contactName !== undefined) updateData.contactName = data.contactName;
  if (data.status !== undefined) updateData.status = data.status;
  if (data.settings !== undefined) updateData.settings = data.settings;

  const updated = await db
    .update(tenants)
    .set(updateData)
    .where(eq(tenants.id, tenantId))
    .returning();

  if (updated.length === 0) {
    throw new NotFoundError('TENANT_NOT_FOUND', 'Tenant not found');
  }

  return updated[0];
}

export async function listTenants(db: Database, options?: ListTenantsOptions) {
  const limit = Math.min(options?.limit ?? 50, 100);
  const offset = options?.offset ?? 0;

  const baseQuery = db.select().from(tenants);
  const countQuery = db.select({ total: count() }).from(tenants);

  let rows: (typeof tenants.$inferSelect)[];
  let totalRows: { total: number }[];

  if (options?.status) {
    rows = await baseQuery
      .where(eq(tenants.status, options.status))
      .limit(limit)
      .offset(offset);
    totalRows = await countQuery.where(eq(tenants.status, options.status));
  } else {
    rows = await baseQuery.limit(limit).offset(offset);
    totalRows = await countQuery;
  }

  return {
    tenants: rows,
    total: totalRows[0]?.total ?? 0,
  };
}

export async function deleteTenant(db: Database, tenantId: string): Promise<void> {
  await db.delete(tenants).where(eq(tenants.id, tenantId));
}
