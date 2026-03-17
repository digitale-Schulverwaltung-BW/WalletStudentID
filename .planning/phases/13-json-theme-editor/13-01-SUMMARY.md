---
phase: 13-json-theme-editor
plan: 01
subsystem: api
tags: [fastify, themes, admin-api, tdd]

# Dependency graph
requires:
  - phase: 12-preview-widget-foundation
    provides: ThemeConfig type and renderers used by theme.service.ts
provides:
  - adminApiThemesRoutes Fastify plugin with 6 CRUD operations at /admin/api/themes
  - Full test coverage (17 tests) for all operations and 403 guard
affects: [13-json-theme-editor plan 03, any plan wiring PATCH /admin/api/themes calls]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - Fastify plugin pattern with addHook onRequest 403 guard (mirrors adminApiPassesRoutes)
    - Service delegation pattern — route handlers are thin, all logic in theme.service.ts
    - NotFoundError propagated to errorHandlerPlugin (no try/catch in route handlers)

key-files:
  created:
    - src/routes/admin-api/themes.ts
    - src/routes/admin-api/themes.test.ts
  modified:
    - src/app.ts

key-decisions:
  - "No try/catch in route handlers — NotFoundError and ConflictError propagate to errorHandlerPlugin (mirrors passes.ts pattern)"
  - "Route body typed inline with ThemeConfig import rather than casting via Parameters<typeof serviceFunction>"

patterns-established:
  - "Thin route handlers: extract tenantId, pass to service, return result — 5-7 lines per handler"

requirements-completed: [JSEDIT-02]

# Metrics
duration: 2min
completed: 2026-03-17
---

# Phase 13 Plan 01: Admin API Themes Routes Summary

**Fastify plugin exposing 6 tenant-scoped theme CRUD operations at /admin/api/themes, gated to tenant_admin role, delegating to theme.service.ts**

## Performance

- **Duration:** 2 min
- **Started:** 2026-03-17T10:55:37Z
- **Completed:** 2026-03-17T10:57:21Z
- **Tasks:** 2
- **Files modified:** 3

## Accomplishments

- Created `adminApiThemesRoutes` plugin with all 6 operations: list, get, create, update, archive, set-default
- 17-test suite covering all operations plus 403 guard for platform_admin role
- Registered in app.ts with `/admin/api` prefix after `adminApiPassesRoutes`

## Task Commits

Each task was committed atomically:

1. **Task 1: Write test scaffold for adminApiThemesRoutes** - `bde60fe` (test)
2. **Task 2: Implement adminApiThemesRoutes and register in app.ts** - `6dd8e3d` (feat)

**Plan metadata:** TBD (docs: complete plan)

_Note: TDD tasks — test scaffold committed first (RED), then implementation (GREEN)_

## Files Created/Modified

- `src/routes/admin-api/themes.ts` - Fastify plugin with 6 CRUD operations and 403 guard
- `src/routes/admin-api/themes.test.ts` - 17 Vitest tests (403 guard + all 6 operations, including 404 branches)
- `src/app.ts` - Added import and registration of adminApiThemesRoutes

## Decisions Made

- No try/catch in route handlers — NotFoundError propagates to errorHandlerPlugin automatically (same pattern as passes.ts)
- Body typed with `ThemeConfig` import directly rather than using `Parameters<typeof service>[N]` cast

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Backend admin theme API complete and tested; Plan 02 (themes list UI) and Plan 03 (JSON editor) can both call these routes
- All 68 admin-api tests pass with no regressions

---
*Phase: 13-json-theme-editor*
*Completed: 2026-03-17*

## Self-Check: PASSED

- FOUND: src/routes/admin-api/themes.ts
- FOUND: src/routes/admin-api/themes.test.ts
- FOUND: .planning/phases/13-json-theme-editor/13-01-SUMMARY.md
- FOUND commit: bde60fe (test scaffold)
- FOUND commit: 6dd8e3d (implementation)
