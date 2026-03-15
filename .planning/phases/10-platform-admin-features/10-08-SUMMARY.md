---
phase: 10-platform-admin-features
plan: "08"
subsystem: admin-api
tags: [credentials, api-keys, gap-closure, tdd]
dependency_graph:
  requires: [10-01, 10-02, 10-03, 10-04, 10-05, 10-06, 10-07]
  provides: [GET /admin/api/tenants/:tenantId/credentials, POST /admin/api/tenants/:tenantId/api-keys (no-body)]
  affects: [admin frontend Credentials tab, Generate Key button]
tech_stack:
  added: []
  patterns: [drizzle select with explicit column projection, optional body with default]
key_files:
  created: []
  modified:
    - src/routes/admin-api/credentials.ts
    - src/routes/admin-api/credentials.test.ts
    - src/routes/admin-api/api-keys.ts
    - src/routes/admin-api/api-keys.test.ts
decisions:
  - "Removed body schema from POST /api-keys entirely — JSON schema type:object rejects absent body even with no required fields; removing schema allows Fastify to skip body parsing when Content-Type absent"
  - "GET credentials handler queries DB directly (no service function) — selects only non-sensitive fields, excluding encryptedData/iv/authTag/keyId"
metrics:
  duration_minutes: 2
  completed_date: "2026-03-15"
  tasks_completed: 1
  files_modified: 4
---

# Phase 10 Plan 08: GET Credentials Endpoint + POST Api-Keys No-Body Summary

**One-liner:** Added `GET /tenants/:tenantId/credentials` returning safe credential fields and made `POST /tenants/:tenantId/api-keys` accept an empty body defaulting name to "API Key".

## What Was Built

Two gap-closure fixes unblocking the admin UI:

1. **GET /admin/api/tenants/:tenantId/credentials** — new endpoint in `credentials.ts` that queries `tenantCredentials` via Drizzle with explicit column projection (`id`, `platform`, `status`, `metadata`, `createdAt`, `updatedAt`). Encrypted fields (`encryptedData`, `iv`, `authTag`, `keyId`) are never selected or returned. The Credentials tab in the frontend was receiving 404 on mount because this endpoint did not exist.

2. **POST /admin/api/tenants/:tenantId/api-keys — optional name** — removed `required: ['name']` from the JSON schema and removed the schema body constraint entirely (see decisions). The handler now reads `request.body?.name ?? 'API Key'`. The Generate Key button in the frontend never sends a `name` field, causing a 400 validation error before this fix.

## Test Coverage

- `credentials.test.ts`: 10 tests total (7 pre-existing + 3 new GET tests: 200 with data, 200 empty array, 403 tenant_admin)
- `api-keys.test.ts`: 8 tests total (7 pre-existing + 1 new "KEYS-02: succeeds with no body" test)
- Full admin-api suite: 38 tests, all passing

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Removed body JSON schema to allow absent body in POST /api-keys**

- **Found during:** GREEN phase — test returned 400 even after removing `required: ['name']`
- **Issue:** Fastify's JSON schema validator (`type: 'object'`) rejects a null/absent body even when no fields are required. When `app.inject` sends no payload and no Content-Type header, the body arrives as `null` and schema validation returns 400.
- **Fix:** Removed the schema body option entirely from the POST handler. Body is accessed as `request.body?.name ?? 'API Key'` with TypeScript handling the undefined case.
- **Files modified:** `src/routes/admin-api/api-keys.ts`
- **Commit:** f8815be

## Self-Check: PASSED

- src/routes/admin-api/credentials.ts: FOUND
- src/routes/admin-api/api-keys.ts: FOUND
- Commit f8815be (feat): FOUND
- Commit 9077328 (test): FOUND
