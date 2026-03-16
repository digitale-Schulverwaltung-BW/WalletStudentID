---
phase: 09-admin-authentication
plan: "03"
subsystem: ui
tags: [react, tanstack-router, tanstack-query, tailwindcss, shadcn, jwt, sessionStorage]

# Dependency graph
requires:
  - phase: 09-02
    provides: POST /admin/api/auth/login backend endpoint returning JWT with role/tenant claims
  - phase: 08-01
    provides: admin workspace Vite scaffold at admin/ with base:/admin/ build config
provides:
  - Admin SPA login form at /login posting key to /admin/api/auth/login, storing JWT in sessionStorage
  - auth.ts helpers: getToken, setToken, clearToken, parseToken over sessionStorage
  - api-client.ts: apiFetch wrapper injecting Authorization header, redirecting on 401
  - TanStack Router file-based route tree with role-gated layout routes
  - _platform layout route guarding role === 'platform_admin', redirecting others to /passes
  - _tenant layout route guarding role === 'tenant_admin', redirecting others to /tenants
  - Placeholder shells at /tenants (Phase 10) and /passes (Phase 11)
affects:
  - 10-admin-tenant-management
  - 11-admin-pass-management

# Tech tracking
tech-stack:
  added:
    - "@tanstack/react-router v1 (file-based routing)"
    - "@tanstack/react-query (QueryClient provider wrapping app)"
    - "@tanstack/router-plugin (Vite plugin for routeTree.gen.ts auto-generation)"
    - "@tailwindcss/vite + tailwindcss v4 (CSS-first, @theme variables)"
    - "class-variance-authority, clsx, tailwind-merge (shadcn/ui utilities)"
    - "@radix-ui/react-slot, @radix-ui/react-label (shadcn/ui primitives)"
    - "lucide-react (icons)"
  patterns:
    - "TanStack Router beforeLoad guards for role-based access control"
    - "Pathless layout routes (_platform, _tenant) for shared guards without URL segment"
    - "sessionStorage-only JWT storage — raw key discarded after fetch returns"
    - "apiFetch wrapper centralizes auth header injection and 401 redirect"
    - "Tailwind v4 @theme CSS variables instead of v3 CSS custom properties + @apply"

key-files:
  created:
    - admin/src/lib/auth.ts
    - admin/src/lib/api-client.ts
    - admin/src/lib/utils.ts
    - admin/src/index.css
    - admin/src/routes/__root.tsx
    - admin/src/routes/index.tsx
    - admin/src/routes/login.tsx
    - admin/src/routes/_platform.tsx
    - admin/src/routes/_platform/tenants.tsx
    - admin/src/routes/_tenant.tsx
    - admin/src/routes/_tenant/passes.tsx
    - admin/src/routeTree.gen.ts
    - admin/src/components/ui/button.tsx
    - admin/src/components/ui/input.tsx
    - admin/src/components/ui/label.tsx
    - admin/src/components/ui/card.tsx
    - admin/components.json
  modified:
    - admin/package.json
    - admin/vite.config.ts
    - admin/tsconfig.json
    - admin/src/main.tsx
    - admin/src/App.tsx

key-decisions:
  - "shadcn/ui installed manually (component files hand-crafted) rather than via interactive CLI — avoids CI/CD issues with prompts"
  - "Tailwind v4 @theme CSS variables used instead of v3 :root HSL custom properties — v4 does not support @apply with CSS variable tokens"
  - "TanStackRouterVite plugin added before react() and tailwindcss() in vite plugins array per router docs requirement"
  - "Path alias @/* -> ./src/* added to both tsconfig.json and vite.config.ts resolve.alias for shadcn import convention"
  - "routeTree.gen.ts is auto-generated and committed — required for TypeScript compilation and deployment builds without dev server"

patterns-established:
  - "Route guards: throw redirect() inside beforeLoad for unauthenticated/wrong-role access — TanStack Router catches these as navigation"
  - "Logout pattern: clearToken() + navigate({ to: '/login' }) in layout shell nav component"
  - "apiFetch<T>(path, init?) generic return — all admin API calls go through this, never raw fetch"

requirements-completed: [AUTH-03, AUTH-05]

# Metrics
duration: 6min
completed: 2026-03-13
---

# Phase 09 Plan 03: Admin SPA Router + Login Flow Summary

**TanStack Router v1 SPA with sessionStorage JWT auth, role-gated layout routes, and shadcn/ui login form connecting to the Phase 09-02 backend**

## Performance

- **Duration:** 6 min
- **Started:** 2026-03-13T22:09:11Z
- **Completed:** 2026-03-13T22:14:44Z
- **Tasks:** 2 (+ checkpoint auto-approved)
- **Files modified:** 20

## Accomplishments

- Full TanStack Router v1 file-based route tree with auto-generated routeTree.gen.ts
- Login form with key field, inline error state, and role-based post-login redirect
- Role-gated layout routes: `_platform` (platform_admin only) and `_tenant` (tenant_admin only)
- auth.ts helpers over sessionStorage — raw key never stored, only JWT token
- apiFetch wrapper centralizes Authorization header and 401 session-expiry redirect
- All 291 backend tests still pass after frontend additions

## Task Commits

Each task was committed atomically:

1. **Task 1: Install dependencies + configure vite proxy + create auth helpers** - `154ebe4` (feat)
2. **Task 2: Build router tree, login form, and role-gated shells** - `0ec291f` (feat)

**Plan metadata:** (docs commit — see below)

## Files Created/Modified

- `admin/src/lib/auth.ts` - getToken/setToken/clearToken/parseToken over sessionStorage
- `admin/src/lib/api-client.ts` - apiFetch with Authorization header + 401 redirect to /admin/login
- `admin/src/lib/utils.ts` - cn() tailwind-merge helper for shadcn components
- `admin/src/index.css` - Tailwind v4 @theme CSS variable definitions
- `admin/src/routes/__root.tsx` - Root route with Outlet
- `admin/src/routes/index.tsx` - Redirects / to /login
- `admin/src/routes/login.tsx` - Login form: key input, apiFetch POST, setToken, role-redirect
- `admin/src/routes/_platform.tsx` - Layout guard: platform_admin only, logout button
- `admin/src/routes/_platform/tenants.tsx` - Placeholder shell for Phase 10
- `admin/src/routes/_tenant.tsx` - Layout guard: tenant_admin only, logout button
- `admin/src/routes/_tenant/passes.tsx` - Placeholder shell for Phase 11
- `admin/src/routeTree.gen.ts` - Auto-generated by TanStack Router Vite plugin
- `admin/src/components/ui/{button,input,label,card}.tsx` - shadcn/ui components (manual, Tailwind v4)
- `admin/vite.config.ts` - Added TanStackRouterVite, tailwindcss plugins, @/* alias, server.proxy
- `admin/tsconfig.json` - Added baseUrl + paths for @/* alias
- `admin/src/main.tsx` - RouterProvider + QueryClientProvider bootstrap
- `admin/src/App.tsx` - Replaced placeholder with empty export

## Decisions Made

- **shadcn/ui installed manually** rather than via interactive CLI — the CLI requires interactive prompts incompatible with automated execution. Component files are hand-crafted to Tailwind v4 compatible class names.
- **Tailwind v4 @theme approach** — v4 does not support `@apply border-border` when `border-border` maps to a CSS variable. Colors declared with `--color-*` naming under `@theme` so Tailwind generates the utility classes correctly.
- **routeTree.gen.ts committed to git** — required for `tsc -b` to succeed in CI/CD builds that run without the dev server (which would auto-generate it).
- **Path alias @/* added to both tsconfig and vite config** — TypeScript compiler needs it for type checking; Vite needs it for bundling.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Tailwind v4 @theme variables instead of v3 CSS custom properties**
- **Found during:** Task 1 (build verification)
- **Issue:** `@apply border-border` fails in Tailwind v4 when `border-border` is defined via `:root { --border: ... }` CSS variables — v4 cannot `@apply` unknown utility classes
- **Fix:** Replaced entire CSS variable approach with Tailwind v4 `@theme { --color-*: hsl(...) }` block, removed all `@apply` calls from `@layer base`; updated component class names to remove Tailwind v3-specific tokens (`border-border`, `border-input`, `ring-ring`)
- **Files modified:** admin/src/index.css, admin/src/components/ui/button.tsx, admin/src/components/ui/input.tsx
- **Verification:** `npm run build` succeeds, CSS generated correctly
- **Committed in:** 154ebe4 (Task 1 commit)

---

**Total deviations:** 1 auto-fixed (Rule 1 — Tailwind v4 incompatibility with shadcn v3 CSS approach)
**Impact on plan:** Essential fix — build would not succeed without it. Final output matches plan intent.

## Issues Encountered

- Tailwind v4 (installed via `@tailwindcss/vite`) uses `@theme` CSS variable naming (`--color-*`) instead of v3 `:root` custom property approach (`--border: ...`). The shadcn/ui default templates target v3 syntax. Components needed updating to plain Tailwind utility classes without the CSS variable tokens.

## User Setup Required

None — no external service configuration required beyond what Phase 09-02 set up.

## Next Phase Readiness

- Admin SPA login flow complete — ready for Phase 10 (tenant management UI at /admin/tenants)
- Admin SPA login flow complete — ready for Phase 11 (pass management UI at /admin/passes)
- Both phases can proceed independently after this plan
- Logout functionality implemented in both layout shells
- apiFetch wrapper ready for Phase 10/11 API calls — just call `apiFetch<T>(path, init?)` from any route

---
*Phase: 09-admin-authentication*
*Completed: 2026-03-13*
