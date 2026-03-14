---
phase: 10-platform-admin-features
plan: "01"
subsystem: backend-services
tags: [services, tdd, schema, migrations, test-stubs]
dependency_graph:
  requires: []
  provides: [deleteTenant, deactivateCredential, keyLast4, RED-test-stubs]
  affects: [tenant.service, credential.service, api-key.service, db-schema]
tech_stack:
  added: []
  patterns: [drizzle-orm, vitest-mocks, RED-stub-pattern]
key_files:
  created:
    - src/db/migrations/0006_add_api_key_last4.sql
    - src/routes/admin-api/tenants.test.ts
    - src/routes/admin-api/credentials.test.ts
    - src/routes/admin-api/api-keys.test.ts
    - src/routes/admin-api/jobs.test.ts
  modified:
    - src/db/schema.ts
    - src/services/tenant.service.ts
    - src/services/credential.service.ts
    - src/services/api-key.service.ts
decisions:
  - "Migration named 0006 (not 0010) to maintain sequential order — existing migrations only go to 0005"
  - "deactivateCredential is idempotent (no error when credential not found) — matches deleteTenant pattern"
  - "jobs.test.ts mocks db/schema.js directly since there is no jobs service yet"
metrics:
  duration: 132s
  completed_date: "2026-03-14"
  tasks_completed: 2
  tasks_total: 2
  files_created: 5
  files_modified: 4
---

# Phase 10 Plan 01: Wave 0 Setup (Service Gaps + RED Test Stubs) Summary

Wave 0 setup complete: three missing service functions added, key_last4 DB migration and schema column added, and four RED test stub files created covering all Phase 10 admin API requirements.

## Tasks Completed

| Task | Name | Commit | Key Files |
|------|------|--------|-----------|
| 1 | Service gaps + DB migration | bc0df0a | schema.ts, 0006_add_api_key_last4.sql, tenant.service.ts, credential.service.ts, api-key.service.ts |
| 2 | Wave 0 RED test stubs | 660c8ed | tenants.test.ts, credentials.test.ts, api-keys.test.ts, jobs.test.ts |

## What Was Built

### Task 1: Service Gaps

**DB Migration** (`src/db/migrations/0006_add_api_key_last4.sql`):
- `ALTER TABLE api_keys ADD COLUMN key_last4 text NOT NULL DEFAULT ''`

**Schema Update** (`src/db/schema.ts`):
- Added `keyLast4: text('key_last4').notNull().default('')` to the `apiKeys` pgTable definition

**`tenant.service.ts`** — Added `deleteTenant(db, tenantId)`:
- Deletes row from tenants table; idempotent (no error if not found)

**`credential.service.ts`** — Added `deactivateCredential(db, tenantId, credentialId)`:
- Sets `tenantCredentials.status` to `'previous'` where `id = credentialId AND tenantId = tenantId`

**`api-key.service.ts`** — Added `keyLast4` support:
- `CreateApiKeyResult` interface: added `keyLast4: string`
- `ApiKeyListItem` interface: added `keyLast4: string`
- `createApiKey()`: computes `keyLast4 = rawKey.slice(-4)`, stores in DB insert, returns in result
- `listApiKeys()`: selects `key_last4` column, returns it in each `ApiKeyListItem`

### Task 2: RED Test Stubs

Four test stub files created with `expect(true).toBe(false)` bodies — all parse cleanly and fail with `AssertionError` (not module-not-found). Test count: 17 failing stubs across 4 files.

- `tenants.test.ts`: 6 stubs (PLAT-01..04, CRED-04)
- `credentials.test.ts`: 5 stubs (CRED-01, CRED-02, CRED-03)
- `api-keys.test.ts`: 4 stubs (KEYS-01, KEYS-02, KEYS-03)
- `jobs.test.ts`: 2 stubs (JOBS-01)

## Verification Results

```
npx vitest run src/routes/admin-api/
  Test Files: 4 failed | 1 passed (5)
  Tests: 17 failed | 6 passed (23)
  — all failures are AssertionError (not module errors)

npx tsc -b --noEmit
  (no output — clean compile)

npx vitest run src/services/
  Test Files: 6 passed (6)
  Tests: 70 passed (70)
```

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Migration file number corrected from 0010 to 0006**
- **Found during:** Task 1
- **Issue:** Plan specified `0010_add_api_key_last4.sql` but existing migrations only go to 0005. Using 0010 would leave a gap (0006-0009 missing).
- **Fix:** Created `0006_add_api_key_last4.sql` to maintain sequential order.
- **Files modified:** `src/db/migrations/0006_add_api_key_last4.sql`
- **Commit:** bc0df0a

## Decisions Made

1. **Migration number 0006 not 0010**: Sequential order maintained; plan had an incorrect number.
2. **`deactivateCredential` is idempotent**: No error thrown when credential/tenant combo not found, matching `deleteTenant` behavior pattern.
3. **`jobs.test.ts` mocks `db/schema.js`**: No jobs service exists yet, so the mock targets the schema module directly as the plan suggested.

## Self-Check: PASSED

All files verified present. All commits verified in git log.

- FOUND: src/db/migrations/0006_add_api_key_last4.sql
- FOUND: src/routes/admin-api/tenants.test.ts
- FOUND: src/routes/admin-api/credentials.test.ts
- FOUND: src/routes/admin-api/api-keys.test.ts
- FOUND: src/routes/admin-api/jobs.test.ts
- FOUND: commit bc0df0a (Task 1)
- FOUND: commit 660c8ed (Task 2)
