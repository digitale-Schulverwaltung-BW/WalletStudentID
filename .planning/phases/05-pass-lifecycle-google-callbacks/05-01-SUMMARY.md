---
phase: 05-pass-lifecycle-google-callbacks
plan: "01"
subsystem: schema, signers, test-scaffolds
tags: [lifecycle, schema-migration, apple-signer, google-signer, tdd-wave0]
dependency_graph:
  requires: []
  provides:
    - passes table lifecycle columns (status, voided_at, google_installed_at, apple_downloaded_at, google_removed_at)
    - Pass TypeScript type with lifecycle fields
    - expirationDate in Apple pkpass via setExpirationDate()
    - validTimeInterval in Google GenericObject
    - walletPatch() exported from google.signer.ts
    - callbackOptions.url set at Google class creation
    - Wave 0 test scaffolds for all Phase 5 behaviors
  affects:
    - src/db/schema.ts (Pass type updated)
    - src/lib/signers/apple.signer.ts
    - src/lib/signers/google.signer.ts
tech_stack:
  added: []
  patterns:
    - passkit-generator setExpirationDate() method (not constructor prop — expirationDate is in PassMethodsProps, excluded from OverridablePassProps)
    - Google Wallet callbackOptions.url set at class creation time (RESEARCH.md Pitfall 3)
key_files:
  created:
    - src/db/migrations/0004_pass_lifecycle.sql
    - src/lib/signers/apple.signer.test.ts
    - src/lib/signers/google.signer.test.ts
    - src/services/pass.service.test.ts
    - src/routes/v1/passes.test.ts
    - src/routes/google-wallet/v1/callbacks.test.ts
  modified:
    - src/db/schema.ts
    - src/lib/signers/apple.signer.ts
    - src/lib/signers/google.signer.ts
    - src/routes/apple-wallet/v1/latest-pass.test.ts
decisions:
  - "Use setExpirationDate(date) method on PKPass instance rather than constructor prop — passkit-generator excludes expirationDate from OverridablePassProps (it is in PassMethodsProps, set via dedicated methods)"
  - "walletPatch exported (not internal) so pass.service.ts can call it for LIFE-04 Google object state updates"
  - "google_removed_at column added per RESEARCH.md recommendation for OBJECT_DELETE tracking"
metrics:
  duration: "3 min"
  completed_date: "2026-03-06"
  tasks_completed: 3
  files_changed: 10
---

# Phase 5 Plan 01: Schema Lifecycle Columns + Signer Expiration + Wave 0 Test Scaffolds Summary

**One-liner:** Drizzle schema + SQL migration adds 5 lifecycle columns, both signers gain expiration wiring (setExpirationDate/validTimeInterval), walletPatch exported, callbackOptions set at Google class creation, and 14 Wave 0 failing test stubs scaffold all Phase 5 behaviors.

## Tasks Completed

| Task | Name | Commit | Key Files |
|------|------|--------|-----------|
| 1 | Schema migration + Drizzle type update | d7b0974 | 0004_pass_lifecycle.sql, schema.ts |
| 2 | Wire expiration into signers + walletPatch + callbackOptions | 5cef714 | apple.signer.ts, google.signer.ts |
| 3 | Wave 0 test scaffolds | 3c5e07e | 6 test files created/modified |

## Decisions Made

1. **setExpirationDate() method, not constructor prop** — `expirationDate` is excluded from `OverridablePassProps` in passkit-generator (it lives in `PassMethodsProps` which maps to dedicated setter methods). The fix: call `pass.setExpirationDate(new Date(input.student.valid_until))` after construction, alongside `setBarcodes()`.

2. **walletPatch exported** — Made a named export rather than internal-only, so `pass.service.ts` can import it directly for LIFE-04 Google object state patch operations.

3. **google_removed_at column added** — Per RESEARCH.md recommendation for tracking `OBJECT_DELETE` callback events from Google Wallet (Phase 5 callback handler will set this timestamp).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] expirationDate cannot be set via PKPass constructor third arg**
- **Found during:** Task 2
- **Issue:** `OverridablePassProps` (constructor's third arg type) excludes `expirationDate` — it is in `PassMethodsProps` which are only settable via dedicated PKPass methods. TypeScript error TS2353.
- **Fix:** Use `pass.setExpirationDate(new Date(input.student.valid_until))` after construction (same pattern as `setBarcodes`).
- **Files modified:** src/lib/signers/apple.signer.ts
- **Commit:** 5cef714

## Verification

- `npx tsc --noEmit` passes clean (only pre-existing google.renderer.test.ts errors, unrelated to this plan)
- `src/db/migrations/0004_pass_lifecycle.sql` exists with all 5 columns + index
- Pass type infers status, voidedAt, googleInstalledAt, appleDownloadedAt, googleRemovedAt
- `walletPatch` exported from google.signer.ts
- `GoogleSignerInput` has `callbackUrl?: string`
- `ensureGoogleClass` sets `callbackOptions.url`
- `createGooglePass` includes `validTimeInterval.end.date`
- `generateApplePkpass` calls `setExpirationDate()` with valid_until Date
- All 4 new test scaffold files exist; 14 stubs fail with "not implemented"

## Self-Check: PASSED

All key files verified present. All commits verified in git history.
