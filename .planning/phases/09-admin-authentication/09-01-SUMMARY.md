---
phase: 09-admin-authentication
plan: 01
subsystem: auth
tags: [jwt, fastify, vitest, tdd, admin-auth]

# Dependency graph
requires:
  - phase: 08-infrastructure-plumbing
    provides: Fastify app foundation with static SPA plugin and admin prefix routing
provides:
  - Failing TDD test stubs for POST /admin/api/auth/login (RED state, awaiting Plan 02)
  - Failing TDD test stubs for adminSessionPlugin JWT onRequest hook (RED state, awaiting Plan 02)
affects:
  - 09-02 (implements the auth routes and session plugin to turn these RED tests GREEN)

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "TDD RED: test files import non-existent modules to enforce fail-first discipline"
    - "Fastify inject + fp() mock-db pattern for unit tests (mirrors device-logs.test.ts)"
    - "vi.mock for service-layer isolation in route tests"

key-files:
  created:
    - src/routes/admin-api/auth.test.ts
    - src/plugins/admin-session.test.ts
  modified: []

key-decisions:
  - "vi.mock('../../services/api-key.service.js') used to control verifyApiKey return values without a real DB"
  - "adminSessionPlugin registered with prefix: '/admin/api' in test — mirrors production registration pattern"
  - "JWT test tokens generated with jsonwebtoken (already in project) for expired and valid token scenarios"

patterns-established:
  - "TDD RED pattern: import from non-existent .js file to force module-not-found failure"
  - "Admin API test setup: fp() plugin decorates fastify.config with PLATFORM_ADMIN_KEY + JWT_ADMIN_SECRET"

requirements-completed: [AUTH-01, AUTH-02, AUTH-03, AUTH-04]

# Metrics
duration: 5min
completed: 2026-03-13
---

# Phase 09 Plan 01: Admin Authentication RED Tests Summary

**TDD RED test stubs for JWT admin auth — 6 login assertions (AUTH-01/02/03) and 5 session hook assertions (AUTH-04) failing at import, ready for Plan 02 implementation**

## Performance

- **Duration:** 5 min
- **Started:** 2026-03-13T23:01:00Z
- **Completed:** 2026-03-13T23:02:20Z
- **Tasks:** 2
- **Files modified:** 2

## Accomplishments

- Created `src/routes/admin-api/` directory and `auth.test.ts` with 6 test cases covering AUTH-01, AUTH-02, AUTH-03
- Created `src/plugins/admin-session.test.ts` with 5 test cases covering AUTH-04 (JWT hook behavior)
- Both files confirmed in RED state — failing with `Cannot find module` import errors, not syntax errors

## Task Commits

Each task was committed atomically:

1. **Task 1: Write failing tests for POST /admin/api/auth/login** - `b1bf6e5` (test)
2. **Task 2: Write failing tests for admin session onRequest hook** - `fe5100f` (test)

**Plan metadata:** (docs commit follows)

## Files Created/Modified

- `src/routes/admin-api/auth.test.ts` - 6 failing tests for login endpoint (platform admin, tenant admin, invalid key, empty body, key-not-echoed, JWT shape)
- `src/plugins/admin-session.test.ts` - 5 failing tests for JWT onRequest hook (missing token, invalid token, expired token, login exclusion, valid token)

## Decisions Made

- Used `vi.mock('../../services/api-key.service.js')` at module scope to isolate verifyApiKey without a real database connection
- `adminSessionPlugin` registered with `{ prefix: '/admin/api' }` in the test helper — intentionally matches the production registration pattern in app.ts
- JWT test tokens created with `jsonwebtoken` directly in the test (already in project, no new dependencies)

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Both test files are in RED state and ready for Plan 02 implementation
- Plan 02 must create `src/routes/admin-api/auth.ts` (exports `adminApiAuthRoutes`) and `src/plugins/admin-session.ts` (exports `adminSessionPlugin`) to turn these tests GREEN
- `src/config.ts` will need `JWT_ADMIN_SECRET` added when Plan 02 runs

---
*Phase: 09-admin-authentication*
*Completed: 2026-03-13*
