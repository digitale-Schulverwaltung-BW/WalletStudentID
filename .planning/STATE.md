# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-03-03)

**Core value:** When a school management system creates a pass, the student receives working download links for both Apple and Google wallets.
**Current focus:** Phase 1: Multi-Tenant API Foundation

## Current Position

Phase: 1 of 5 (Multi-Tenant API Foundation)
Plan: 4 of 4 in current phase
Status: Executing
Last activity: 2026-03-03 -- Completed plan 03 (API key service, dual-hash storage, tenant auth hook) and plan 04 (credential upload, validation, encryption, rotation)

Progress: [####░░░░░░] 26%

## Performance Metrics

**Velocity:**
- Total plans completed: 4
- Average duration: 3.25 min
- Total execution time: 0.2 hours

**By Phase:**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| Phase 1 (01-01) | 1 | 6 min | 6 min |
| Phase 1 (01-02) | 1 | 1 min | 1 min |
| Phase 1 (01-03) | 1 | ~2 min | 2 min |
| Phase 1 (01-04) | 1 | 3 min | 3 min |

**Recent Trend:**
- Last 5 plans: 6 min, 1 min, 2 min, 3 min
- Trend: Stable

*Updated after each plan completion*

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

### Pending Todos

None yet.

### Blockers/Concerns

- [Phase 1]: package versions verified at npmjs.com (2026-03-03) -- RESOLVED
- [Phase 3]: Apple WWDR certificate version must be confirmed (G4 assumed) before building signing pipeline
- [Phase 3]: Google Wallet Generic pass type schema and field names must be verified against current docs
- [Phase 4]: APNs p8 auth key setup and push topic format for wallet passes needs verification

## Session Continuity

Last session: 2026-03-03
Stopped at: Completed 01-03-PLAN.md (API key service, management routes, tenant auth hook)
Resume file: .planning/phases/01-multi-tenant-api-foundation/01-03-SUMMARY.md
