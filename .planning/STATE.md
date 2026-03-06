---
gsd_state_version: 1.0
milestone: v1.0
milestone_name: milestone
status: verifying
stopped_at: Completed 05-02 (PATCH/DELETE routes, updatePass/voidPass, voided guards)
last_updated: "2026-03-06T22:34:51.256Z"
last_activity: 2026-03-06 -- Completed 04-02 (APNs service + apple-apns credential endpoint) and 04-03 (5 Apple callback routes + admin logs + log cleanup cron)
progress:
  total_phases: 5
  completed_phases: 5
  total_plans: 19
  completed_plans: 19
  percent: 80
---

# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-03-03)

**Core value:** When a school management system creates a pass, the student receives working download links for both Apple and Google wallets.
**Current focus:** Phase 4: Apple Callback Web Service

## Current Position

Phase: 4 of 5 (Apple Callback Web Service)
Plan: 3 of 3 in current phase
Status: All plans complete — awaiting verification
Last activity: 2026-03-06 -- Completed 04-02 (APNs service + apple-apns credential endpoint) and 04-03 (5 Apple callback routes + admin logs + log cleanup cron)

Progress: [##########] 80%

## Performance Metrics

**Velocity:**
- Total plans completed: 8
- Average duration: 2.6 min
- Total execution time: ~0.3 hours

**By Phase:**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| Phase 1 (01-01) | 1 | 6 min | 6 min |
| Phase 1 (01-02) | 1 | 1 min | 1 min |
| Phase 1 (01-03) | 1 | ~2 min | 2 min |
| Phase 1 (01-04) | 1 | 3 min | 3 min |
| Phase 2 (02-01) | 1 | 2 min | 2 min |
| Phase 2 (02-02) | 1 | 1 min | 1 min |
| Phase 2 (02-03) | 1 | 3 min | 3 min |
| Phase 2 (02-04) | 1 | 1 min | 1 min |

**Recent Trend:**
- Last 5 plans: 2 min, 3 min, 2 min, 1 min, 3 min
- Trend: Stable

*Updated after each plan completion*

| Phase 03-dual-platform-pass-generation P01 | 1 | 3 min | 3 min |
| Phase 03-dual-platform-pass-generation P02 | 1 | 2 min | 2 min |
| Phase 03-dual-platform-pass-generation P03 | 1 | 3 min | 3 min |
| Phase 03-dual-platform-pass-generation P04 | 1 | 50 min | 50 min |
| Phase 03-dual-platform-pass-generation P05 | 1 | 5 min | 5 min |
| Phase 05-pass-lifecycle-google-callbacks P01 | 3 min | 3 tasks | 10 files |
| Phase 05-pass-lifecycle-google-callbacks P03 | 5 | 2 tasks | 3 files |
| Phase 05-pass-lifecycle-google-callbacks P02 | 13 min | 2 tasks | 9 files |

## Accumulated Context

### Decisions

Decisions are logged in PROJECT.md Key Decisions table.
Recent decisions affecting current work:

- [Roadmap]: 5-phase structure -- foundation, themes, pass generation, Apple callbacks, lifecycle
- [Roadmap]: Per-tenant Pass Type IDs and credentials from day one (correct starting point per research)
- [Roadmap]: Google Class/Object ID naming scheme must be designed in Phase 3 before any passes are created
- [Roadmap]: Apple callback URL on dedicated version-stable path -- decided at Phase 4, but path design baked into Phase 3 pass.json
- [Roadmap]: Both Apple and Google renderers built in parallel in Phase 2 to avoid single-platform bias
- [Phase 01-01]: Drizzle ORM 0.45.1 stable (not beta) with raw SQL RLS policies in migration files
- [Phase 01-01]: Encrypted credentials stored as base64 TEXT columns (not BYTEA) for Drizzle/postgres.js compatibility
- [Phase 01-01]: withTenant() helper uses set_config('app.tenant_id', id, TRUE) in transactions for RLS enforcement
- [Phase 01-02]: timingSafeEqual length guard required before comparison (throws on mismatch, not returns false)
- [Phase 01-02]: postgres error code 23505 caught in service layer and re-thrown as ConflictError for duplicate slug detection
- [Phase 01-02]: Health check uses raw postgres.js (fastify.sql) not Drizzle to test actual connection pool independently of ORM
- [Phase 01-03]: verifyApiKey owns the LRU cache -- tenant-auth plugin delegates fully rather than duplicating SHA-256 + cache check
- [Phase 01-03]: LRU cache stores tenantId/tenantName/tenantSlug only -- keyHash never enters cache
- [Phase 01-03]: revokeApiKey fetches lookupHash in returning() for targeted cache invalidation without extra query
- [Phase 01-03]: lastUsedAt updated fire-and-forget (void + .catch()) -- non-critical, does not block response
- [Phase 01-04]: Combined payload encryption -- p12 bytes and passphrase encrypted together as JSON blob for single-decrypt retrieval in signing pipeline
- [Phase 01-04]: Dry-run Google auth at upload time catches revoked service accounts before 3 AM pass generation failures
- [Phase 01-04]: Explicit activation flow -- new credential upload creates pending status; operator calls /activate to go live without disrupting active signing
- [Phase 02-01]: humanize/PLACEHOLDER kept in each renderer file as implementation details -- not exported from types.ts (types.ts is purely type definitions)
- [Phase 02-01]: Google textModulesData built with explicit loops (secondary, auxiliary, back) -- never Object.entries() to guarantee canonical order
- [Phase 02-01]: Apple apple_overrides protected field stripping: barcode/passTypeIdentifier/serialNumber removed before Object.assign merge
- [Phase 02-01]: Google cardTitle hardcoded as 'Student ID' system constant -- NOT from positions.header (per RESEARCH.md Pitfall 6)
- [Phase 02-02]: Partial unique index idx_themes_tenant_default on (tenant_id) WHERE is_default=true AND status='active' enforces one-default-per-tenant at the DB level, eliminating race condition
- [Phase 02-02]: config column uses .$type<ThemeConfig>() for compile-time safety while storing as jsonb for schema evolution flexibility
- [Phase 02-02]: Themes use same RLS pattern (NULLIF(current_setting('app.tenant_id', TRUE), '')::uuid) as existing tables
- [Phase 02-03]: validateThemeConstraints uses APPLE_LIMITS auxiliary:3 per plan spec, combined sec+aux max 4
- [Phase 02-03]: tenantAuth registered as scoped plugin inside theme route function (onRequest hook for all theme routes)
- [Phase 02-03]: admin-auth exclusion added for /v1/themes -- first SIS-facing routes use tenant key not admin key
- [Phase 02-04]: THEME-05: TSDoc comments on types.ts are the authoritative source for image dimension requirements -- operators find exact upload specs without consulting external documentation
- [Phase 03-01]: gitignore exception for wwdr-g4.pem: *.pem blanket rule updated with !src/assets/wwdr-g4.pem negation since WWDR cert is public, not a secret
- [Phase 03-01]: StudentData interface defined in schema.ts co-located with passes table for discoverability
- [Phase 03-02]: AppleSignerInput.images.logo_url is the only mandatory image — all others (logo@2x, thumbnail, icon, background) are optional
- [Phase 03-02]: Image pipeline validates all URLs via parallel HEAD requests (Content-Type check) before downloading — fail fast on bad URLs
- [Phase 03-02]: apple_overrides merged onto pass.props with protected field stripping — consistent with Phase 2 apple.renderer.ts pattern
- [Phase 03-03]: as any cast on GoogleAuth for walletobjects client -- googleapis TypeScript types distinguish GoogleAuth<JSONClient> from GoogleAuth<AuthClient> but runtime behavior is identical; cast avoids fragile coupling to googleapis internals
- [Phase 03-04]: ThemeConfig.images flat structure ({logo, hero, thumbnail, icon}) -- plan spec had hypothetical nested apple/google sub-objects but actual schema is flat
- [Phase 03-04]: loadGoogleCredentials() internal helper for JWT re-signing -- avoids duplicating decrypt logic in idempotency path and getPass()
- [Phase 03-04]: authToken? added to StudentData interface -- Plan 05 download endpoint can retrieve without extra query
- [Phase 03-04]: APPLE_WALLET_WEB_SERVICE_URL startup assertion in registerConfig() -- fails fast at boot if misconfigured
- [Phase 03-05]: HMAC token is the sole auth for the download endpoint -- no tenantAuth required; token encodes passId and expiry, Apple Wallet fetches without Authorization header
- [Phase 03-05]: Invalid and expired tokens both return 410 EXPIRED_LINK (not 401/403) -- consistent with Apple's expectation that expired links are gone, not unauthorized
- [Phase 03-05]: admin-auth exclusion added for /apple.pkpass URLs -- Apple Wallet fetches without Authorization header, same pattern as /v1/themes exclusion
- [Phase 04]: device_registrations.passId uses onDelete cascade — device registrations automatically cleaned up when pass is deleted
- [Phase 04]: No RLS on device_registrations or device_logs — app-layer auth (pass authToken) enforces device access; device_logs are admin-only
- [Phase 05-01]: setExpirationDate() method used on PKPass (not constructor prop) — expirationDate is in PassMethodsProps, excluded from OverridablePassProps
- [Phase 05-01]: walletPatch exported from google.signer.ts for use by pass.service.ts in LIFE-04 Google object state patches
- [Phase 05-01]: google_removed_at column added for OBJECT_DELETE callback tracking per RESEARCH.md recommendation
- [Phase 05-03]: Module-level key cache reset exposed as _resetKeyCache() for test isolation between tests with real ECDSA key pair generation
- [Phase 05-03]: SPKI envelope wrapping in toSpkiDer() handles both 65-byte raw EC points and 91-byte pre-wrapped SPKI keys from Google's key endpoint
- [Phase 05-02]: buildTextModulesForPatch mirrors buildTextModules in google.signer.ts with explicit canonical order (secondary→auxiliary→back) — no shared import to avoid coupling
- [Phase 05-02]: JWT imported at module level in pass.service.ts (not dynamic import) to allow vi.mock hoisting in tests
- [Phase 05-02]: voidPass is idempotent — already-voided passes return early without error (safe for retries)

### Pending Todos

None yet.

### Blockers/Concerns

- [Phase 1]: package versions verified at npmjs.com (2026-03-03) -- RESOLVED
- [Phase 3]: Apple WWDR certificate version must be confirmed (G4 assumed) before building signing pipeline -- RESOLVED (confirmed G4, committed to repo)
- [Phase 3]: Google Wallet Generic pass type schema and field names must be verified against current docs -- RESOLVED (genericclass/genericobject endpoints confirmed, textModulesData structure verified)
- [Phase 4]: APNs p8 auth key setup and push topic format for wallet passes needs verification

## Session Continuity

Last session: 2026-03-06T22:30:11.064Z
Stopped at: Completed 05-02 (PATCH/DELETE routes, updatePass/voidPass, voided guards)
Resume file: None
