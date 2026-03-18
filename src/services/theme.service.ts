import { eq, and, desc } from 'drizzle-orm';
import { themes } from '../db/schema.js';
import { withTenant } from '../plugins/database.js';
import { ValidationError, NotFoundError, ConflictError } from '../lib/errors.js';
import type { ThemeConfig, RenderingPreview } from '../lib/renderers/types.js';
import { renderApplePreview } from '../lib/renderers/apple.renderer.js';
import { renderGooglePreview } from '../lib/renderers/google.renderer.js';
import type { Database } from '../plugins/database.js';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ThemeRecord = typeof themes.$inferSelect;

// ---------------------------------------------------------------------------
// Apple platform constraints (per PLAN 02-03 specification)
// header: 1, primary: 1, secondary: 2, auxiliary: 3, back: unlimited
// Combined secondary + auxiliary constraint: max 4 (for square barcode / QR code layout)
// ---------------------------------------------------------------------------

const APPLE_LIMITS: Record<string, number> = {
  header:    1,
  primary:   1,
  secondary: 2,
  auxiliary: 3,
  back:      Infinity,
};

// ---------------------------------------------------------------------------
// Platform constraint validation (Layer 2 — service layer)
// Layer 1 (Ajv/Fastify structural shape) is handled at the route layer.
// ---------------------------------------------------------------------------

/**
 * Validate a ThemeConfig against Apple platform constraints.
 * Throws ValidationError with field-level errors if any constraint is violated.
 */
export function validateThemeConstraints(config: ThemeConfig): void {
  const errors: Array<{ field: string; code: string; message: string }> = [];

  for (const position of Object.keys(config.positions) as Array<keyof typeof config.positions>) {
    const fieldDefs = config.positions[position];
    if (!fieldDefs || fieldDefs.length === 0) continue;

    // Validate each field definition has exactly one of field/fields (and correct types)
    fieldDefs.forEach((f, i) => {
      if (!f.field && !f.fields) {
        errors.push({
          field: `positions.${position}[${i}]`,
          code: 'FIELD_REQUIRED',
          message: 'Each slot must have either "field" (single field name) or "fields" (array of field names)',
        });
      } else if (f.field && f.fields) {
        errors.push({
          field: `positions.${position}[${i}]`,
          code: 'FIELD_CONFLICT',
          message: 'A field definition must have either "field" or "fields", not both',
        });
      } else if (f.field !== undefined && typeof f.field !== 'string') {
        errors.push({
          field: `positions.${position}[${i}].field`,
          code: 'INVALID_FIELD_TYPE',
          message: 'Use "fields" (plural array) to combine multiple fields; "field" must be a single field name string',
        });
      }
    });

    const limit = APPLE_LIMITS[position as string];
    if (limit !== undefined && fieldDefs.length > limit) {
      errors.push({
        field: `positions.${position}.fields`,
        code: 'APPLE_FIELD_LIMIT_EXCEEDED',
        message: `Apple generic pass allows max ${limit} field(s) in ${position}, got ${fieldDefs.length}`,
      });
    }
  }

  // Combined secondary + auxiliary slot count constraint (Apple generic pass with square barcode)
  const secondary = config.positions.secondary?.length ?? 0;
  const auxiliary = config.positions.auxiliary?.length ?? 0;
  const total = secondary + auxiliary;
  if (total > 4) {
    errors.push({
      field: 'positions.secondary+auxiliary',
      code: 'APPLE_COMBINED_FIELD_LIMIT_EXCEEDED',
      message: `Apple generic pass: secondary + auxiliary fields combined max 4, got ${total}`,
    });
  }

  if (errors.length > 0) {
    throw new ValidationError(
      'THEME_CONSTRAINT_VIOLATION',
      'Theme configuration violates platform constraints',
      errors,
    );
  }
}

// ---------------------------------------------------------------------------
// validateThemeConfig — dry-run: validate + render preview, no persistence
// ---------------------------------------------------------------------------

/**
 * Validate a ThemeConfig and produce a RenderingPreview without persisting anything.
 * Used by the POST /v1/themes/validate endpoint.
 *
 * Throws ValidationError if constraints are violated.
 */
export function validateThemeConfig(config: ThemeConfig): RenderingPreview {
  validateThemeConstraints(config);

  const apple = renderApplePreview(config);
  const google = renderGooglePreview(config);

  return { apple, google };
}

// ---------------------------------------------------------------------------
// createTheme
// ---------------------------------------------------------------------------

interface CreateThemeInput {
  name: string;
  description?: string;
  config: ThemeConfig;
  isDefault?: boolean;
}

/**
 * Create a new theme scoped to the authenticated tenant.
 * Returns the persisted theme record plus a RenderingPreview.
 */
export async function createTheme(
  db: Database,
  tenantId: string,
  input: CreateThemeInput,
): Promise<ThemeRecord & { preview: RenderingPreview }> {
  // Validate platform constraints before touching the database
  validateThemeConstraints(input.config);

  try {
    const result = await withTenant(db, tenantId, async (tx) => {
      const [inserted] = await tx
        .insert(themes)
        .values({
          tenantId,
          name: input.name,
          description: input.description ?? null,
          config: input.config,
          isDefault: input.isDefault ?? false,
          status: 'active',
          updatedAt: new Date(),
        })
        .returning();

      return inserted;
    });

    const preview = validateThemeConfig(input.config);

    return { ...result, preview };
  } catch (error) {
    // Partial unique index idx_themes_tenant_default fires when trying to set
    // is_default=true while another active default already exists for this tenant
    if (
      error instanceof Error &&
      'code' in error &&
      (error as { code: string }).code === '23505'
    ) {
      throw new ConflictError(
        'THEME_DEFAULT_CONFLICT',
        'A default theme already exists for this tenant',
      );
    }
    throw error;
  }
}

// ---------------------------------------------------------------------------
// listThemes
// ---------------------------------------------------------------------------

/**
 * List all active themes for the authenticated tenant, ordered by createdAt DESC.
 * No preview — list endpoint is lightweight.
 */
export async function listThemes(db: Database, tenantId: string): Promise<ThemeRecord[]> {
  return withTenant(db, tenantId, async (tx) => {
    return tx
      .select()
      .from(themes)
      .where(and(eq(themes.tenantId, tenantId), eq(themes.status, 'active')))
      .orderBy(desc(themes.createdAt));
  });
}

// ---------------------------------------------------------------------------
// getTheme
// ---------------------------------------------------------------------------

/**
 * Retrieve a single theme by ID, scoped to the authenticated tenant.
 * Returns the theme record plus a RenderingPreview.
 * Throws NotFoundError if the theme does not exist or is archived.
 */
export async function getTheme(
  db: Database,
  tenantId: string,
  themeId: string,
): Promise<ThemeRecord & { preview: RenderingPreview }> {
  const result = await withTenant(db, tenantId, async (tx) => {
    const [theme] = await tx
      .select()
      .from(themes)
      .where(
        and(
          eq(themes.id, themeId),
          eq(themes.tenantId, tenantId),
          eq(themes.status, 'active'),
        ),
      )
      .limit(1);

    return theme ?? null;
  });

  if (!result) {
    throw new NotFoundError('THEME_NOT_FOUND', 'Theme not found');
  }

  const preview = validateThemeConfig(result.config);

  return { ...result, preview };
}

// ---------------------------------------------------------------------------
// updateTheme
// ---------------------------------------------------------------------------

interface UpdateThemeInput {
  name?: string;
  description?: string;
  config?: ThemeConfig;
}

/**
 * Update a theme and return the updated record plus a fresh RenderingPreview.
 * Throws NotFoundError if the theme does not exist or is archived.
 */
export async function updateTheme(
  db: Database,
  tenantId: string,
  themeId: string,
  updates: UpdateThemeInput,
): Promise<ThemeRecord & { preview: RenderingPreview }> {
  // Validate platform constraints before touching the database (if config provided)
  if (updates.config) {
    validateThemeConstraints(updates.config);
  }

  const updateData: Partial<typeof themes.$inferInsert> = {
    updatedAt: new Date(),
  };

  if (updates.name !== undefined) updateData.name = updates.name;
  if (updates.description !== undefined) updateData.description = updates.description;
  if (updates.config !== undefined) updateData.config = updates.config;

  const result = await withTenant(db, tenantId, async (tx) => {
    const [updated] = await tx
      .update(themes)
      .set(updateData)
      .where(
        and(
          eq(themes.id, themeId),
          eq(themes.tenantId, tenantId),
          eq(themes.status, 'active'),
        ),
      )
      .returning();

    return updated ?? null;
  });

  if (!result) {
    throw new NotFoundError('THEME_NOT_FOUND', 'Theme not found');
  }

  const preview = validateThemeConfig(result.config);

  return { ...result, preview };
}

// ---------------------------------------------------------------------------
// archiveTheme
// ---------------------------------------------------------------------------

/**
 * Soft-archive a theme.
 * If the theme was the default, is_default is cleared atomically in the same update.
 * Throws NotFoundError if the theme does not exist or is already archived.
 */
export async function archiveTheme(
  db: Database,
  tenantId: string,
  themeId: string,
): Promise<void> {
  await withTenant(db, tenantId, async (tx) => {
    const [existing] = await tx
      .select({ id: themes.id })
      .from(themes)
      .where(
        and(
          eq(themes.id, themeId),
          eq(themes.tenantId, tenantId),
          eq(themes.status, 'active'),
        ),
      )
      .limit(1);

    if (!existing) {
      throw new NotFoundError('THEME_NOT_FOUND', 'Theme not found');
    }

    // Archive with isDefault=false atomically (Pitfall 7: clear default on archive)
    await tx
      .update(themes)
      .set({ status: 'archived', isDefault: false, updatedAt: new Date() })
      .where(eq(themes.id, themeId));
  });
}

// ---------------------------------------------------------------------------
// setDefaultTheme
// ---------------------------------------------------------------------------

/**
 * Set a theme as the tenant default.
 * Clears any existing default first, then sets the target theme's is_default=true.
 * The partial unique index idx_themes_tenant_default enforces one-default-per-tenant at the DB level.
 * Throws NotFoundError if the target theme does not exist or is archived.
 */
export async function setDefaultTheme(
  db: Database,
  tenantId: string,
  themeId: string,
): Promise<ThemeRecord> {
  try {
    return await withTenant(db, tenantId, async (tx) => {
      // Clear any existing default for this tenant first
      await tx
        .update(themes)
        .set({ isDefault: false, updatedAt: new Date() })
        .where(
          and(
            eq(themes.tenantId, tenantId),
            eq(themes.isDefault, true),
            eq(themes.status, 'active'),
          ),
        );

      // Set the target theme as default
      const [updated] = await tx
        .update(themes)
        .set({ isDefault: true, updatedAt: new Date() })
        .where(
          and(
            eq(themes.id, themeId),
            eq(themes.tenantId, tenantId),
            eq(themes.status, 'active'),
          ),
        )
        .returning();

      if (!updated) {
        throw new NotFoundError('THEME_NOT_FOUND', 'Theme not found or archived');
      }

      return updated;
    });
  } catch (error) {
    if (
      error instanceof Error &&
      'code' in error &&
      (error as { code: string }).code === '23505'
    ) {
      throw new ConflictError(
        'THEME_DEFAULT_CONFLICT',
        'A default theme already exists for this tenant',
      );
    }
    throw error;
  }
}
