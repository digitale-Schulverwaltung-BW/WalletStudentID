---
phase: 08-infrastructure-plumbing
plan: 02
subsystem: infra
tags: [fastify, static-files, docker, gitlab-ci, admin-spa, react, vite]

# Dependency graph
requires:
  - phase: 08-01
    provides: admin workspace (admin/ with React + Vite, admin-spa.test.ts stubs, build:all script)
provides:
  - adminSpaPlugin: @fastify/static serving dist/admin/ at /admin with SPA fallback
  - app.ts: adminSpaPlugin registered last after all API routes
  - Dockerfile: 3-stage node:24-alpine build producing production image with dist/admin/
  - .gitlab-ci.yml: node:24-alpine base, build:all, docker stage publishing to GitLab registry
affects:
  - Phase 9 (admin auth UI — served by adminSpaPlugin)
  - Phase 10 (tenant dashboard — served by adminSpaPlugin)
  - Phase 11 (pass list UI — served by adminSpaPlugin)

# Tech tracking
tech-stack:
  added:
    - "@fastify/static v9.0.0 — static file serving for Fastify 5"
  patterns:
    - "adminSpaPlugin registered last in app.ts — prevents SPA wildcard from swallowing API routes"
    - "existsSync guard on dist/admin/index.html — plugin is no-op in dev mode"
    - "@fastify/static with wildcard: false + explicit GET /admin and GET /admin/* routes"
    - "ESM path resolution: __pluginDir.includes('src/routes') check for test vs production context"
    - "3-stage Dockerfile: deps (npm ci cache) → build (build:all) → prod (--omit=dev + dist/)"

key-files:
  created:
    - src/routes/admin-spa.ts
    - Dockerfile
    - .dockerignore
    - .planning/phases/08-infrastructure-plumbing/deferred-items.md
  modified:
    - src/app.ts
    - .gitlab-ci.yml
    - package.json
    - package-lock.json

key-decisions:
  - "wildcard: false on @fastify/static prevents SPA from swallowing unregistered API routes — INFRA-02 isolation preserved"
  - "Path resolution uses src/routes detection for Vitest context vs production context since tsup bundles to single dist/server.js"
  - "Dockerfile copies src/assets/ to ./assets/ to satisfy wwdr-g4.pem readFileSync path compiled with ../assets/ offset"
  - "docker stage in CI runs only on main and tags — avoids registry bloat from feature branches"

patterns-established:
  - "SPA plugin registration order: always last in app.ts — after all /v1/*, Apple/Google callback, and cron plugins"
  - "Admin SPA no-op guard: existsSync on index.html enables dev-mode startup without requiring build step"
  - "Namespace isolation via explicit routes: GET /admin and GET /admin/* only — no wildcard that could catch /v1/*"

requirements-completed: [INFRA-01, INFRA-02, INFRA-03, INFRA-04]

# Metrics
duration: 15min
completed: 2026-03-13
---

# Phase 08 Plan 02: Infrastructure Plumbing — Admin SPA Serving + Docker CI Summary

**adminSpaPlugin with @fastify/static (wildcard:false + explicit routes) serving dist/admin/ at /admin, wired last in app.ts, 3-stage node:24-alpine Dockerfile, and GitLab CI docker stage**

## Performance

- **Duration:** ~15 min
- **Started:** 2026-03-13T14:49:46Z
- **Completed:** 2026-03-13T14:54:00Z
- **Tasks:** 2
- **Files modified:** 8

## Accomplishments

- adminSpaPlugin created and all 7 admin-spa tests GREEN (INFRA-01, INFRA-02, INFRA-03)
- Plugin registered last in app.ts — namespace isolation confirmed (GET /v1/nonexistent returns JSON 404)
- 3-stage Dockerfile with node:24-alpine covers deps cache, full build:all, and slim prod image (INFRA-04)
- GitLab CI updated: node:24-alpine base, build:all in build stage, docker stage publishing two tags

## Task Commits

Each task was committed atomically:

1. **Task 1: Implement adminSpaPlugin and wire into app.ts** - `417b846` (feat)
2. **Task 2: Dockerfile, .dockerignore, and GitLab CI update** - `eb0d3ea` (feat)

**Plan metadata:** (pending — final commit)

## Files Created/Modified

- `src/routes/admin-spa.ts` — fp-wrapped Fastify plugin: existsSync guard, @fastify/static, explicit GET /admin + GET /admin/* routes
- `src/app.ts` — added adminSpaPlugin import and registration after credentialStatusPlugin
- `Dockerfile` — 3-stage multi-stage build: deps → build (build:all) → prod (--omit=dev + dist/ + assets/)
- `.dockerignore` — excludes node_modules, dist, .git, .env*, coverage, logs
- `.gitlab-ci.yml` — node:22-alpine → node:24-alpine, build:all, added docker stage with docker:27 + docker:27-dind
- `package.json` / `package-lock.json` — @fastify/static v9.0.0 added

## Decisions Made

- **wildcard: false on @fastify/static**: Using explicit GET /admin and GET /admin/* routes instead of @fastify/static's built-in wildcard ensures /v1/* namespace is never intercepted by the SPA fallback.
- **ESM path resolution dual-context**: Vitest runs source directly (`src/routes/admin-spa.ts`) while production runs the tsup bundle (`dist/server.js`). A `src/routes` path substring check selects the correct relative path to `dist/admin/` in each context. This avoids test infrastructure changes.
- **src/assets/ copy in Dockerfile**: The wwdr-g4.pem cert is read via `readFileSync` at runtime. In the compiled bundle, the path with `../assets/` offset from `dist/` resolves to `/app/assets/`. Copying `src/assets/` to `./assets/` in the prod stage satisfies this path.
- **docker stage on main and tags only**: Prevents Docker image builds on every branch — only production-ready commits produce registry images.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] ESM path resolution in test vs production context**
- **Found during:** Task 1 (adminSpaPlugin implementation)
- **Issue:** `new URL('.', import.meta.url)` resolves to `src/routes/` in Vitest (source files) but to `dist/` when tsup bundles to `dist/server.js`. The plan assumed `join(__dirname, 'admin')` which only works in production. Tests returned 404 for all /admin routes.
- **Fix:** Added `__pluginDir.includes('src/routes')` path detection: test context uses `join(__dirname, '../../dist/admin')`, production uses `join(__dirname, 'admin')`.
- **Files modified:** `src/routes/admin-spa.ts`
- **Verification:** All 7 admin-spa tests pass GREEN.
- **Committed in:** `417b846` (Task 1 commit)

---

**Total deviations:** 1 auto-fixed (Rule 1 - bug)
**Impact on plan:** Essential path fix for test correctness. Production behavior unchanged.

## Issues Encountered

**Pre-existing bug discovered (out of scope — logged to deferred-items.md):** The compiled `dist/server.js` contains three different `readFileSync` paths for `wwdr-g4.pem` from different source depths (`../`, `../../`, `../../../../`). Since tsup bundles to a single file, all `__dirname` resolve to `dist/`, making only the `../assets/` path correct in Docker. The `../../` and deeper paths will fail at runtime for some Apple Wallet code paths. Workaround: Dockerfile copies `src/assets/` to `./assets/` covering the `../` path. Full fix requires centralizing cert loading — deferred.

## Docker Smoke Test (manual verification)

```bash
docker build -t walletstudentid-test .
docker run --rm walletstudentid-test ls dist/admin/index.html
# Expected: dist/admin/index.html (exit 0)
```

Note: requires `npm run build:admin` to have run first to populate `dist/admin/`.

## Next Phase Readiness

- adminSpaPlugin is live and serving dist/admin/ at /admin — any React page placed in dist/admin/ is immediately accessible
- Phase 9 (admin auth: login page + JWT session) can build on this foundation
- Pre-existing wwdr cert path bug should be fixed before Docker deployment goes to production (see deferred-items.md)

---
*Phase: 08-infrastructure-plumbing*
*Completed: 2026-03-13*
