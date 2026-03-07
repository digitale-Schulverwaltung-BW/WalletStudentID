---
phase: 02-theme-system
plan: "02"
subsystem: database
tags: [drizzle, postgres, rls, jsonb, themes]

# Dependency graph
requires:
  - phase: 02-01
    provides: ThemeConfig type definition in src/lib/renderers/types.ts
  - phase: 01-01
    provides: tenants table and RLS pattern (withTenant/app.tenant_id)
provides:
  - themes Drizzle table definition exported from src/db/schema.ts
  - 0001_theme_system.sql migration with CREATE TABLE, indexes, RLS, and GRANT
  - Theme and NewTheme inferred TypeScript types
affects: [02-03, 02-04, 03-pass-generation]

# Tech tracking
tech-stack:
  added: [drizzle-orm boolean column type]
  patterns: [partial unique index for default-theme race condition guard, jsonb column with .$type<T>() for compile-time safety]

key-files:
  created: [src/db/migrations/0001_theme_system.sql]
  modified: [src/db/schema.ts]

key-decisions:
  - "Partial unique index idx_themes_tenant_default on (tenant_id) WHERE is_default=true AND status='active' enforces one-default-per-tenant at the DB level, eliminating the race condition described in RESEARCH.md"
  - "Themes use same RLS pattern (NULLIF(current_setting('app.tenant_id', TRUE), '')::uuid) as api_keys and tenant_credentials for consistency"
  - "config column uses .$type<ThemeConfig>() for compile-time type safety while storing as jsonb for schema evolution flexibility"

patterns-established:
  - "New tables reference tenants.id with ON DELETE cascade and apply the same RLS tenant_isolation policy pattern"
  - "Sequential migration naming (0001_, 0002_, ...) after initial schema in 0000_initial_schema.sql"

requirements-completed: [THEME-01, THEME-02]

# Metrics
duration: 1min
completed: 2026-03-03
---

# Phase 2 Plan 02: Theme System Database Schema Summary

**Drizzle themes table with ThemeConfig-typed jsonb column, partial unique index preventing default-theme race condition, and RLS tenant isolation policy in SQL migration**

## Performance

- **Duration:** 1 min
- **Started:** 2026-03-03T00:10:01Z
- **Completed:** 2026-03-03T00:11:09Z
- **Tasks:** 2
- **Files modified:** 2

## Accomplishments
- Added themes table to src/db/schema.ts with all required columns (id, tenantId, name, description, config, isDefault, status, createdAt, updatedAt)
- config column typed as `.$type<ThemeConfig>()` for compile-time safety — round-tripping ThemeConfig through jsonb is type-safe
- Created 0001_theme_system.sql migration with CREATE TABLE, two partial indexes (one unique), RLS policy, and GRANT
- Partial unique index `idx_themes_tenant_default` on (tenant_id) WHERE is_default=true AND status='active' guards against the race condition described in RESEARCH.md
- TypeScript compiles cleanly (`npx tsc --noEmit` passes with no errors)

## Task Commits

Each task was committed atomically:

1. **Task 1: Add themes table to Drizzle schema** - `3ae1123` (feat)
2. **Task 2: Create SQL migration for themes table** - `cca74ca` (feat)

## Files Created/Modified
- `src/db/schema.ts` - Added boolean import, ThemeConfig import, themes table definition, Theme/NewTheme type exports
- `src/db/migrations/0001_theme_system.sql` - CREATE TABLE themes, idx_themes_tenant partial index, idx_themes_tenant_default partial unique index, RLS policy, GRANT

## Decisions Made
- Partial unique index `idx_themes_tenant_default` on `(tenant_id)` WHERE `is_default = true AND status = 'active'` enforces exactly one active default theme per tenant at the database level — eliminates the race condition without requiring application-level locking
- Used the same RLS pattern as api_keys and tenant_credentials: `NULLIF(current_setting('app.tenant_id', TRUE), '')::uuid` for consistency
- config column uses `.$type<ThemeConfig>()` for compile-time type safety while storing as jsonb for forward-compatible schema evolution

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- themes table definition ready for use in the theme service layer (02-03)
- ThemeConfig round-trip safety guaranteed by .$type<>() typing
- Migration 0001 must be applied after 0000_initial_schema.sql (tenants table must exist first)

---
*Phase: 02-theme-system*
*Completed: 2026-03-03*
