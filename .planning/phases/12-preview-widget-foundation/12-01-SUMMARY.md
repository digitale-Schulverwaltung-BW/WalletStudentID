---
phase: 12-preview-widget-foundation
plan: 01
subsystem: ui
tags: [vitest, typescript, react, renderer, preview]

# Dependency graph
requires: []
provides:
  - "admin/src/lib/preview/types.ts — ThemeConfig, ApplePassPreview, GooglePassPreview, StudentFieldName and all shared types"
  - "admin/src/lib/preview/apple.renderer.ts — renderApplePreview with optional studentData override"
  - "admin/src/lib/preview/google.renderer.ts — renderGooglePreview with optional studentData override"
  - "admin/vitest.config.ts — Vitest test infrastructure for admin frontend"
affects: [12-02, 12-03, 13, 14, 15]

# Tech tracking
tech-stack:
  added: [vitest@4.0.18]
  patterns:
    - "Renderer port pattern: copy backend pure functions to admin/src/lib/preview/ with .js import extension stripped"
    - "studentData override pattern: spread PLACEHOLDER then studentData to merge with fallback"
    - "TDD pattern for pure function unit tests: RED (import fails) → GREEN (all 60 pass) → verify tsc"

key-files:
  created:
    - admin/src/lib/preview/types.ts
    - admin/src/lib/preview/apple.renderer.ts
    - admin/src/lib/preview/google.renderer.ts
    - admin/src/lib/preview/apple.renderer.test.ts
    - admin/src/lib/preview/google.renderer.test.ts
    - admin/vitest.config.ts
  modified:
    - admin/package.json

key-decisions:
  - "Drop .js import extensions in admin/src/lib/preview/ — Vite bundler moduleResolution does not require them and they cause ERR_MODULE_NOT_FOUND"
  - "vitest environment: node — renderers are pure functions with no DOM dependency"
  - "studentData merge via spread: { ...PLACEHOLDER, ...studentData } — fields absent from studentData fall back to PLACEHOLDER values automatically"

patterns-established:
  - "Admin preview files live at admin/src/lib/preview/ — a separate copy from src/lib/renderers/, never imported cross-boundary"
  - "Renderer signatures: renderXPreview(config: ThemeConfig, studentData?: Partial<Record<StudentFieldName, string>>) — optional second param, backward compatible"

requirements-completed: [PREV-01, PREV-02]

# Metrics
duration: 4min
completed: 2026-03-17
---

# Phase 12 Plan 01: Preview Widget Foundation - Renderer Port Summary

**Apple and Google renderer functions ported to admin/src/lib/preview/ with Vitest infrastructure and optional studentData override for live pass preview**

## Performance

- **Duration:** 4 min
- **Started:** 2026-03-17T09:18:49Z
- **Completed:** 2026-03-17T09:22:53Z
- **Tasks:** 2
- **Files modified:** 7

## Accomplishments

- Vitest 4.0.18 installed and configured in admin workspace with node environment and @ path alias
- types.ts, apple.renderer.ts, google.renderer.ts ported verbatim from backend with .js extensions dropped and studentData override added
- 60 tests pass covering all existing renderer behaviors plus 7 new studentData override tests
- TypeScript type check passes with no errors (`tsc -b --noEmit`)

## Task Commits

Each task was committed atomically:

1. **Task 1: Install Vitest and create admin test config** - `2abf787` (chore)
2. **Task 2 RED: Add failing tests** - `edb78c7` (test)
3. **Task 2 GREEN: Port renderer implementation files** - `1fae768` (feat)

**Plan metadata:** (docs commit — see below)

_Note: TDD task 2 has two commits: test (RED) then feat (GREEN)._

## Files Created/Modified

- `admin/vitest.config.ts` — Vitest config with node environment and @ alias
- `admin/package.json` — Added vitest ^4.0.18 to devDependencies
- `admin/src/lib/preview/types.ts` — Verbatim copy of backend types (no imports, no changes needed)
- `admin/src/lib/preview/apple.renderer.ts` — Ported with .js extension stripped, studentData optional second param
- `admin/src/lib/preview/google.renderer.ts` — Ported with .js extension stripped, studentData optional second param
- `admin/src/lib/preview/apple.renderer.test.ts` — 31 tests: all backend tests + 3 studentData override tests
- `admin/src/lib/preview/google.renderer.test.ts` — 29 tests: all backend tests + 4 studentData override tests

## Decisions Made

- Drop .js import extensions in admin/src/lib/preview/ — Vite bundler moduleResolution does not require them and they cause ERR_MODULE_NOT_FOUND in Vitest's node environment
- vitest `environment: 'node'` chosen over jsdom — renderers are pure data-transformation functions with zero DOM dependency
- studentData override implemented via `{ ...PLACEHOLDER, ...studentData }` spread — fields absent from studentData automatically inherit PLACEHOLDER values, no conditional branching needed

## Deviations from Plan

None — plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Plan 02 (pass preview UI components) can now import `renderApplePreview` and `renderGooglePreview` from `@/lib/preview/apple.renderer` and `@/lib/preview/google.renderer`
- Both renderers accept optional `studentData` second parameter for displaying real student data in the live preview
- Vitest test infrastructure is established for all future admin unit tests in this milestone

---
*Phase: 12-preview-widget-foundation*
*Completed: 2026-03-17*

## Self-Check: PASSED

- All 7 files created: FOUND
- All 3 task commits verified: FOUND (2abf787, edb78c7, 1fae768)
- Final metadata commit: 71fa961
