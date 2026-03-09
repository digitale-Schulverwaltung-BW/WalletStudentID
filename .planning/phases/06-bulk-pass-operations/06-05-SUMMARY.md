---
phase: 06-bulk-pass-operations
plan: 05
subsystem: testing
tags: [pg-boss, bulk-ops, vitest, tenant-isolation]

# Dependency graph
requires:
  - phase: 06-bulk-pass-operations
    provides: bulk-pass-delete route sending { ids } payload to pg-boss; withTenant RLS in GET /v1/jobs/:jobId
provides:
  - bulk-pass-delete worker correctly reads ids from job.data (BULK-05 runtime unblocked)
  - BULK-06 tenant isolation enforced by CI via unconditional 404 assertion
affects: [phase-07-cert-expiration-alerting]

# Tech tracking
tech-stack:
  added: []
  patterns: [mockImplementationOnce per-test override for module-level vi.fn mocks]

key-files:
  created: []
  modified:
    - src/workers/bulk.worker.ts
    - src/routes/v1/bulk.test.ts

key-decisions:
  - "Use vi.mocked(withTenant).mockImplementationOnce to simulate RLS returning [] for cross-tenant job lookups — keeps module-level mock intact while making single test strict"

patterns-established:
  - "Per-test mock override: import the vi.fn() target and call mockImplementationOnce inside the test body; do not alter the module-level mock"

requirements-completed: [BULK-05, BULK-06]

# Metrics
duration: 2min
completed: 2026-03-09
---

# Phase 6 Plan 05: Gap Closure — DELETE Worker and BULK-06 Isolation Test Summary

**Fixed runtime field name mismatch (externalIds -> ids) in bulk-pass-delete worker and enforced BULK-06 tenant isolation as an unconditional 404 assertion using a per-test withTenant mock override**

## Performance

- **Duration:** 2 min
- **Started:** 2026-03-09T11:39:06Z
- **Completed:** 2026-03-09T11:40:16Z
- **Tasks:** 2
- **Files modified:** 2

## Accomplishments
- Corrected bulk-pass-delete worker to destructure `ids` matching the route payload `{ ids: body.ids }`, unblocking BULK-05 voidPass fan-out at runtime
- Replaced lenient `expect([404, 200]).toContain(statusCode)` with strict `expect(statusCode).toBe(404)` using a one-shot `mockImplementationOnce` that returns `[]` to simulate RLS filtering
- All 266 existing tests remain GREEN; TypeScript build clean

## Task Commits

Each task was committed atomically:

1. **Task 1: Fix DELETE worker field name mismatch (externalIds -> ids)** - `e34cd43` (fix)
2. **Task 2: Strengthen BULK-06 isolation test to assert 404 unconditionally** - `7efd81a` (test)

**Plan metadata:** (docs commit follows)

## Files Created/Modified
- `src/workers/bulk.worker.ts` - Renamed externalIds -> ids in bulk-pass-delete worker (destructure, type cast, map variable, voidPass arg, passId value)
- `src/routes/v1/bulk.test.ts` - Added withTenant import; replaced lenient assertion with strict toBe(404) plus mockImplementationOnce override

## Decisions Made
- Used `vi.mocked(withTenant).mockImplementationOnce` instead of modifying the module-level mock — keeps default mock intact for all other tests, isolates behavior to the single BULK-06 case

## Deviations from Plan
None - plan executed exactly as written.

## Issues Encountered
None

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Phase 6 (Bulk Pass Operations) fully complete: all 5 plans executed, BULK-01 through BULK-06 requirements met
- Phase 7 (Cert Expiration Alerting) can begin

---
*Phase: 06-bulk-pass-operations*
*Completed: 2026-03-09*
