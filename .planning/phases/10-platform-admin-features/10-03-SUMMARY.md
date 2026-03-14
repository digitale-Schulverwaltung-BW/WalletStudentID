---
plan: 10-03
title: Credential Upload/Toggle + API Key Routes
status: complete
completed: 2026-03-14
---

## What Was Built

Two Fastify plugins implementing platform-admin routes for credential and API key management:

- `src/routes/admin-api/credentials.ts` — `adminApiCredentialsRoutes`:
  - `POST /admin/api/tenants/:tenantId/credentials` — upload Apple/Google credential
  - `PATCH /admin/api/tenants/:tenantId/credentials/:credentialId` — enable/disable (calls `deactivateCredential` from 10-01)

- `src/routes/admin-api/api-keys.ts` — `adminApiApiKeysRoutes`:
  - `GET /admin/api/tenants/:tenantId/api-keys` — list API keys (shows key_last4 from 10-01 migration)
  - `POST /admin/api/tenants/:tenantId/api-keys` — create new API key
  - `DELETE /admin/api/tenants/:tenantId/api-keys/:keyId` — revoke API key

All routes enforce `platform_admin` role guard (403 for tenant_admin). Registered in `src/app.ts` under the `/admin/api` prefix.

## Key Files

### Created
- `src/routes/admin-api/credentials.ts`
- `src/routes/admin-api/api-keys.ts`

### Modified
- `src/app.ts` — import and registration of both new route plugins

## Test Results

14/14 tests pass (7 credential + 7 API key).

## Deviations

- `src/app.ts` was modified by orchestrator (not subagent) due to file permission denial during parallel execution.
