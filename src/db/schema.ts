import {
  pgTable,
  uuid,
  text,
  timestamp,
  jsonb,
  boolean,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import type { ThemeConfig } from '../lib/renderers/types.js';

// ---------------------------------------------------------------------------
// tenants
// ---------------------------------------------------------------------------
export const tenants = pgTable(
  'tenants',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    slug: text('slug').notNull().unique(),
    contactEmail: text('contact_email'),
    contactName: text('contact_name'),
    status: text('status')
      .notNull()
      .default('active')
      .$type<'active' | 'inactive'>(),
    settings: jsonb('settings').notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index('idx_tenants_slug').on(table.slug)],
);

// ---------------------------------------------------------------------------
// api_keys  (RLS applied via migration SQL)
// ---------------------------------------------------------------------------
export const apiKeys = pgTable(
  'api_keys',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    keyPrefix: text('key_prefix').notNull(),
    lookupHash: text('lookup_hash').notNull().unique(),
    keyHash: text('key_hash').notNull(),
    status: text('status')
      .notNull()
      .default('active')
      .$type<'active' | 'revoked'>(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  (table) => [
    // Partial index for active key lookup by hash
    index('idx_api_keys_lookup_hash').on(table.lookupHash).where(sql`status = 'active'`),
  ],
);

// ---------------------------------------------------------------------------
// tenant_credentials  (RLS applied via migration SQL)
// ---------------------------------------------------------------------------
export const tenantCredentials = pgTable(
  'tenant_credentials',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    platform: text('platform')
      .notNull()
      .$type<'apple' | 'google'>(),
    status: text('status')
      .notNull()
      .default('active')
      .$type<'active' | 'pending' | 'previous'>(),
    // Stored as base64-encoded strings (bytea serialized by postgres.js)
    encryptedData: text('encrypted_data').notNull(),
    iv: text('iv').notNull(),
    authTag: text('auth_tag').notNull(),
    keyId: text('key_id').notNull().default('v1'),
    metadata: jsonb('metadata').notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    // Non-unique index for credential lookups by tenant and platform
    index('idx_credentials_tenant_platform')
      .on(table.tenantId, table.platform)
      .where(sql`status = 'active'`),
    // Unique partial index: only one active credential per tenant per platform
    uniqueIndex('idx_active_credential')
      .on(table.tenantId, table.platform)
      .where(sql`status = 'active'`),
  ],
);

// ---------------------------------------------------------------------------
// themes  (RLS applied via migration SQL)
// ---------------------------------------------------------------------------
export const themes = pgTable(
  'themes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description'),
    config: jsonb('config').notNull().$type<ThemeConfig>(),
    isDefault: boolean('is_default').notNull().default(false),
    status: text('status').notNull().default('active').$type<'active' | 'archived'>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_themes_tenant').on(table.tenantId).where(sql`status = 'active'`),
    uniqueIndex('idx_themes_tenant_default')
      .on(table.tenantId)
      .where(sql`is_default = true AND status = 'active'`),
  ],
);

export type Tenant = typeof tenants.$inferSelect;
export type NewTenant = typeof tenants.$inferInsert;
export type ApiKey = typeof apiKeys.$inferSelect;
export type NewApiKey = typeof apiKeys.$inferInsert;
export type TenantCredential = typeof tenantCredentials.$inferSelect;
export type NewTenantCredential = typeof tenantCredentials.$inferInsert;
export type Theme = typeof themes.$inferSelect;
export type NewTheme = typeof themes.$inferInsert;
