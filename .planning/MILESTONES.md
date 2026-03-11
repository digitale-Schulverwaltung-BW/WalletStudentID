# Milestones

## v1.1 Bulk Operations + Cert Alerting (Shipped: 2026-03-11)

**Phases completed:** 2 phases (6-7), 11 plans
**Timeline:** 2026-03-03 → 2026-03-10 (7 days, ~43 commits)
**Code:** ~13,819 lines TypeScript | 266 tests green

**Key accomplishments:**
- Async bulk pass operations: POST/PATCH/DELETE /v1/passes/bulk return 202 with jobId; pg-boss queue fans out to existing createPass/updatePass/voidPass with p-limit(5) concurrency
- Per-item partial failure isolation: one failed student record does not abort the bulk job — each item processed independently with typed { code, message, retryable } error shape
- Tenant-isolated job status polling: GET /v1/jobs/:jobId returns per-item results; PostgreSQL RLS enforces cross-tenant 404 on bulk_jobs table
- Daily bulk job cleanup cron: node-cron deletes bulk_jobs older than 24 hours at 04:00 AM
- Apple p12 certificate expiration alerting: checkCertificates() scans all active Apple credentials across all tenants, fires SMTP email at 60/30/7 day thresholds with per-threshold deduplication via metadata
- SMTP-optional design: createTransporter returns null when SMTP env vars absent; alerts fall back to log.warn without crashing
- GET /v1/credentials/status: single authenticated API call returns daysRemaining and alertsSent for all tenant Apple credentials

**Tech debt:** dead insertBulkJob export; bulkRoutesPlugin lacks fp() wrapper; SUMMARY.md files lack one_liner frontmatter; Nyquist VALIDATION.md files not completed

**Archive:** .planning/milestones/v1.1-ROADMAP.md | .planning/milestones/v1.1-REQUIREMENTS.md

---

## v1.0 MVP (Shipped: 2026-03-07)

**Phases completed:** 5 phases, 19 plans
**Timeline:** 2026-03-03 → 2026-03-06 (4 days)
**Code:** ~11,800 lines TypeScript | 145 files | 258 tests green

**Key accomplishments:**
- Multi-tenant Fastify API with PostgreSQL RLS, AES-256-GCM credential encryption, Argon2 API key auth
- Abstract dual-platform theme system: JSON field mapping translates to both Apple pass.json and Google PassObject
- Apple .pkpass generation with PKCS#7 signing (passkit-generator + node-forge p12 extraction)
- Google Wallet pass generation via direct REST API with JWT save links (bypassing googleapis client — ESM/CJS interop workaround)
- Full Apple PassKit Web Service: 5 endpoints + APNs push notifications via @parse/node-apn
- Pass lifecycle: PATCH/DELETE with Google Wallet PATCH propagation and APNs fire-and-forget update push
- Google Wallet ECv2SigningOnly callback endpoint for lifecycle events (save/delete)

**Known gaps:** ACALL-01–05, ACALL-08 checkboxes not ticked in REQUIREMENTS.md (all implemented; Phase 4 verified 17/17)

**Archive:** .planning/milestones/v1.0-ROADMAP.md | .planning/milestones/v1.0-REQUIREMENTS.md

---

