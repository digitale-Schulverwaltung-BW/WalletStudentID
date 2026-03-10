---
phase: 07-certificate-expiration-alerting
plan: "05"
subsystem: api
tags: [fastify, vitest, typescript, cert-alerting, plugin-registration]

# Dependency graph
requires:
  - phase: 07-certificate-expiration-alerting
    provides: credentialStatusPlugin and cert-alert.service with test scaffold
provides:
  - credentialStatusPlugin registered at correct URL /v1/credentials/status (no double-prefix)
  - cert-alert service test 4 (SMTP fallback) passes GREEN with smtpHost: undefined correctly preserved
affects: [07-certificate-expiration-alerting]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Plugin registration without prefix option when plugin bakes in full path internally"
    - "Use 'key' in overrides check instead of destructuring defaults to preserve explicit undefined overrides"

key-files:
  created: []
  modified:
    - src/app.ts
    - src/services/cert-alert.service.test.ts

key-decisions:
  - "credentialStatusPlugin registered without prefix option — plugin already contains full /v1/credentials/status path, matching bulkRoutesPlugin and passRoutesPlugin pattern"
  - "makeFastify test helper uses explicit property access ('smtpHost' in overrides) to distinguish missing key from undefined value — standard JS pattern for test helpers with optional undefined overrides"

patterns-established:
  - "Plugin registration pattern: omit prefix when plugin defines full route path internally"
  - "Test helper override pattern: use 'key' in overrides for values that may intentionally be undefined"

requirements-completed: [CERT-03, CERT-04]

# Metrics
duration: 2min
completed: 2026-03-10
---

# Phase 7 Plan 05: Gap Closure — Double-Prefix and SMTP Fallback Test Fix Summary

**Two single-line fixes closing CERT-03 and CERT-04: credentialStatusPlugin now reachable at /v1/credentials/status and all 4 cert-alert service tests pass GREEN including SMTP fallback**

## Performance

- **Duration:** 2 min
- **Started:** 2026-03-10T08:47:00Z
- **Completed:** 2026-03-10T08:49:22Z
- **Tasks:** 3
- **Files modified:** 2

## Accomplishments
- Removed `{ prefix: '/v1' }` from `credentialStatusPlugin` registration in `app.ts` — runtime URL is now correctly `/v1/credentials/status` instead of `/v1/v1/credentials/status`
- Fixed `makeFastify` helper destructuring bug in `cert-alert.service.test.ts` — `smtpHost: undefined` override is now preserved so test 4 (SMTP fallback) reaches the `log.warn` branch
- Full test suite passes GREEN (273 tests across 28 files), TypeScript build clean

## Task Commits

Each task was committed atomically:

1. **Task 1: Fix double-prefix registration in app.ts** - `924781e` (fix)
2. **Task 2: Fix makeFastify destructuring bug so test 4 passes GREEN** - `7df9823` (fix)
3. **Task 3: Verify full test suite and TypeScript build** - (verification only, no file changes)

## Files Created/Modified
- `src/app.ts` — Removed `{ prefix: '/v1' }` second argument from `credentialStatusPlugin` registration
- `src/services/cert-alert.service.test.ts` — Replaced destructuring block with explicit property access in `makeFastify` helper

## Decisions Made
- Plugin registration without prefix option: credentialStatusPlugin already bakes in full path `/v1/credentials/status` internally, matching the existing pattern of `bulkRoutesPlugin` and `passRoutesPlugin`
- `'smtpHost' in overrides` check: standard JS idiom to distinguish an explicitly passed `undefined` value from an absent key — necessary for test helpers that need to simulate missing optional config

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Phase 07 is complete: CERT-03 and CERT-04 requirements both closed
- All 4 cert-alert service tests pass GREEN
- TypeScript build clean, 273 tests passing across 28 files
- No blockers for v1.1 milestone completion

---
*Phase: 07-certificate-expiration-alerting*
*Completed: 2026-03-10*
