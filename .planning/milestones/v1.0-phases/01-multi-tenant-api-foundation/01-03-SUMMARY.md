---
phase: 01-multi-tenant-api-foundation
plan: 03
subsystem: api
tags: [fastify, drizzle-orm, postgres, typescript, argon2, nanoid, api-keys, lru-cache, tenant-auth]

requires:
  - phase: 01-01
    provides: "Fastify app factory, Drizzle ORM database plugin, AppError hierarchy, api_keys/tenants schema, withTenant helper"
  - phase: 01-02
    provides: "Platform admin auth plugin protecting all /v1/ routes, getTenant from tenant.service"

provides:
  - API key service with wsi_live_ prefixed key generation (nanoid alphanumeric)
  - Dual-hash storage: SHA-256 lookupHash for O(1) indexed lookup, Argon2 keyHash for security verification
  - createApiKey, verifyApiKey, revokeApiKey, listApiKeys, generateApiKey, clearTenantCache exports
  - In-process LRU cache (Map-based, 1000 entries, 60s TTL) for tenant resolution -- skips DB+Argon2 on hit
  - POST/GET/DELETE /v1/tenants/:tenantId/api-keys management routes (admin-protected)
  - tenantAuth Fastify plugin (exported, not yet globally registered) for SIS route protection in later phases
  - Fastify request type augmentation with tenantId and tenant fields

affects:
  - All future phases that add SIS/tenant-scoped endpoints (register tenantAuth plugin on those prefixes)
  - Phase 3+ pass generation (uses request.tenantId from tenantAuth to scope pass operations to authenticated tenant)

tech-stack:
  added: []
  patterns:
    - Dual-hash API keys: SHA-256 for O(1) indexed lookup, Argon2 for security verification
    - Show-once key delivery: raw key returned only from createApiKey, never stored or retrievable again
    - LRU cache with Map insertion-order eviction: tenant resolution cached for 60s, invalidated on revocation
    - Cache-first verification: verifyApiKey checks LRU before DB+Argon2 for hot path optimization
    - No-disclosure auth errors: revoked, not-found, and Argon2-mismatch all return identical 401 response
    - TENANT-05 enforcement: request.tenantId set exclusively from API key, never from request body
    - Fire-and-forget lastUsedAt update: non-critical, does not block response path

key-files:
  created:
    - src/services/api-key.service.ts
    - src/routes/v1/api-keys.ts
    - src/plugins/tenant-auth.ts
  modified:
    - src/app.ts

key-decisions:
  - "verifyApiKey handles LRU cache internally -- tenant-auth plugin delegates fully to verifyApiKey rather than duplicating SHA-256 + cache check, keeping auth boundary in service layer"
  - "LRU cache stores tenantId/tenantName/tenantSlug only -- keyHash never enters cache, cache hit cannot be used to reconstruct the key"
  - "revokeApiKey fetches lookupHash in returning() clause to enable targeted cache invalidation without a separate query"
  - "lastUsedAt updated fire-and-forget (void + .catch()) -- non-critical staleness acceptable given 60s cache TTL"

patterns-established:
  - "API key auth pattern: SHA-256 O(1) index lookup -> LRU cache check -> Argon2 verify -> ForbiddenError or TenantIdentity"
  - "tenantAuth plugin not globally registered; applied per-prefix in phases that introduce SIS endpoints"
  - "All auth failure modes (missing header, not found, revoked, Argon2 mismatch) return identical 401 + INVALID_API_KEY -- no information leakage"

requirements-completed:
  - TENANT-02
  - TENANT-05
  - API-06

duration: 2min
completed: 2026-03-03
---

# Phase 1 Plan 03: API Key Service and Tenant Auth Summary

**API key management with wsi_live_ prefix format, dual SHA-256/Argon2 hash storage, show-once delivery, Map-based LRU cache (60s TTL), and tenantAuth Fastify plugin for SIS route protection**

## Performance

- **Duration:** ~2 minutes
- **Started:** 2026-03-03T09:19:27Z
- **Completed:** 2026-03-03T09:21:48Z
- **Tasks:** 2
- **Files modified:** 3 created, 1 modified

## Accomplishments

- API key service generating wsi_live_{32 alphanumeric} keys via nanoid with custom alphabet; dual hashes stored (SHA-256 for indexed lookup, Argon2 for security); raw key returned once only
- In-process LRU cache (Map-based, 1000 entries, 60-second TTL) for tenant resolution; cache hit skips DB query and Argon2 verification entirely; targeted cache invalidation on key revocation
- REST routes POST/GET/DELETE /v1/tenants/:tenantId/api-keys with UUID param validation; automatically protected by existing admin-auth plugin
- tenantAuth Fastify plugin exporting `tenantAuth`; reads Bearer token, delegates to verifyApiKey (cache-aware), augments request with tenantId and tenant; uniform 401 for all auth failures prevents key existence disclosure; ForbiddenError propagates as 403 for inactive tenants

## Task Commits

Each task was committed atomically:

1. **Task 1: Build API key service with generation, dual-hash storage, and verification** - `57ed1d4` (feat)
2. **Task 2: Create API key management routes and tenant auth hook** - `e41dcf6` (feat)

**Plan metadata:** (docs commit below)

## Files Created/Modified

- `src/services/api-key.service.ts` - generateApiKey, createApiKey, verifyApiKey, revokeApiKey, listApiKeys, clearTenantCache with LRU cache
- `src/routes/v1/api-keys.ts` - POST/GET/DELETE routes under /v1/tenants/:tenantId/api-keys via fp() plugin
- `src/plugins/tenant-auth.ts` - Fastify onRequest hook plugin with request type augmentation (tenantId, tenant)
- `src/app.ts` - Added apiKeyRoutesPlugin import and registration under /v1 prefix

## Decisions Made

- **verifyApiKey owns the cache:** The tenantAuth plugin delegates fully to `verifyApiKey` instead of duplicating SHA-256 computation and cache lookup. Keeps the auth boundary in the service layer, single point of truth for cache logic.
- **LRU cache stores identity only:** Cache entries contain tenantId/tenantName/tenantSlug and verifiedAt timestamp. The keyHash never enters the cache; a cache hit cannot be used to reconstruct the API key.
- **lookupHash in returning() clause for revocation:** `revokeApiKey` includes `lookupHash` in `.returning()` so targeted cache invalidation requires no additional query -- eliminates a round-trip.
- **fire-and-forget lastUsedAt:** Updated asynchronously via `void db.update(...).catch(() => {})` because slight staleness is acceptable; blocking the response path for a non-critical field would add Argon2-equivalent latency on every cache miss.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None. TypeScript compiled with zero errors after each task.

## User Setup Required

None - no external service configuration required. Database connection must be established before testing the endpoints.

## Next Phase Readiness

- tenantAuth plugin is complete and exported from `src/plugins/tenant-auth.ts`; future phases register it on SIS endpoint prefixes to activate per-tenant auth
- API key management endpoints are live and ready for use by platform operators
- LRU cache will scale to 1000 concurrent tenants before eviction begins
- No blockers for Phase 1 Plan 04 (credential upload) or later phases

## Self-Check: PASSED
