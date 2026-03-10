---
gsd_state_version: 1.0
milestone: v1.1
milestone_name: Bulk Operations + Cert Alerting
status: planning
stopped_at: "Completed 07-05 — closed CERT-03 and CERT-04: credentialStatusPlugin double-prefix fixed, cert-alert test 4 SMTP fallback passing GREEN"
last_updated: "2026-03-10T07:49:13.843Z"
last_activity: 2026-03-07 — v1.1 roadmap created; 10/10 requirements mapped across Phase 6 and Phase 7
progress:
  total_phases: 2
  completed_phases: 2
  total_plans: 11
  completed_plans: 11
  percent: 0
---

# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-03-07 after v1.1 milestone started)

**Core value:** When a school management system creates a pass, the student receives working download links for both Apple and Google wallets.
**Current focus:** Phase 6 — Bulk Pass Operations

## Current Position

Phase: 6 of 7 (Bulk Pass Operations)
Plan: Not started
Status: Ready to plan
Last activity: 2026-03-07 — v1.1 roadmap created; 10/10 requirements mapped across Phase 6 and Phase 7

Progress: [░░░░░░░░░░] 0%

## Performance Metrics

**Velocity:**
- Total plans completed: 19 (v1.0)
- v1.1 plans completed: 0
- Average duration (v1.0): —

**By Phase (v1.1):**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| 6. Bulk Pass Operations | TBD | - | - |
| 7. Cert Expiration Alerting | TBD | - | - |
| Phase 06 P01 | 197 | 3 tasks | 7 files |
| Phase 06-bulk-pass-operations P03 | 396 | 2 tasks | 6 files |
| Phase 06 P02 | 480 | 2 tasks | 5 files |
| Phase 06-bulk-pass-operations P04 | 8 | 2 tasks | 2 files |
| Phase 06-bulk-pass-operations P05 | 2 | 2 tasks | 2 files |
| Phase 06-bulk-pass-operations P06 | 8 | 3 tasks | 3 files |
| Phase 07 P01 | 4 | 2 tasks | 4 files |
| Phase 07 P03 | 271 | 1 tasks | 2 files |
| Phase 07 P02 | 84 | 1 tasks | 1 files |
| Phase 07 P04 | 10 | 2 tasks | 2 files |
| Phase 07 P05 | 2 | 3 tasks | 2 files |

## Accumulated Context

### Decisions

Decisions are logged in PROJECT.md Key Decisions table.
Previous milestone decisions preserved in .planning/milestones/v1.0-ROADMAP.md.

**v1.1 decisions:**
- pg-boss@^10 chosen over BullMQ/Redis — no new infra, reuses existing PostgreSQL DATABASE_URL
- nodemailer@^8 chosen for SMTP — vendor-agnostic, no lock-in
- Bulk concurrency: p-limit(5) — prevents connection pool exhaustion under large batches
- Alert deduplication storage: tenant_credentials.metadata JSONB (no migration needed); revisit if audit trail required
- [Phase 06]: pg-boss@12 chosen for queue; function name collision in queue.ts fixed by renaming inner function to queuePluginFn
- [Phase 06]: Test scaffolds use try/catch dynamic import to allow running before route implementations exist
- [Phase 06]: DELETE /v1/passes/bulk uses { ids: [...uuid] } per Plan 03 spec; processBulkCreate/Update/Delete exported as standalone functions for testability alongside pg-boss workers
- [Phase 06]: processBulkCreate exported as standalone function to enable unit testing without pg-boss; route generates UUID upfront for deterministic 202 response
- [Phase 06-bulk-pass-operations]: GET /v1/jobs/:jobId uses flat response shape matching test scaffold expectations from Plan 01
- [Phase 06-bulk-pass-operations]: bulk-cleanup cron at 04:00 daily with 24-hour retention (distinct from log-cleanup at 03:00)
- [Phase 06-bulk-pass-operations]: vi.mocked(withTenant).mockImplementationOnce used for BULK-06 test to simulate RLS returning [] without affecting module-level mock
- [Phase 06-bulk-pass-operations]: pg-boss v12 WorkHandler always receives Job<T>[] — job[0].data is required; job.data does not exist
- [Phase 07]: SMTP env vars added as optional AppConfig properties (no startup assertion) — absent SMTP triggers log.warn fallback for CERT-04
- [Phase 07]: Wave 0 test scaffolds use dynamic import inside each it() body to produce module-not-found RED state without try/catch workaround
- [Phase 07-03]: Route uses full path /v1/credentials/status matching existing project pattern (bulk.ts/passes.ts); registered without prefix
- [Phase 07-03]: credentialStatusPlugin fp dependencies: ['database'] only — tenant-auth registered inside plugin body, not an external dependency
- [Phase 07]: Named createTransport import from nodemailer required for vi.mock named spy test compatibility
- [Phase 07]: Cert alert dedup rule: skip threshold T if any sent T' <= T (suppresses retroactive alerts after more urgent threshold fired)
- [Phase 07-04]: certCheckPlugin placed after bulkCleanupPlugin — cron plugins grouped at 03:00/04:00/05:00
- [Phase 07-04]: credentialStatusPlugin registered at /v1 prefix after bulkRoutesPlugin to group credential routes
- [Phase 07-04]: Single-instance constraint documented in cert-check.ts; pg-boss advisory lock deferred to v1.2
- [Phase 07-05]: credentialStatusPlugin registered without prefix option — plugin already contains full /v1/credentials/status path, matching bulkRoutesPlugin and passRoutesPlugin pattern
- [Phase 07-05]: makeFastify test helper uses 'smtpHost' in overrides to distinguish missing key from undefined value — preserves explicit undefined for SMTP fallback test

### Pending Todos

None yet.

### Blockers/Concerns

- [Phase 6]: pg-boss v10 vs v12 — verify Node 22 patch version in Docker base image before starting; if >= 22.12.0, upgrade to ^12
- [Phase 6]: Bulk concurrency value (p-limit 5) — tune during integration testing based on real Apple/Google signing latency
- [Phase 7]: Cert-alert cron must run on single instance for v1.1 — document constraint; add PostgreSQL advisory lock in v1.2 if horizontal scaling is needed

## Session Continuity

Last session: 2026-03-10T07:49:13.840Z
Stopped at: Completed 07-05 — closed CERT-03 and CERT-04: credentialStatusPlugin double-prefix fixed, cert-alert test 4 SMTP fallback passing GREEN
Resume file: None
