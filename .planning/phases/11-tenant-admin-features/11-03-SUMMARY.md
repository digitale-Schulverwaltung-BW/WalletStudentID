---
phase: 11-tenant-admin-features
plan: "03"
subsystem: ui
tags: [react, tanstack-router, tanstack-query, tailwind, typescript]

# Dependency graph
requires:
  - phase: 11-02
    provides: "GET /admin/api/passes endpoint returning PassListResponse with pagination, sort, filter"
provides:
  - "Full pass list page at /passes with URL-synced search, filter, sort, and pagination"
  - "validateSearch typing all 5 URL params (page, sort, dir, status, q)"
affects: [11-04, 11-05, admin-ui]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "validateSearch-based URL state management for list pages (page/sort/dir/status/q all synced)"
    - "Navigate callback typed with explicit interface to satisfy strict-mode tsc before routeTree.gen.ts is generated"
    - "Vite build run before tsc -b when adding new file-based routes (chicken-and-egg pattern)"

key-files:
  created: []
  modified:
    - admin/src/routes/_tenant/passes.tsx

key-decisions:
  - "Typed prev callback parameter as PassesSearch interface to satisfy noImplicitAny before routeTree.gen.ts regeneration"
  - "Search committed on Enter keydown and onBlur rather than onChange to avoid per-keystroke navigation calls"
  - "valid_until read from studentData.valid_until (string | undefined) with formatDate fallback to em dash"

patterns-established:
  - "List page pattern: validateSearch + useSearch + useNavigate + useQuery all wired together in single component"
  - "Sort toggle: same column flips dir; different column resets to desc and page 1"

requirements-completed: [PASS-01, PASS-02, PASS-03, PASS-04]

# Metrics
duration: 3min
completed: 2026-03-16
---

# Phase 11 Plan 03: Passes List Page Summary

**URL-synced passes list page with status tabs, debounced search, sortable columns, clickable rows, and pagination using TanStack Router validateSearch**

## Performance

- **Duration:** 3 min
- **Started:** 2026-03-16T06:56:45Z
- **Completed:** 2026-03-16T06:59:08Z
- **Tasks:** 1
- **Files modified:** 1

## Accomplishments
- Replaced placeholder passes.tsx with full PassesPage component (300 lines)
- validateSearch exposes all 5 URL dimensions (page, sort, dir, status, q) with typed defaults
- Status tabs filter by active/voided/expired and reset page; search input updates on Enter/blur
- Sortable table headers (name, status, created_at, valid_until) with ChevronUp/Down from lucide-react
- Clickable rows navigate to /passes/$passId; pagination Previous/Next with page counter
- Admin build (tsc -b + vite build) and full 336-test backend suite all green

## Task Commits

Each task was committed atomically:

1. **Task 1: Build the full pass list page with search, tabs, sort, pagination, and URL sync** - `3a2eb94` (feat)

**Plan metadata:** (docs commit follows)

## Files Created/Modified
- `admin/src/routes/_tenant/passes.tsx` - Full pass list page replacing placeholder

## Decisions Made
- Typed `prev` callback parameter as explicit `PassesSearch` interface to satisfy `noImplicitAny` in tsc — when `npm run build` runs `tsc -b` before `vite build`, `routeTree.gen.ts` does not yet contain the new route's types, so TanStack Router cannot infer the search callback parameter type. Explicit typing fixes this without changing behavior.
- Search committed on Enter keydown and onBlur (not onChange) to avoid per-keystroke URL navigation spam.
- `valid_until` read from `studentData.valid_until` (arbitrary JSON blob) — typed as `string | undefined` with em-dash fallback.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Added explicit PassesSearch type annotation on navigate prev callbacks**
- **Found during:** Task 1 (full page implementation)
- **Issue:** `npm run build` runs `tsc -b` before `vite build`, so at compile time routeTree.gen.ts does not yet contain the new `/_tenant/passes` route. TanStack Router cannot infer the `search` callback parameter type, causing `TS7006: Parameter 'prev' implicitly has an 'any' type` on all 6 navigate calls.
- **Fix:** Defined `interface PassesSearch` matching the `validateSearch` return shape; annotated all `prev` parameters as `PassesSearch`. Then ran `npx vite build` to regenerate routeTree.gen.ts before running `npm run build` again — full build passed.
- **Files modified:** admin/src/routes/_tenant/passes.tsx
- **Verification:** `npm run build` exits 0; `npx tsc -b --noEmit` exits 0
- **Committed in:** 3a2eb94 (Task 1 commit)

---

**Total deviations:** 1 auto-fixed (Rule 1 - type inference bug with chicken-and-egg route generation)
**Impact on plan:** Required fix — without it the admin build failed. No scope creep.

## Issues Encountered
- `npm run build` in admin runs `tsc -b` before `vite build`, so TanStack Router's `routeTree.gen.ts` is stale when TS checks run on first build. Resolved by running `npx vite build` once to regenerate routeTree before the full `npm run build`. This is the established Phase 10 chicken-and-egg pattern.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Passes list page complete and navigates to /passes/$passId — pass detail page (11-04) can proceed
- validateSearch pattern established; future list pages can follow the same 5-param schema

---
*Phase: 11-tenant-admin-features*
*Completed: 2026-03-16*
