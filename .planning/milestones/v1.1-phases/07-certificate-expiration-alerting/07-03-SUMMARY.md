---
phase: 07-certificate-expiration-alerting
plan: "03"
subsystem: routes
tags: [credentials, tenant-auth, apple, expiry]
dependency_graph:
  requires: [07-01]
  provides: [GET /v1/credentials/status]
  affects: [app.ts registration — Plan 04]
tech_stack:
  added: []
  patterns: [fastify-plugin fp wrapper, tenantAuth scoped via register, drizzle .select().from().where()]
key_files:
  created:
    - src/routes/v1/credential-status.ts
    - src/routes/v1/credential-status.test.ts
  modified: []
decisions:
  - Route uses full path /v1/credentials/status (not prefix + relative) — consistent with existing project route pattern
  - credentialStatusPlugin dependencies: ['database'] only — tenant-auth is registered inside the plugin body, not an external dependency
key_decisions:
  - Route uses full path /v1/credentials/status matching bulk.ts/passes.ts pattern (not prefix + relative path)
  - credentialStatusPlugin fp dependencies omit tenant-auth since it is registered inside the plugin body
metrics:
  duration_seconds: 271
  completed_date: "2026-03-09"
  tasks_completed: 1
  files_created: 2
---

# Phase 7 Plan 03: Credential Status Route Summary

**One-liner:** Tenant-scoped GET /v1/credentials/status returns active Apple credential expiry data with daysRemaining computed via Math.ceil and alertsSent from JSONB metadata.

## What Was Built

`src/routes/v1/credential-status.ts` — Fastify plugin exporting `credentialStatusPlugin`. The plugin registers `tenantAuth` for scoped authentication, then exposes `GET /v1/credentials/status`. The handler queries `tenant_credentials` filtered to `platform='apple'` and `status='active'` for the authenticated tenant, maps each row to `{ id, passTypeId, status, expiresAt (ISO), daysRemaining, alertsSent }`, and returns `{ credentials: [...] }`.

## TDD Flow

- **RED:** Created `credential-status.test.ts` with 3 tests — all failed (module not found). Committed `test(07-03)`.
- **GREEN:** Implemented `credential-status.ts`. Tests passed after correcting route path from `/credentials/status` to `/v1/credentials/status` (deviation from plan spec, corrected to match existing project pattern).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Route path corrected to full /v1/ prefix**
- **Found during:** Task 1 (TDD GREEN)
- **Issue:** Plan spec showed `fastify.get('/credentials/status', ...)` registered with `{ prefix: '/v1' }`, but all existing project routes use full paths (e.g., `/v1/passes`, `/v1/jobs/:jobId`) and are registered without a prefix.
- **Fix:** Changed route path to `/v1/credentials/status` and removed `{ prefix: '/v1' }` from the test's register call.
- **Files modified:** `src/routes/v1/credential-status.ts`, `src/routes/v1/credential-status.test.ts`
- **Commit:** 6ed994a

**2. [Rule 2 - Correctness] Removed tenant-auth from fp dependencies**
- **Found during:** Task 1 (TDD GREEN)
- **Issue:** `credentialStatusPlugin` declared `dependencies: ['database', 'tenant-auth']`, but `tenant-auth` is registered INSIDE the plugin body — not an external dependency. Fastify's avvio dependency check was throwing "dependency not registered" errors.
- **Fix:** Changed `dependencies` to `['database']` only.
- **Files modified:** `src/routes/v1/credential-status.ts`
- **Commit:** 6ed994a

## Self-Check: PASSED

- src/routes/v1/credential-status.ts — FOUND
- src/routes/v1/credential-status.test.ts — FOUND
- commit 08a52fd (test) — FOUND
- commit 6ed994a (feat) — FOUND
