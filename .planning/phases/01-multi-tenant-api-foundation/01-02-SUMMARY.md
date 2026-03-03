---
phase: 01-multi-tenant-api-foundation
plan: 02
subsystem: api
tags: [fastify, drizzle-orm, postgres, typescript, tenant-crud, admin-auth, health-check, timing-safe]

requires:
  - phase: 01-01
    provides: "Fastify app factory, Drizzle ORM database plugin, AppError hierarchy, tenants/api_keys/tenant_credentials schema"

provides:
  - Platform admin auth plugin (Bearer token with timingSafeEqual, protects all /v1/ routes)
  - Tenant CRUD service with createTenant, getTenant, updateTenant, listTenants functions
  - Tenant REST routes at POST/GET/PATCH /v1/tenants with Ajv JSON Schema validation
  - Health check endpoint at GET /health with database connectivity and latency measurement

affects:
  - 01-03 (API key auth plan registers routes under /v1/, admin-auth will protect them automatically)
  - All future phases (tenant CRUD is the foundation for all tenant-scoped operations)

tech-stack:
  added: []
  patterns:
    - Fastify fp() plugin pattern for route files (tenant routes, health check)
    - crypto.timingSafeEqual for constant-time API key comparison (prevents timing attacks)
    - Drizzle insert().returning() for atomic create-and-return
    - Drizzle update().returning() with affected-rows check for update-or-404 pattern
    - Promise.race with setTimeout for bounded async operation timeouts (health check)

key-files:
  created:
    - src/plugins/admin-auth.ts
    - src/services/tenant.service.ts
    - src/routes/v1/tenants.ts
    - src/routes/health.ts
  modified:
    - src/app.ts

key-decisions:
  - "timingSafeEqual comparison: Buffer.from(provided).length === Buffer.from(expected).length guard before comparison avoids throwing on mismatched lengths"
  - "Slug validation in service (not just Ajv schema): slug regex check in createTenant() throws ConflictError for invalid format caught after Ajv allows values through"
  - "Health check uses postgres.js sql template tag (raw client) directly, not Drizzle, to test underlying connectivity independently of ORM layer"
  - "Promise.race with 5s timeout: health check cannot hang and block the server's response"

patterns-established:
  - "Admin route protection: adminAuthPlugin uses onRequest hook on entire fastify instance; routes outside /v1/ skip auth check by URL prefix test"
  - "Error pattern for DB conflicts: catch postgres error code '23505' (unique_violation) and re-throw as ConflictError with SLUG_TAKEN code"
  - "Route plugin dependency declaration: all route plugins declare 'database' in fp() dependencies so Drizzle is available as fastify.db"

requirements-completed:
  - TENANT-01
  - TENANT-06
  - API-05
  - API-06

duration: 1min
completed: 2026-03-03
---

# Phase 1 Plan 02: Tenant CRUD and Admin Auth Summary

**Tenant CRUD REST API under /v1/tenants with Bearer token platform admin auth and GET /health database connectivity check**

## Performance

- **Duration:** ~1 minute
- **Started:** 2026-03-03T09:09:14Z
- **Completed:** 2026-03-03T09:10:53Z
- **Tasks:** 2
- **Files modified:** 4 created, 1 modified

## Accomplishments

- Platform admin auth plugin using Bearer token with `crypto.timingSafeEqual` constant-time comparison; all `/v1/` routes protected automatically
- Tenant CRUD service with full create/read/update/list operations; slug uniqueness enforced via postgres error code 23505 catch re-thrown as 409 ConflictError
- Tenant REST routes at POST/GET/PATCH /v1/tenants with Ajv JSON Schema validation (body, params, querystring); slug changes forbidden in PATCH
- Health check at GET /health with `Promise.race` 5-second timeout; returns 200 + `latencyMs` when DB is up, 503 + error message when DB is down

## Task Commits

Each task was committed atomically:

1. **Task 1: Implement platform admin auth and tenant CRUD service + routes** - `3110967` (feat)
2. **Task 2: Implement health check endpoint with database connectivity check** - `9f31ea2` (feat)

## Files Created/Modified

- `src/plugins/admin-auth.ts` - Fastify fp() plugin with onRequest hook; Bearer token validation via timingSafeEqual; skips non-/v1/ routes
- `src/services/tenant.service.ts` - createTenant (slug validation, 23505 catch), getTenant (404), updateTenant (404), listTenants (pagination)
- `src/routes/v1/tenants.ts` - POST/GET/PATCH /v1/tenants with JSON Schema; list returns { tenants, total }
- `src/routes/health.ts` - GET /health with postgres.js SELECT 1, 5s timeout via Promise.race, 200/503 responses
- `src/app.ts` - Registered adminAuthPlugin, healthPlugin, and tenantRoutesPlugin

## Decisions Made

- **timingSafeEqual length guard:** Buffer.from(provided).length === Buffer.from(expected).length must be checked before calling timingSafeEqual (which throws on length mismatch rather than returning false)
- **Slug validation in service layer:** Ajv validates pattern/length via JSON Schema; service layer also validates for the code path where createTenant is called outside HTTP context
- **postgres.js direct query in health check:** Uses `fastify.sql\`SELECT 1\`` (raw postgres.js) rather than Drizzle to test actual connection pool health without ORM overhead
- **Promise.race for timeout:** Node.js native pattern; no external timeout library needed for 5-second DB health check bound

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None. TypeScript compiled with zero errors after each task.

## User Setup Required

None - database connection and PLATFORM_ADMIN_KEY are configured via environment variables documented in `.env.example`.

## Next Phase Readiness

- Platform admin auth is in place; Plan 03 tenant routes will be automatically protected
- Tenant CRUD provides the foundation for API key management (Plan 03)
- Health check satisfies operational readiness requirement (API-05)
- No blockers for Plan 03

## Self-Check: PASSED
