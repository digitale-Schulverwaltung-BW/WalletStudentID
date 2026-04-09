# Pass Housekeeping — Design Spec

**Date:** 2026-04-09
**Status:** Approved

## Problem

Expired and voided passes accumulate indefinitely in the database. There is no mechanism to:
1. Automatically transition active passes to `expired` when `valid_until` elapses
2. Purge old expired/voided records after a retention period
3. Manually hard-delete individual expired/voided passes

Additionally, expired passes participate in the unique index `idx_passes_tenant_external` (`WHERE status != 'voided'`), which blocks re-issuance for the same `(tenant_id, external_id)` pair.

## Solution Overview

Three components, each independent:

| Component | Trigger | Purpose |
|-----------|---------|---------|
| Auto-expiration cron | Daily at 01:00 | Mark overdue active passes as `expired` |
| Auto-purge cron | Daily at 02:00 | Hard-delete expired/voided passes older than retention period |
| Manual purge (admin) | User action | Hard-delete individual or bulk expired/voided passes |

## 1. Auto-Expiration Cron (`pass-expiration` plugin)

**File:** `src/plugins/pass-expiration.ts`

**Schedule:** `0 1 * * *` (daily at 01:00)

**Logic:**
```sql
UPDATE passes
SET status = 'expired', updated_at = NOW()
WHERE status = 'active'
  AND (student_data->>'valid_until')::timestamptz <= NOW()
```

**Details:**
- Runs cross-tenant: clears `app.tenant_id` via `set_config('app.tenant_id', '', TRUE)` inside a transaction (same pattern as `bulk-cleanup.ts`)
- The UPDATE uses `RETURNING id, google_object_id` to collect newly-expired passes
- Logs the number of passes expired
- `student_data->>'valid_until'` is an ISO 8601 string stored in JSONB; casting to `timestamptz` for comparison
- Passes without a `valid_until` value are left untouched (they never expire)

**Google Wallet state patch:**

Apple passes already have `expirationDate` set at creation time — Apple Wallet handles expiration display automatically. Google passes have `validTimeInterval.end` for display, but the `state` field remains `ACTIVE` unless explicitly patched (same as how void patches to `INACTIVE`).

After the UPDATE, the cron filters the returned rows for those with a non-null `google_object_id` and enqueues a single pg-boss job on the `expire-google-passes` queue:

```ts
// Payload shape
{ items: Array<{ passId: string; googleObjectId: string }> }
```

**Worker** (`src/workers/expire-google.worker.ts`):
- Registered alongside existing bulk workers in `registerBulkWorkers` (or a new `registerExpireWorker`)
- Processes items with `pLimit(5)` — same concurrency as existing bulk workers
- For each item: calls `walletPatch('/genericObject/<id>', token, { state: 'EXPIRED' })`
- Failures are logged but non-fatal (the pass is already expired in our DB; the Google patch is best-effort)
- No `bulk_jobs` row needed — this is an internal background task, not user-facing

**Registration:** Add to `src/server.ts` plugin chain alongside existing cleanup plugins.

## 2. Auto-Purge Cron (`pass-purge` plugin)

**File:** `src/plugins/pass-purge.ts`

**Schedule:** `0 2 * * *` (daily at 02:00)

**Logic:**
```sql
DELETE FROM passes
WHERE status IN ('expired', 'voided')
  AND updated_at <= NOW() - INTERVAL '$PASS_PURGE_DAYS days'
```

**Configuration:**
- New env var: `PASS_PURGE_DAYS` — integer, default `90`, optional
- `0` disables auto-purge (cron still runs but skips the query)
- Added to `src/config.ts` schema + `AppConfig` interface
- Documented in `.env.example`

**Details:**
- Uses `updated_at` as the retention anchor (reflects when the pass last changed status, not when it was created)
- Cross-tenant RLS bypass (same pattern as expiration cron)
- Cascade: `device_registrations` rows are deleted automatically via existing `ON DELETE CASCADE` FK
- `device_logs.passId` is nullable with no FK — log rows are unaffected (they have their own 30-day cleanup)
- Logs the number of purged passes

**Registration:** Add to `src/server.ts` plugin chain.

## 3. Manual Purge — Admin API

### 3a. Single-pass purge endpoint

**Endpoint:** `DELETE /admin/api/passes/:id/purge`

**File:** `src/routes/admin-api/passes.ts` (add new route)

**Behavior:**
- Fetches the pass by ID (scoped to current tenant via RLS)
- If pass status is `active`: return `409 Conflict` with message "Only expired or voided passes can be purged"
- If pass is `expired` or `voided`: hard-delete the row
- Returns `204 No Content` on success

**Auth:** Same JWT auth as existing admin API routes (tenant-scoped).

### 3b. Bulk purge endpoint

**Endpoint:** `POST /admin/api/passes/bulk-purge`

**File:** `src/routes/admin-api/passes.ts` (add new route)

**Request body:**
```json
{ "ids": ["uuid-1", "uuid-2", ...] }
```

**Behavior:**
- Max 25 IDs (same limit as existing bulk-void)
- Deletes all passes matching the IDs that have status `expired` or `voided` (tenant-scoped)
- Active passes in the list are silently skipped (not an error)
- Returns `{ purged: number, skipped: number }`

## 4. Manual Purge — Admin UI

### 4a. Pass detail page (`admin/src/routes/_tenant/passes.$passId.tsx`)

For passes with status `expired` or `voided`:
- Add a "Purge" button in the actions section, styled as destructive
- Separate from the existing "Delete" button (which voids)
- Confirmation dialog: "Permanently remove this pass record? This cannot be undone."
- On success: navigate back to passes list

For `active` passes: "Purge" button is not shown.

### 4b. Passes list page (`admin/src/routes/_tenant/passes.index.tsx`)

- Add "Purge" to the bulk actions dropdown
- Enabled only when **all** selected passes have status `expired` or `voided`
- Confirmation dialog with count: "Permanently remove N pass records? This cannot be undone."
- On success: refresh the list, show toast with purged/skipped counts

## 5. Config & Documentation Changes

### `src/config.ts`
- Add `PASS_PURGE_DAYS` to the schema: `{ type: 'number', default: 90 }`
- Add to `AppConfig` interface: `PASS_PURGE_DAYS: number`

### `.env.example`
```
# Days to retain expired/voided passes before auto-purge (0 = disabled, default: 90)
PASS_PURGE_DAYS=90
```

### `README.md`
- Add a "Scheduled Jobs" section documenting all cron jobs (existing + new)

### `CLAUDE.md`
- Create project-level CLAUDE.md with essential project context

## 6. Testing

### Unit tests
- `pass-expiration.ts`: mock DB, verify UPDATE query filters by `status = 'active'` and `valid_until <= NOW()`; verify pg-boss job is enqueued with Google object IDs from RETURNING clause
- `pass-purge.ts`: mock DB, verify DELETE query; verify disabled when `PASS_PURGE_DAYS = 0`
- `expire-google.worker.ts`: mock `walletPatch`, verify `pLimit(5)` concurrency, verify failures are logged but don't throw

### Integration tests (admin API)
- `DELETE /admin/api/passes/:id/purge` — 204 for voided pass, 204 for expired pass, 409 for active pass, 404 for missing
- `POST /admin/api/passes/bulk-purge` — purges eligible, skips active, respects 25-item limit

## 7. Out of Scope

- The tenant API (`DELETE /v1/passes/:id`) remains void-only; hard delete is admin-only
- No changes to Apple signer logic (Apple respects `expirationDate` set at creation time)
- No changes to the unique index definition (purging removes rows entirely)
- No per-tenant retention configuration (global only via env var)
