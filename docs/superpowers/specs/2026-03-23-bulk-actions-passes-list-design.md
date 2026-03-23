# Bulk Actions on Passes List

**Date:** 2026-03-23
**Status:** Approved

## Summary

Add multi-select checkboxes to the tenant admin passes list with bulk "Push to Devices" and "Void Selected" actions. Selection is scoped to the current page (max 25 rows). Both actions require confirmation before executing.

## Prerequisites

- Install shadcn/ui Checkbox component: `npx shadcn@latest add checkbox` (not currently in the component library)

## Frontend Changes

**File:** `admin/src/routes/_tenant/passes.index.tsx`

### Selection State

- `selectedIds: Set<string>` — tracks selected pass IDs on the current page
- Cleared on any page/filter/sort/search change (via `useEffect` watching individual search params: `page`, `sort`, `dir`, `status`, `q`, `themeId`)
- Header checkbox: checked when all page passes are selected, indeterminate when partial selection
- Row checkbox: `onClick` calls `stopPropagation` so the row click still navigates to the detail page
- Selected rows receive a `bg-blue-50` highlight class

### Floating Bulk Action Bar

- Renders when `selectedIds.size > 0`
- Sticky bottom position, dark background (`bg-slate-800`), rounded corners, subtle shadow
- Left side: "**N** passes selected" count
- Right side: two buttons:
  - **Push to Devices** (blue, `bg-blue-500`)
  - **Void Selected** (red, `bg-red-500`)
- Both buttons disabled while either mutation is in-flight
- Both buttons open a confirmation `Dialog` showing the count before executing

### Confirmation Dialogs

- **Push:** "Push N passes to devices? This will trigger a refresh on all installed passes."
- **Void:** "Void N passes? This action cannot be undone."
- On success: toast with result ("Pushed 12 passes" or "Voided 12 passes, 1 failed"), clear selection, refetch list
- On error: toast with error message, keep selection

### Mutations

- `bulkPushMutation` — calls `POST /admin/api/passes/bulk-push` with `{ ids: string[] }`
- `bulkVoidMutation` — calls `POST /admin/api/passes/bulk-void` with `{ ids: string[] }`
- Both invalidate the passes query key on success
- Response type: `interface BulkActionResponse { succeeded: number; failed: number }`

## Backend Changes

**File:** `src/routes/admin-api/passes.ts`

### `POST /admin/api/passes/bulk-void`

- **Body schema:** `{ ids: string[] }` (required, minItems 1, maxItems 25)
- **Auth:** tenant admin session (existing `adminSession` middleware)
- Iterates over IDs, calling existing `voidPass(db, id, tenantId, config)` for each
- Catches per-pass errors (e.g., not found) without aborting the batch
- Already-voided passes: `voidPass` is idempotent (returns without error), counted as `succeeded`
- **Response:** `{ succeeded: number, failed: number }`

### `POST /admin/api/passes/bulk-push`

- **Body schema:** `{ ids: string[] }` (required, minItems 1, maxItems 25)
- **Auth:** tenant admin session
- For each pass ID:
  1. Load pass record (verify tenant ownership)
  2. Guard: skip if `pass.status === 'voided'` (count as failed)
  3. If `appleStatus === 'success'`: send APNs silent push
  4. If `googleStatus === 'success'` and `googleObjectId` exists: send Google wallet patch with rebuilt `textModulesData` from current theme
  5. If neither platform has success status: count as succeeded (nothing to push, no error)
  6. Set `updatedAt = now()` only after successful push (not before, to avoid false audit trail on failure)
- Catches per-pass errors without aborting the batch
- **Response:** `{ succeeded: number, failed: number }`

### Implementation Note: `pushPassToDevices` helper

The push logic for a single pass (APNs + Google patch) already exists in `pass.service.ts` `updatePass`. Rather than duplicating it, extract the push-only logic into a helper function (e.g., `pushPassToDevices`) that both `updatePass` and `bulk-push` can call. This helper:

- Accepts `(db, pass, tenantId, config, themeConfig)` — the loaded pass record and pre-loaded theme config
- Guards against voided passes (throws or returns early)
- Sends APNs push if apple-success
- Sends Google patch if google-success (using the provided `themeConfig` to rebuild textModulesData)
- Touches `updatedAt` only after successful push
- Does NOT modify student data

The caller (bulk-push endpoint) should group passes by `themeId` and load each theme once, passing the config into the helper. This avoids redundant DB queries (25 passes with 2 themes = 2 theme loads, not 25).

## Scope Boundaries

- Selection is limited to the current page (max 25 passes)
- No "select all matching filters" — future enhancement via adjustable page size dropdown
- No progress indicator for bulk operations — the 25-pass limit keeps response times short
