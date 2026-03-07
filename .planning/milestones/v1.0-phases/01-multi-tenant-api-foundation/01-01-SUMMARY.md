---
phase: 01-multi-tenant-api-foundation
plan: 01
subsystem: api
tags: [fastify, drizzle-orm, postgres, typescript, aes-256-gcm, rls, node-forge, argon2]

requires: []

provides:
  - Fastify 5.x application factory (buildApp) with Ajv validation, pino logging, helmet, and rate limiting
  - PostgreSQL Drizzle ORM schema: tenants, api_keys, tenant_credentials tables
  - SQL migration (0000_initial_schema.sql) with RLS policies on api_keys and tenant_credentials
  - withTenant() helper for transaction-scoped tenant isolation via set_config
  - AES-256-GCM encrypt/decrypt module with base64 DB serialization helpers
  - Typed AppError hierarchy (ValidationError, AuthenticationError, ForbiddenError, NotFoundError, ConflictError)
  - Structured error handler: Ajv validation -> field-level details, AppError -> typed response, unknown -> 500

affects:
  - 01-02 (API key auth depends on api_keys schema and withTenant)
  - 01-03 (credential upload depends on tenant_credentials schema and encryption module)
  - All future phases (app factory, error handling, DB plugin are shared foundations)

tech-stack:
  added:
    - fastify@5.7.4
    - drizzle-orm@0.45.1
    - drizzle-kit@0.31.9
    - postgres@3.4.8
    - @node-rs/argon2@2.0.2
    - nanoid@5.1.6
    - node-forge@1.3.3
    - "@fastify/multipart@9.4.0"
    - "@fastify/rate-limit@10.3.0"
    - "@fastify/helmet@13.0.2"
    - "@fastify/env@5.0.3"
    - google-auth-library@9.15.1
    - typescript@5.9.3
    - tsx@4.21.0
    - tsup@8.5.1
    - vitest@4.0.18
    - pino-pretty@13.1.3
  patterns:
    - Fastify plugin pattern with fp() for database, error-handler decorators
    - RLS via set_config('app.tenant_id', tenantId, TRUE) in transactions (not plain SET)
    - AppError hierarchy with machine-readable codes for all error types
    - Dual-hash API keys: SHA-256 for fast O(1) lookup, Argon2 for security verification
    - Encrypted credentials stored as base64 TEXT (not BYTEA) for Drizzle compatibility
    - env validation via @fastify/env with JSON Schema before any route registration

key-files:
  created:
    - package.json
    - tsconfig.json
    - .env.example
    - .gitignore
    - drizzle.config.ts
    - src/config.ts
    - src/server.ts
    - src/app.ts
    - src/lib/errors.ts
    - src/lib/encryption.ts
    - src/lib/encryption.test.ts
    - src/plugins/error-handler.ts
    - src/plugins/database.ts
    - src/db/schema.ts
    - src/db/migrations/0000_initial_schema.sql
  modified:
    - .gitignore

key-decisions:
  - "Drizzle ORM 0.45.1 stable (not 1.0.0-beta) with raw SQL RLS policies in migration files"
  - "Credentials stored as base64 TEXT columns (not BYTEA) to avoid Drizzle/postgres.js serialization complexity"
  - "Rate limiting keyed by tenant ID when authenticated, fallback to IP for unauthenticated requests"
  - "Partial index idx_active_credential on tenant_credentials(tenant_id, platform) WHERE status='active' enforces single active credential per platform"
  - "app_user role creation in migration follows principle of least privilege for future production use"

patterns-established:
  - "Error pattern: throw AppError subclass (ValidationError, NotFoundError, etc.) anywhere in code, error-handler formats to { error: { code, message, details? } }"
  - "Tenant scoping: always use withTenant(db, tenantId, callback) for RLS-protected tables; never query api_keys or tenant_credentials without tenant context"
  - "Encryption pattern: encryptToDb() for storing, decryptFromDb() for retrieving from TEXT columns"
  - "Config: all env vars loaded and typed via @fastify/env on startup; access via fastify.config"

requirements-completed:
  - TENANT-01
  - TENANT-07
  - API-02
  - API-03
  - API-04

duration: 6min
completed: 2026-03-03
---

# Phase 1 Plan 01: Project Bootstrap Summary

**Fastify 5 app factory with Drizzle ORM schema, RLS-enforced tenant isolation, AES-256-GCM encryption, and typed error hierarchy on Node.js/TypeScript ESM project**

## Performance

- **Duration:** ~6 minutes
- **Started:** 2026-03-03T14:59:35Z
- **Completed:** 2026-03-03T15:05:45Z
- **Tasks:** 4
- **Files modified:** 15 created, 1 modified

## Accomplishments

- Bootstrapped Node.js ESM TypeScript project with all Phase 1 production and dev dependencies at pinned versions
- Fastify 5 app factory with Ajv allErrors validation, pino logger (pretty-print in dev), @fastify/helmet, @fastify/rate-limit (100/min, tenant-keyed), and @fastify/env config
- Drizzle ORM schema for tenants, api_keys, tenant_credentials with foreign keys, partial indexes (active-only lookups), and unique constraint on active credential per platform
- Migration SQL with RLS ENABLE on api_keys and tenant_credentials, tenant_isolation policies using NULLIF(current_setting('app.tenant_id', TRUE), '') fail-safe pattern
- AES-256-GCM encryption module with 12-byte IV, 16-byte auth tag, base64 DB serialization, and getMasterKey() with env validation
- Typed AppError hierarchy (Validation, Authentication, Forbidden, NotFound, Conflict) with machine-readable codes and Fastify error handler mapping Ajv field-level details

## Task Commits

Each task was committed atomically:

1. **Task 1: Initialize project, install dependencies, TypeScript, config, and server entry** - `f325f96` (chore)
2. **Task 2: Build error handling, Fastify app factory, and plugins** - `8c45dfb` (feat)
3. **Task 3: Define database schema with Drizzle ORM, create migrations, and enable RLS** - `6b2e0fd` (feat)
4. **Task 4: Build AES-256-GCM encryption module** - `18501e1` (feat)

## Files Created/Modified

- `package.json` - ESM project with all Phase 1 deps and build scripts
- `tsconfig.json` - ES2022, NodeNext module resolution, strict mode
- `.env.example` - All required env vars documented
- `.gitignore` - node_modules, dist, .env, certs, drizzle meta
- `drizzle.config.ts` - postgres-js dialect, schema/migration paths
- `src/config.ts` - @fastify/env plugin with typed AppConfig interface
- `src/server.ts` - Entry point with graceful SIGINT/SIGTERM shutdown
- `src/app.ts` - buildApp() factory registering all core plugins
- `src/lib/errors.ts` - AppError base + 5 subclasses with status codes
- `src/lib/encryption.ts` - AES-256-GCM encrypt/decrypt + DB helpers
- `src/lib/encryption.test.ts` - 11 smoke tests for round-trip and error cases
- `src/plugins/error-handler.ts` - Fastify error handler with Ajv + AppError mapping
- `src/plugins/database.ts` - postgres.js + Drizzle plugin + withTenant() helper
- `src/db/schema.ts` - Drizzle table definitions with indexes and type exports
- `src/db/migrations/0000_initial_schema.sql` - Generated DDL + appended RLS statements

## Decisions Made

- **Drizzle stable (0.45.1) over beta (1.0.0-beta):** RLS policies appended to SQL migration files rather than using Drizzle's beta pgPolicy() API -- explicit, debuggable, no beta risk
- **Base64 TEXT over BYTEA for encrypted fields:** Avoids postgres.js BYTEA serialization complexity with Drizzle; base64 strings are portable and unambiguous
- **Rate limit key: tenant ID > IP:** Authenticated requests rate-limited per tenant (correct for multi-tenant SaaS); unauthenticated requests fall back to IP
- **app_user role in migration:** Principle of least privilege pattern -- superuser bypasses RLS, so production connections should use app_user

## Deviations from Plan

None - plan executed exactly as written. The schema file was created before Task 3 because database.ts (Task 2) imports it, which is a minor task ordering detail with no functional impact.

## Issues Encountered

None. TypeScript compiled with zero errors after each task. All encryption smoke tests passed on first run.

## User Setup Required

None - no external service configuration required at this stage. Database connection requires a local PostgreSQL instance for later plans.

## Next Phase Readiness

- Fastify app factory, error handling, and database plugin are complete and ready for route registration
- RLS migration is ready to apply to a real PostgreSQL database
- Encryption module is ready for credential upload handlers (Plan 03)
- API key schema (api_keys table) is ready for Plan 02 (API key auth implementation)
- No blockers -- all Phase 1 foundation dependencies are satisfied

## Self-Check: PASSED

All 14 created files confirmed present on disk. All 4 task commits (f325f96, 8c45dfb, 6b2e0fd, 18501e1) confirmed in git history.

---
*Phase: 01-multi-tenant-api-foundation*
*Completed: 2026-03-03*
