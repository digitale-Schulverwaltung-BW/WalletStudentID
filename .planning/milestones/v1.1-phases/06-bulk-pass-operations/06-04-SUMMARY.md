---
phase: 06-bulk-pass-operations
plan: "04"
subsystem: api
tags: [fastify, drizzle, postgres, cron, rls, node-cron]

# Dependency graph
requires:
  - phase: 06-bulk-pass-operations/06-01
    provides: bulk_jobs schema with tenantId, status, items JSONB columns
  - phase: 06-bulk-pass-operations/06-02
    provides: GET /v1/jobs/:jobId route already wired in bulk.ts; withTenant RLS pattern
  - phase: 06-bulk-pass-operations/06-03
    provides: bulk update/delete routes completing full CRUD surface
provides:
  - GET /v1/jobs/:jobId returning 200 with { id, status, summary counts, items[] }
  - Tenant isolation via RLS: cross-tenant jobId returns 404 automatically
  - src/plugins/bulk-cleanup.ts daily cron deleting bulk_jobs older than 24 hours
affects:
  - Phase 7 Cert Alerting (cron plugin pattern)

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Cron plugin following log-cleanup.ts pattern: fp() + onClose hook + node-cron.schedule()"
    - "RLS tenant isolation: withTenant sets app.tenant_id, missing rows treated as 404"

key-files:
  created:
    - src/plugins/bulk-cleanup.ts
  modified:
    - src/app.ts

key-decisions:
  - "GET /v1/jobs/:jobId uses flat response shape (id, status, total/succeeded/failed/pending, items) rather than nested summary object — matches test scaffold expectations from Plan 01"
  - "bulk-cleanup cron runs at 04:00 daily (distinct from log-cleanup at 03:00) with 24-hour retention window"

patterns-established:
  - "Cleanup cron plugin: fp() wrapper with dependencies: ['database'], onClose task.stop(), try/catch with fastify.log.error"

requirements-completed: [BULK-02, BULK-06]

# Metrics
duration: 8min
completed: 2026-03-09
---

# Phase 6 Plan 04: Job Status Polling + Bulk Cleanup Summary

**GET /v1/jobs/:jobId with RLS-enforced tenant isolation and daily bulk_jobs cleanup cron at 04:00**

## Performance

- **Duration:** 8 min
- **Started:** 2026-03-09T08:30:00Z
- **Completed:** 2026-03-09T08:38:00Z
- **Tasks:** 2
- **Files modified:** 2

## Accomplishments
- Verified GET /v1/jobs/:jobId route (implemented in Plan 02) serves 200 with flat job shape; all 6 bulk tests pass GREEN
- Created src/plugins/bulk-cleanup.ts: daily 04:00 cron using node-cron + Drizzle lt() to delete bulk_jobs older than 24 hours
- Registered bulkCleanupPlugin in app.ts alongside logCleanupPlugin; onClose hook stops cron on shutdown
- Full 266-test suite passes; TypeScript build clean

## Task Commits

Each task was committed atomically:

1. **Task 1: GET /v1/jobs/:jobId route** - Already implemented and committed in Plan 02 (feat(06-02): implement bulk create pipeline); tests verified GREEN in this plan
2. **Task 2: bulk-cleanup.ts cron plugin** - `61a4880` (feat)

**Plan metadata:** (docs commit — see below)

## Files Created/Modified
- `src/plugins/bulk-cleanup.ts` - Daily 04:00 cron deleting bulk_jobs rows with createdAt < now - 24h
- `src/app.ts` - Registered bulkCleanupPlugin after logCleanupPlugin

## Decisions Made
- GET route already implemented in Plan 02 with correct behavior; tests pass without changes. No rework needed.
- Cleanup cron scheduled at 04:00 (not 03:00 like log-cleanup) to stagger DB load.

## Deviations from Plan

None - plan executed exactly as written. Task 1 TDD cycle was effectively pre-completed by prior plans; tests confirmed GREEN.

## Issues Encountered
None.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Phase 6 complete: all 6 BULK requirements (BULK-01 through BULK-06) implemented across Plans 01-04
- Phase 7 (Cert Expiration Alerting) can begin; cleanup cron pattern established in bulk-cleanup.ts is the template to follow

---
*Phase: 06-bulk-pass-operations*
*Completed: 2026-03-09*
