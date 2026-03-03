---
phase: 02-theme-system
plan: "03"
subsystem: api
tags: [typescript, fastify, drizzle, theme-service, theme-routes, validation, apple-wallet, google-wallet]

# Dependency graph
requires:
  - phase: 02-01
    provides: "renderApplePreview, renderGooglePreview, ThemeConfig, RenderingPreview types"
  - phase: 02-02
    provides: "themes Drizzle table, withTenant RLS helper, partial unique index idx_themes_tenant_default"
provides:
  - "createTheme, validateThemeConfig, getTheme, listThemes, updateTheme, archiveTheme, setDefaultTheme service functions"
  - "POST/GET/PATCH/DELETE /v1/themes REST endpoints with tenantAuth"
  - "POST /v1/themes/validate dry-run endpoint"
  - "POST /v1/themes/:themeId/default endpoint"
affects: [02-04, 03-pass-generation]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Two-layer validation: Ajv JSON Schema at route layer (structural) + service-layer platform constraint checks (field counts)"
    - "validateThemeConstraints() checks per-position Apple limits AND combined secondary+auxiliary max 4"
    - "withTenant() RLS scoping on all DB operations in theme service"
    - "tenantAuth registered as scoped onRequest hook inside theme route plugin (fp-wrapped)"
    - "archiveTheme sets isDefault=false atomically in the same DB update (Pitfall 7)"
    - "23505 pg constraint caught in service layer and re-thrown as ConflictError('THEME_DEFAULT_CONFLICT')"
    - "admin-auth plugin updated to skip /v1/themes (tenant-scoped route has own auth)"

key-files:
  created:
    - src/services/theme.service.ts
    - src/routes/v1/themes.ts
  modified:
    - src/app.ts
    - src/plugins/admin-auth.ts

key-decisions:
  - "validateThemeConstraints uses APPLE_LIMITS with auxiliary:3 per plan specification and per-plan combined secondary+auxiliary max 4"
  - "validateThemeConfig is a synchronous pure function (no db arg) — called from service and directly from route for dry-run"
  - "tenantAuth registered as scoped plugin inside the theme route function — fires as onRequest hook for all theme routes"
  - "admin-auth exclusion list added for /v1/themes prefix — first SIS-facing routes that need tenant key, not admin key"
  - "POST /validate uses 422 (Unprocessable Entity) for ValidationError responses matching REST semantics for validation failures"
  - "setDefaultTheme clears existing default first then sets new one — avoids 23505 trigger from old default being present"

patterns-established:
  - "Theme service follows credential.service.ts style: named functions, explicit withTenant() per operation, 23505 pattern for conflict"
  - "Theme routes follow tenants.ts/credentials.ts plugin pattern: fp-wrapped function, fp(themeRoutes, {name, dependencies})"

requirements-completed: [THEME-02, THEME-03, THEME-04, THEME-05]

# Metrics
duration: 3min
completed: 2026-03-03
---

# Phase 2 Plan 03: Theme Service and REST Routes Summary

**Theme CRUD service with Apple platform constraint validation (per-position + combined sec+aux max 4) and 7 REST endpoints behind tenantAuth — operators create/validate/list/update/archive/set-default themes via SIS API key**

## Performance

- **Duration:** 3 min
- **Started:** 2026-03-03T14:13:27Z
- **Completed:** 2026-03-03T14:16:35Z
- **Tasks:** 2
- **Files modified:** 4 (2 created, 2 updated)

## Accomplishments

- Created `src/services/theme.service.ts` with 7 exported functions: `validateThemeConstraints`, `validateThemeConfig`, `createTheme`, `listThemes`, `getTheme`, `updateTheme`, `archiveTheme`, `setDefaultTheme`
- `validateThemeConstraints` checks Apple per-position limits (header:1, primary:1, secondary:2, auxiliary:3, back:Infinity) and combined secondary+auxiliary max 4 for QR code layout
- All DB operations use `withTenant()` for RLS enforcement — no theme from tenant B is accessible via tenant A's API key
- `archiveTheme` sets `isDefault=false` atomically in the same update (covers RESEARCH.md Pitfall 7)
- `setDefaultTheme` clears existing default first, then sets new one — avoids partial unique index collision
- Created `src/routes/v1/themes.ts` with all 7 endpoints behind `tenantAuth` scoped plugin
- POST /validate returns 422 with field-level errors when constraints violated; returns 200+preview when valid
- Hex color fields validated with `^#[0-9A-Fa-f]{6}$` pattern at Ajv/route layer
- Registered `themeRoutesPlugin` in `src/app.ts` at `/v1/themes` prefix
- TypeScript compiles cleanly (`npx tsc --noEmit` — zero errors)

## Task Commits

Each task was committed atomically:

1. **Task 1: Theme service with validation and CRUD** - `a145821` (feat)
2. **Task 2: Theme routes and app registration** - `021d745` (feat)

## Files Created/Modified

- `src/services/theme.service.ts` — Complete theme service: validateThemeConstraints, validateThemeConfig, createTheme, listThemes, getTheme, updateTheme, archiveTheme, setDefaultTheme
- `src/routes/v1/themes.ts` — 7 REST endpoints with tenantAuth scoped hook, Ajv JSON Schema validation on all bodies, hex color pattern
- `src/app.ts` — Added themeRoutesPlugin import and registration at /v1/themes prefix
- `src/plugins/admin-auth.ts` — Added /v1/themes exclusion so tenant-scoped routes bypass admin key check

## Decisions Made

- `validateThemeConfig` is synchronous (pure function) — takes only `config` argument, no `db` arg needed since it's pure validation + rendering without persistence
- APPLE_LIMITS auxiliary set to 3 per plan specification (plan overrides RESEARCH.md example which showed 2)
- `tenantAuth` registered as scoped plugin inside `themeRoutes` function using `await fastify.register(tenantAuth)` — fires as `onRequest` hook for all routes within the plugin scope
- `setDefaultTheme` clears any existing default first (UPDATE ... WHERE is_default=true), then sets new default — avoids triggering the partial unique index; 23505 caught as fallback for race conditions

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing Auth Config] admin-auth skips /v1/themes prefix**
- **Found during:** Task 2 (registering theme routes)
- **Issue:** `adminAuthPlugin` uses a global `onRequest` hook that intercepts ALL `/v1/` routes with platform admin key check. Theme routes at `/v1/themes` need tenant API key auth, not admin key — they would have returned 401 for all valid tenant API key requests
- **Fix:** Added `if (request.url.startsWith('/v1/themes')) return;` exclusion to `admin-auth.ts` so theme routes only use tenantAuth
- **Files modified:** `src/plugins/admin-auth.ts`
- **Commit:** `021d745`

## Issues Encountered

None beyond the deviation auto-fixed above.

## User Setup Required

The themes table migration (`0001_theme_system.sql`) must be applied to the database before using theme endpoints. No new npm dependencies required.

## Next Phase Readiness

- All 7 theme endpoints ready: POST/GET/PATCH/DELETE /v1/themes + validate + default
- `getTheme` and `createTheme` return `ThemeRecord & { preview: RenderingPreview }` — ready for pass generation in Phase 3
- `listThemes` returns lightweight records (no preview) — efficient for tenant management UIs
- Platform constraint validation catches Apple field overflow with field-level error messages before any DB write

## Self-Check: PASSED

- src/services/theme.service.ts: FOUND
- src/routes/v1/themes.ts: FOUND
- .planning/phases/02-theme-system/02-03-SUMMARY.md: FOUND
- Commit a145821: FOUND
- Commit 021d745: FOUND

---
*Phase: 02-theme-system*
*Completed: 2026-03-03*
