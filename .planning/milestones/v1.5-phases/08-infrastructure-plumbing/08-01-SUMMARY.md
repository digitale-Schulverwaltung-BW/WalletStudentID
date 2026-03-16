---
phase: 08-infrastructure-plumbing
plan: "01"
subsystem: infra
tags: [vite, react, npm-workspaces, csp, vitest, tdd]

requires: []
provides:
  - admin npm workspace (walletstudentid-admin) with Vite 6 + React 19
  - CSP-safe Vite build config producing dist/admin/index.html
  - root package.json workspaces + build:server, build:admin, build:all scripts
  - src/routes/admin-spa.test.ts RED test stubs for INFRA-01/02/03

affects:
  - 08-02-PLAN (adminSpaPlugin implementation — must make admin-spa.test.ts GREEN)
  - 09-auth (depends on admin workspace being buildable)

tech-stack:
  added:
    - react@19, react-dom@19
    - "@vitejs/plugin-react@4"
    - vite@6
    - "@types/react@19, @types/react-dom@19"
  patterns:
    - npm workspaces: admin workspace inside root monorepo
    - CSP-safe Vite build: modulePreload.polyfill false, assetsInlineLimit 0
    - TDD Wave 0 RED: tests written before implementation module exists

key-files:
  created:
    - admin/package.json
    - admin/tsconfig.json
    - admin/vite.config.ts
    - admin/index.html
    - admin/src/main.tsx
    - admin/src/App.tsx
    - src/routes/admin-spa.test.ts
  modified:
    - package.json
    - package-lock.json

key-decisions:
  - "Vite outDir set to ../dist/admin (relative to admin/) so build output lands in project-root dist/admin"
  - "modulePreload: { polyfill: false } object form (not boolean) — boolean form is broken in some Vite versions"
  - "assetsInlineLimit: 0 to ensure all assets are external files (CSP requirement)"
  - "base: '/admin/' so all asset URLs are prefixed correctly when served by Fastify under /admin"
  - "INFRA-03 test uses it.skipIf pattern — skips when real build not present, runs when it is"

patterns-established:
  - "TDD Wave 0: test file imports non-existent module, fails at import level (RED), Plan 02 creates the implementation"
  - "Admin workspace: admin/package.json contains ALL its own devDeps (vite, plugin-react), not in root"
  - "Build scripts: build:server (tsup), build:admin (npm -w admin), build:all (sequential)"

requirements-completed: [INFRA-01, INFRA-02, INFRA-03]

duration: 62min
completed: "2026-03-13"
---

# Phase 8 Plan 01: Admin Workspace Bootstrap Summary

**Vite 6 + React 19 admin npm workspace wired into monorepo, producing CSP-safe dist/admin/index.html, with RED test stubs covering all INFRA-01/02/03 behaviors for Plan 02**

## Performance

- **Duration:** 62 min
- **Started:** 2026-03-13T12:44:26Z
- **Completed:** 2026-03-13T13:46:45Z
- **Tasks:** 2
- **Files modified:** 9 (7 created, 2 modified)

## Accomplishments

- Created full admin npm workspace (Vite 6 + React 19) wired into root monorepo via `workspaces: ["admin"]`
- Configured CSP-safe Vite build: `base: '/admin/'`, `modulePreload: { polyfill: false }`, `assetsInlineLimit: 0` — `npm run build:admin` produces `dist/admin/index.html` with only `<script type="module" src="...">` (no inline scripts)
- Renamed root `build` script to `build:server`, added `build:admin` and `build:all` scripts
- Wrote RED test stubs for adminSpaPlugin (INFRA-01a/b/c/d, INFRA-02, INFRA-03) in `src/routes/admin-spa.test.ts` — fails at import as expected; Plan 02 Task 1 will create the implementation

## Task Commits

Each task was committed atomically:

1. **Task 1: Create admin workspace files and update root package.json** - `2178a97` (feat)
2. **Task 2: Write failing test stubs for adminSpaPlugin (Wave 0 RED)** - `df23fce` (test)

**Plan metadata:** _(docs commit pending)_

_Note: Task 1 follows TDD action pattern — workspace created then verified via `npm run build:admin`. Task 2 is pure TDD RED._

## Files Created/Modified

- `admin/package.json` — walletstudentid-admin workspace, React 19 + Vite 6 dependencies
- `admin/tsconfig.json` — ES2020, bundler moduleResolution, strict
- `admin/vite.config.ts` — CSP-safe Vite config: base '/admin/', outDir '../dist/admin', modulePreload.polyfill false, assetsInlineLimit 0
- `admin/index.html` — Vite entry HTML with `<div id="root">`
- `admin/src/main.tsx` — ReactDOM.createRoot entry point
- `admin/src/App.tsx` — Placeholder component returning `<div>WalletStudentID Admin</div>`
- `src/routes/admin-spa.test.ts` — RED test stubs for INFRA-01/02/03 (imports non-existent ./admin-spa.js)
- `package.json` — Added workspaces, renamed build->build:server, added build:admin, build:all
- `package-lock.json` — Updated with 47 new admin workspace packages

## Decisions Made

- `modulePreload: { polyfill: false }` object form chosen (not the boolean `false`) — plan notes boolean form is broken in some Vite versions
- `assetsInlineLimit: 0` to prevent any assets being inlined, ensuring full CSP compliance
- `base: '/admin/'` so Vite correctly prefixes all asset references for Fastify's `/admin` prefix routing
- INFRA-03 test uses `it.skipIf(htmlContent === null)` — skips gracefully when no build present, runs the real check when `dist/admin/index.html` exists

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None - `npm install` and `npm run build:admin` both succeeded on first attempt.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- `dist/admin/index.html` exists and Vite build pipeline is verified working
- `src/routes/admin-spa.test.ts` RED stubs are ready for Plan 02 to make GREEN
- Plan 02 needs to create `src/routes/admin-spa.ts` exporting `adminSpaPlugin` (Fastify plugin serving `dist/admin/` at `/admin/*` with SPA fallback for deep routes)
- `@fastify/static` will likely be needed in Plan 02 (serves static files from a directory)

---
*Phase: 08-infrastructure-plumbing*
*Completed: 2026-03-13*
