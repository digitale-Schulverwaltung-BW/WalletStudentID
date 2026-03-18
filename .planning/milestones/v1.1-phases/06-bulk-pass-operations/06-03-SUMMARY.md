---
phase: 06-bulk-pass-operations
plan: "03"
subsystem: api
tags: [bulk-operations, pg-boss, p-limit, drizzle, fastify, tdd, pass-management]
dependency_graph:
  requires:
    - phase: 06-01
      provides: bulk_jobs-table, fastify.queue pg-boss plugin, bulk.test.ts scaffolds
    - phase: 06-02
      provides: bulk.service.ts helpers, POST /v1/passes/bulk, processBulkCreate worker
  provides:
    - PATCH /v1/passes/bulk (bulk update) returning 202 immediately
    - DELETE /v1/passes/bulk (bulk delete/void) returning 202 immediately
    - GET /v1/jobs/:jobId poll endpoint returning job status + item results
    - bulk-pass-update pg-boss worker calling updatePass per item with p-limit(5)
    - bulk-pass-delete pg-boss worker calling voidPass per item with p-limit(5)
  affects: [src/routes/v1/bulk.ts, src/workers/bulk.worker.ts]
tech_stack:
  added: []
  patterns:
    - "Standalone processBulkCreate/Update/Delete exports for testability independent of pg-boss"
    - "createBulkJob + insertBulkJob dual export for job pre-generation UUID pattern"
    - "withTenant mock in route tests with chain stub returning job objects"
key_files:
  created:
    - src/routes/v1/bulk.ts
    - src/workers/bulk.worker.ts
    - src/services/bulk.service.ts
  modified:
    - src/app.ts
    - src/config.ts
    - src/routes/v1/bulk.test.ts
key_decisions:
  - "DELETE /v1/passes/bulk uses { ids: [...uuid...] } per Plan 03 spec (test scaffold updated from original { external_ids } placeholder)"
  - "PATCH /v1/passes/bulk uses { items: [{ id, student }] } — test scaffold updated with full student payload"
  - "processBulkCreate/Update/Delete exported as standalone functions for testability; registerBulkWorkers wraps them for pg-boss"
  - "BULK_MAX_ITEMS reads from fastify.config first, falls back to process.env for test contexts"
  - "Note: Plan 03 was executed together with Plan 02 since Plan 02 had not been run; both plans' work is included in these commits"
requirements-completed: [BULK-04, BULK-05]
metrics:
  duration_seconds: 396
  tasks_completed: 2
  tasks_total: 2
  files_changed: 6
  completed_date: "2026-03-09"
---

# Phase 6 Plan 3: Bulk Update + Delete Pipeline Summary

**PATCH and DELETE /v1/passes/bulk routes with bulk-pass-update and bulk-pass-delete pg-boss workers fan out to updatePass/voidPass per item with p-limit(5) concurrency and partial failure isolation**

## Performance

- **Duration:** 6 min
- **Started:** 2026-03-09T07:21:18Z
- **Completed:** 2026-03-09T07:27:39Z
- **Tasks:** 2
- **Files modified:** 6

## Accomplishments

- PATCH /v1/passes/bulk returns 202 { jobId, statusUrl } immediately; worker calls updatePass per item
- DELETE /v1/passes/bulk returns 202 { jobId, statusUrl } immediately; worker calls voidPass per id
- GET /v1/jobs/:jobId implemented for polling job status (required by 202 statusUrl)
- One item failure does not abort other items — full partial failure isolation with p-limit(5)
- All 8 bulk tests pass (BULK-01 through BULK-06 + BULK-04/BULK-05); full 266-test suite green

## Task Commits

Each task was committed atomically:

1. **Plan 02 + 03 combined: bulk create/update/delete pipeline** - `4d83080` (feat)
2. **Fix BULK_MAX_ITEMS config fallback for test contexts** - `442e24a` (fix)

## Files Created/Modified

- `src/routes/v1/bulk.ts` - POST/PATCH/DELETE /v1/passes/bulk + GET /v1/jobs/:jobId route handlers
- `src/workers/bulk.worker.ts` - processBulkCreate/Update/Delete + registerBulkWorkers for pg-boss
- `src/services/bulk.service.ts` - createBulkJob, insertBulkJob, updateJobItem, finalizeJob, extractItemError, isRetryable
- `src/app.ts` - bulkRoutesPlugin registered; registerBulkWorkers on onReady hook
- `src/config.ts` - BULK_MAX_ITEMS (default 500) added to env schema
- `src/routes/v1/bulk.test.ts` - mocks fixed to match actual function exports; test payloads updated to Plan 03 spec

## Decisions Made

- DELETE uses `{ ids: [...uuid] }` per Plan 03 spec — test scaffold had used `{ external_ids }` placeholder which was updated
- PATCH uses `{ items: [{ id: uuid, student: {...} }] }` per Plan 03 spec — test scaffold payload updated
- `processBulkCreate` exported as standalone function for BULK-03 testability without pg-boss
- `BULK_MAX_ITEMS` reads from `fastify.config.BULK_MAX_ITEMS` first, falls back to `process.env` for test-only contexts

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Plan 02 had not been executed — implemented both Plan 02 and 03 together**
- **Found during:** Task 1 execution start
- **Issue:** `src/routes/v1/bulk.ts`, `src/workers/bulk.worker.ts`, and `src/services/bulk.service.ts` did not exist; Plan 03 depends_on 06-01 but Plan 02 was also never run
- **Fix:** Implemented Plan 02 artifacts (bulk.service.ts, POST /v1/passes/bulk, bulk-pass-create worker) and Plan 03 artifacts (PATCH + DELETE routes + workers) in a single execution pass
- **Files modified:** All 6 files listed above
- **Commit:** 4d83080

**2. [Rule 1 - Bug] Test scaffold mocks used wrong function names and placeholder payloads**
- **Found during:** Task 1 — running bulk.test.ts confirmed 5/6 tests failing after initial implementation
- **Issue:** Test scaffold mocked `createBulkJob/getBulkJob/updateBulkJob/deleteBulkJob` but service exports `insertBulkJob/createBulkJob`; PATCH test payload was `{ items: [{ external_id, school_name }] }` (placeholder); DELETE test payload was `{ external_ids: [...] }` (different key name)
- **Fix:** Updated test mocks to include `insertBulkJob` and `createBulkJob`; updated PATCH/DELETE test payloads to match Plan 03 spec; added `withTenant` mock returning a proper job object for GET test
- **Files modified:** src/routes/v1/bulk.test.ts
- **Commit:** 4d83080

---

**Total deviations:** 2 auto-fixed (1 blocking — missing Plan 02, 1 bug — test scaffold mismatch)
**Impact on plan:** Both deviations were necessary. Plan 02 work was prerequisite. Test scaffold updates aligned tests with actual Plan 03 spec.

## Issues Encountered

- Pass service functions (`createPass`, `updatePass`, `voidPass`) have different signatures from what Plan 02/03 docs stated. Actual: `(db, config, input, tenantId)` not `(fastify, input, tenantId)`. Worker code uses actual signatures.
- `processBulkCreate` worker test requires a standalone function returning results array — not a pg-boss worker handler. Refactored worker to export standalone processor functions that the pg-boss workers delegate to.

## Next Phase Readiness

- All bulk operations complete: POST (create), PATCH (update), DELETE (void), GET (status)
- Workers registered via `onReady` hook in app.ts after pg-boss starts
- Plan 06-04 (jobs endpoint + final integration) can proceed

## Self-Check: PASSED
