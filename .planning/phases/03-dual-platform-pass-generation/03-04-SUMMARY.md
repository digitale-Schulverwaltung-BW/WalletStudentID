---
phase: 03-dual-platform-pass-generation
plan: "04"
subsystem: pass-service
tags: [pass-generation, orchestration, idempotency, api-routes, tenant-auth]
dependency_graph:
  requires:
    - 03-01 (database schema: passes table, StudentData type)
    - 03-02 (Apple signer: generateApplePkpass)
    - 03-03 (Google signer: createGooglePass, GoogleSignerOutput)
    - 02-03 (theme service: getTheme)
    - 01-01 (withTenant, database plugin)
    - 01-03 (tenant-auth plugin)
    - 01-04 (credential encryption: decryptFromDb)
  provides:
    - src/services/pass.service.ts (createPass, getPass exports)
    - src/routes/v1/passes.ts (POST /v1/passes, GET /v1/passes/:id)
    - config env vars: BASE_URL, LINK_SIGNING_SECRET, GOOGLE_WALLET_ISSUER_ID, APPLE_WALLET_WEB_SERVICE_URL
  affects:
    - src/app.ts (passRoutesPlugin registration)
    - src/plugins/admin-auth.ts (exclusion list extended)
    - src/config.ts (AppConfig extended with 4 new env vars)
    - src/db/schema.ts (StudentData.authToken? field added)
tech_stack:
  added: []
  patterns:
    - Promise.allSettled for parallel Apple+Google signer execution
    - idempotency by external_id + tenantId lookup before running signers
    - withTenant for all DB operations (RLS enforcement)
    - JWT re-signing for Google save link refresh (same objectId, fresh iat)
    - WWDR PEM cached at module level (readFileSync once on first call)
key_files:
  created:
    - src/services/pass.service.ts
    - src/routes/v1/passes.ts
  modified:
    - src/app.ts
    - src/plugins/admin-auth.ts
    - src/config.ts
    - src/db/schema.ts
decisions:
  - "ThemeConfig.images uses flat structure ({logo, hero, thumbnail, icon}) not nested apple/google sub-objects — plan spec had hypothetical subfield paths, actual schema used"
  - "loadGoogleCredentials() extracted as internal helper for JWT re-signing in both idempotency path and getPass() — avoids duplicating credential decrypt logic"
  - "authToken stored in StudentData snapshot (added authToken? to StudentData interface) — Plan 05 download endpoint can retrieve it without re-querying separately"
  - "APPLE_WALLET_WEB_SERVICE_URL startup assertion added to registerConfig() — fails fast at boot if misconfigured, not at first pass generation request"
  - "config schema updated with 4 new required env vars as part of Task 1 to allow TypeScript compilation — logically belongs to Task 2 but needed to unblock compilation verification"
metrics:
  duration: 50 min
  completed: 2026-03-04
  tasks_completed: 2
  files_created: 2
  files_modified: 4
---

# Phase 3 Plan 4: Pass Service and Routes Summary

**One-liner:** Pass creation service with Promise.allSettled orchestration, external_id idempotency, partial failure handling, and POST/GET REST routes behind tenant API key auth.

## What Was Built

### src/services/pass.service.ts

Orchestrates pass creation across both platforms in a single function call:

**createPass() algorithm:**
1. Idempotency check: queries passes table by (tenantId, externalId). If found, returns existing pass with fresh links (Apple HMAC token regenerated, Google JWT re-signed with same objectId and fresh iat). Updates linksExpireAt in DB.
2. Loads theme via getTheme(), Apple and Google credentials via withTenant() queries on tenant_credentials. Decrypts both with decryptFromDb().
3. Resolves image URLs: input overrides take precedence over theme config defaults (flat `images.logo`, `images.hero`, etc.). Builds resolvedImageUrls object, strips undefined keys.
4. Generates pass UUID via randomUUID() (PASS-10: never derived from student data). Generates authToken UUID for Phase 4 callbacks.
5. Runs generateApplePkpass() and createGooglePass() concurrently via Promise.allSettled().
6. Evaluates results: both failed → throws AppError 500 BOTH_PLATFORMS_FAILED; one failed → HTTP 200 with error field.
7. Persists pass record with studentData snapshot including resolved image URLs (critical for Plan 05 download endpoint to regenerate .pkpass without re-loading theme).
8. Returns PassResponse with time-limited links (15-min TTL via LINK_TTL_SECONDS).

**getPass() algorithm:**
Same link refresh logic as idempotency path: regenerates Apple HMAC URL and Google JWT save link, updates linksExpireAt, returns PassResponse.

### src/routes/v1/passes.ts

- POST /v1/passes: Ajv validates theme_id (uuid), external_id (string 1-255), student object (9 required fields with format checks), optional image URL overrides. Returns 200 with PassResponse.
- GET /v1/passes/:id: Validates id as UUID. Returns 200 with PassResponse.
- Both routes use tenantAuth scoped inside the plugin (same pattern as themes.ts).

### Updated files

- **src/config.ts**: Added BASE_URL, LINK_SIGNING_SECRET (minLength 32), GOOGLE_WALLET_ISSUER_ID, APPLE_WALLET_WEB_SERVICE_URL to @fastify/env schema and AppConfig. Added startup assertion: APPLE_WALLET_WEB_SERVICE_URL must end with '/'.
- **src/app.ts**: Registered passRoutesPlugin at root prefix (routes declare full paths).
- **src/plugins/admin-auth.ts**: Added /v1/passes exclusion to skip admin key check (tenant key auth).
- **src/db/schema.ts**: Added authToken? to StudentData interface for Phase 4 Apple callback auth token storage.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] ThemeConfig.images uses flat structure, not nested apple/google sub-objects**
- **Found during:** Task 1 — implementing resolvedImageUrls
- **Issue:** Plan spec referenced `theme.config.images?.apple?.logo` and `theme.config.images?.google?.hero`, but the actual ThemeConfig.images interface in types.ts has a flat structure: `{ logo?, hero?, thumbnail?, icon? }`.
- **Fix:** Used actual flat paths: `theme.config.images?.logo`, `theme.config.images?.hero`, etc.
- **Files modified:** src/services/pass.service.ts
- **Commit:** 9d4b9a1

**2. [Rule 2 - Missing field] authToken field missing from StudentData interface**
- **Found during:** Task 1 — TypeScript compilation
- **Issue:** Plan specifies storing authToken in the studentData snapshot, but StudentData interface in schema.ts didn't include the field, causing a TypeScript error.
- **Fix:** Added `authToken?: string` to StudentData interface.
- **Files modified:** src/db/schema.ts
- **Commit:** 9d4b9a1

**3. [Rule 3 - Blocking] Config env vars needed for TypeScript to compile Task 1**
- **Found during:** Task 1 verification (TypeScript check)
- **Issue:** pass.service.ts references config.BASE_URL, config.LINK_SIGNING_SECRET, etc., but these weren't in AppConfig yet. Plan assigns config updates to Task 2, but TypeScript compilation was blocked.
- **Fix:** Updated src/config.ts (Task 2 scope) as part of completing Task 1's compilation check.
- **Files modified:** src/config.ts
- **Commit:** 9d4b9a1

## Self-Check: PASSED

| Check | Result |
|-------|--------|
| src/services/pass.service.ts exists | FOUND |
| src/routes/v1/passes.ts exists | FOUND |
| 03-04-SUMMARY.md exists | FOUND |
| commit 9d4b9a1 (Task 1) | FOUND |
| commit 94e89cd (Task 2) | FOUND |
| TypeScript compilation | CLEAN |
