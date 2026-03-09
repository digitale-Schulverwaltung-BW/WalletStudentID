---
gsd_state_version: 1.0
milestone: v1.1
milestone_name: Bulk Operations + Cert Alerting
status: planning
stopped_at: Phase 6 context gathered
last_updated: "2026-03-09T06:47:13.350Z"
last_activity: 2026-03-07 — v1.1 roadmap created; 10/10 requirements mapped across Phase 6 and Phase 7
progress:
  total_phases: 2
  completed_phases: 0
  total_plans: 0
  completed_plans: 0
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

## Accumulated Context

### Decisions

Decisions are logged in PROJECT.md Key Decisions table.
Previous milestone decisions preserved in .planning/milestones/v1.0-ROADMAP.md.

**v1.1 decisions:**
- pg-boss@^10 chosen over BullMQ/Redis — no new infra, reuses existing PostgreSQL DATABASE_URL
- nodemailer@^8 chosen for SMTP — vendor-agnostic, no lock-in
- Bulk concurrency: p-limit(5) — prevents connection pool exhaustion under large batches
- Alert deduplication storage: tenant_credentials.metadata JSONB (no migration needed); revisit if audit trail required

### Pending Todos

None yet.

### Blockers/Concerns

- [Phase 6]: pg-boss v10 vs v12 — verify Node 22 patch version in Docker base image before starting; if >= 22.12.0, upgrade to ^12
- [Phase 6]: Bulk concurrency value (p-limit 5) — tune during integration testing based on real Apple/Google signing latency
- [Phase 7]: Cert-alert cron must run on single instance for v1.1 — document constraint; add PostgreSQL advisory lock in v1.2 if horizontal scaling is needed

## Session Continuity

Last session: 2026-03-09T06:47:13.341Z
Stopped at: Phase 6 context gathered
Resume file: .planning/phases/06-bulk-pass-operations/06-CONTEXT.md
