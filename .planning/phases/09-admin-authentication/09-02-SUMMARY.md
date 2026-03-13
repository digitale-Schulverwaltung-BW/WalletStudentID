---
phase: 09-admin-authentication
plan: 02
subsystem: auth
tags: [jwt, fastify, jsonwebtoken, admin-auth, tdd]

# Dependency graph
requires:
  - phase: 09-admin-authentication
    plan: 01
    provides: Failing TDD test stubs for admin login + adminSessionPlugin (RED state)
provides:
  - Working POST /admin/api/auth/login endpoint issuing 8h JWTs (AUTH-01, AUTH-02, AUTH-03)
  - adminSessionPlugin fp() plugin enforcing Bearer JWT for /admin/api/ namespace (AUTH-04)
  - JWT_ADMIN_SECRET required at startup via config schema
affects:
  - 09-03 (admin SPA will need token from login to call protected admin API routes)
  - 10 (tenant admin panel — uses tenant_admin JWT role from this login flow)
  - 11 (pass listing — uses same JWT auth namespace)

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "fp() plugin with URL-prefix filter: adminSessionPlugin uses fp() and checks request.url.startsWith('/admin/api/') to scope auth without relying on Fastify encapsulation"
    - "timingSafeEqual with length pre-check: always compare Buffer.length before timingSafeEqual to avoid panic on unequal lengths"
    - "ForbiddenError catch-as-null: verifyApiKey ForbiddenError caught and treated as null (→ 401) in login handler"

key-files:
  created:
    - src/plugins/admin-session.ts
    - src/routes/admin-api/auth.ts
  modified:
    - src/config.ts
    - src/app.ts

key-decisions:
  - "adminSessionPlugin uses fp() with URL-prefix filter instead of plain function — plain function inside a prefixed register() scope does not apply hooks to routes registered outside that scope"
  - "JWT_ADMIN_SECRET added as required field (minLength: 32) in config schema — server fails to start if absent"
  - "adminSessionPlugin and adminApiAuthRoutes registered before adminSpaPlugin in app.ts"

patterns-established:
  - "Admin API auth pattern: fp() plugin with URL filter for hook scoping across Fastify encapsulation boundaries"
  - "Platform admin constant-time comparison: Buffer.length check + timingSafeEqual prevents timing attacks"

requirements-completed: [AUTH-01, AUTH-02, AUTH-03, AUTH-04]

# Metrics
duration: 7min
completed: 2026-03-13
---

# Phase 09 Plan 02: Admin Authentication Implementation Summary

**JWT-based admin session auth via POST /admin/api/auth/login (platform + tenant keys) and fp()-scoped onRequest hook protecting the /admin/api/ namespace**

## Performance

- **Duration:** 7 min
- **Started:** 2026-03-13T22:04:13Z
- **Completed:** 2026-03-13T22:06:57Z
- **Tasks:** 2
- **Files modified:** 4

## Accomplishments

- Created `src/plugins/admin-session.ts`: fp() plugin with onRequest hook that enforces Bearer JWT for all `/admin/api/` routes, skipping `/admin/api/auth/login` (public)
- Created `src/routes/admin-api/auth.ts`: POST /auth/login supporting both platform admin key (timingSafeEqual) and tenant API key (verifyApiKey), signing 8h JWTs
- Added `JWT_ADMIN_SECRET` to `src/config.ts` (required, minLength: 32) and wired both plugins into `src/app.ts` before `adminSpaPlugin`
- All 11 auth tests pass (6 login + 5 session hook), full suite of 291 tests green, TypeScript compiles cleanly

## Task Commits

Each task was committed atomically:

1. **Task 1: Add JWT_ADMIN_SECRET to config + create admin-session plugin** - `f4a66bb` (feat)
2. **Task 2: Create login route + wire into app.ts** - `bd48b17` (feat)

**Plan metadata:** (docs commit follows)

## Files Created/Modified

- `src/plugins/admin-session.ts` - fp() plugin with URL-prefix-filtered onRequest hook; exports AdminSession interface and FastifyRequest augmentation
- `src/routes/admin-api/auth.ts` - POST /auth/login with AJV schema validation, platform + tenant key checks, JWT signing
- `src/config.ts` - Added JWT_ADMIN_SECRET to required array, properties schema, and AppConfig interface
- `src/app.ts` - Imports and registers adminSessionPlugin + adminApiAuthRoutes at /admin/api prefix before adminSpaPlugin

## Decisions Made

- Used `fp()` on `adminSessionPlugin` despite plan saying "plain function": plain async function registered with a prefix creates an encapsulated child scope — hooks inside do not apply to routes registered in parent or sibling scopes. Added URL-prefix filter (`request.url.startsWith('/admin/api/')`) inside the hook to achieve the same scoping effect safely.
- `JWT_ADMIN_SECRET` made required (not optional) in config schema — failing fast at startup is correct behavior.
- `timingSafeEqual` length pre-check: always check `providedBuf.length === expectedBuf.length` before calling `timingSafeEqual` to avoid Node.js panic on unequal-length buffers.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] adminSessionPlugin uses fp() instead of plain async function**
- **Found during:** Task 1 (admin-session plugin creation)
- **Issue:** Plan specified a plain async function (no fp()). However, when Fastify registers a plugin with `{ prefix: '/admin/api' }`, it creates an encapsulated child scope. The `addHook` inside only applies to routes in that child scope. Routes registered in the parent or sibling scopes (like the dummy route in the test and the `adminApiAuthRoutes` in production) are not protected. The login exclusion test would pass coincidentally, but the protection tests would fail (returning 200 instead of 401).
- **Fix:** Wrapped with `fp()` and added `request.url.startsWith('/admin/api/')` filter in the hook to replicate the scoping behavior correctly. This achieves the same security guarantee: only `/admin/api/` routes are checked, other routes are ignored.
- **Files modified:** src/plugins/admin-session.ts
- **Verification:** All 5 admin-session.test.ts tests GREEN
- **Committed in:** f4a66bb (Task 1 commit)

---

**Total deviations:** 1 auto-fixed (Rule 1 - Bug)
**Impact on plan:** Necessary for correctness — the plain function approach cannot protect routes in sibling plugin registrations. No scope creep.

## Issues Encountered

The Fastify encapsulation model means that an `onRequest` hook added inside a prefixed plugin scope does NOT apply to routes registered in the same prefix from a different `register()` call. This is by design in Fastify — each `register()` call is its own scope. The fix (fp() + URL filter) is idiomatic and correctly scopes auth to the admin namespace.

## User Setup Required

Add `JWT_ADMIN_SECRET` (32+ character random string) to the `.env` file before starting the server. Without it, the server will fail to start with a config validation error.

## Next Phase Readiness

- Auth backend is complete and tested — AUTH-01 through AUTH-04 all satisfied
- POST /admin/api/auth/login is live and returns JWTs with role + tenant context
- Phase 09-03 (admin SPA) can now call the login endpoint and use the returned JWT for subsequent admin API calls

---
*Phase: 09-admin-authentication*
*Completed: 2026-03-13*
