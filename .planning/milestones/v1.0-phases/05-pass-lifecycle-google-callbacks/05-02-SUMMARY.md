---
phase: 05-pass-lifecycle-google-callbacks
plan: "02"
subsystem: pass-lifecycle
tags: [updatePass, voidPass, PATCH, DELETE, voided-guard, fire-and-forget, APNs, google-wallet]
dependency_graph:
  requires:
    - "05-01: lifecycle DB columns, walletPatch export, Wave 0 scaffolds"
  provides:
    - "updatePass() and voidPass() exported from pass.service.ts"
    - "PATCH /v1/passes/:id and DELETE /v1/passes/:id route handlers"
    - "Voided pass guard in latest-pass.ts (401) and passes-download.ts (410)"
    - "apple_downloaded_at recorded on first HMAC download"
  affects:
    - "src/services/pass.service.ts"
    - "src/routes/v1/passes.ts"
    - "src/routes/apple-wallet/v1/latest-pass.ts"
    - "src/routes/v1/passes-download.ts"
tech_stack:
  added: []
  patterns:
    - "fire-and-forget (void IIFE) for APNs and Google API calls outside withTenant transaction"
    - "TDD red-green cycle per task"
key_files:
  created: []
  modified:
    - "src/services/pass.service.ts"
    - "src/services/pass.service.test.ts"
    - "src/routes/v1/passes.ts"
    - "src/routes/v1/passes.test.ts"
    - "src/routes/apple-wallet/v1/latest-pass.ts"
    - "src/routes/apple-wallet/v1/latest-pass.test.ts"
    - "src/routes/v1/passes-download.ts"
    - "src/lib/signers/apple.signer.test.ts"
    - "src/lib/signers/google.signer.test.ts"
decisions:
  - "buildTextModulesForPatch mirrors buildTextModules in google.signer.ts with explicit canonical order (secondary→auxiliary→back) — no shared import to avoid coupling"
  - "JWT imported at module level in pass.service.ts (not dynamic import) to allow vi.mock hoisting in tests"
  - "voidPass is idempotent — already-voided passes return early without error (safe for retries)"
  - "APNs p8Key decoded from stored base64: decryptFromDb returns the base64 string, Buffer.from(str, 'base64') gets raw key bytes"
  - "apple_downloaded_at recorded fire-and-forget with WHERE apple_downloaded_at IS NULL guard for idempotent first-download tracking"
metrics:
  duration: "13 min"
  completed_date: "2026-03-06"
  tasks_completed: 2
  files_modified: 9
---

# Phase 05 Plan 02: Pass Lifecycle — PATCH, DELETE, and Voided Guards Summary

Implemented PATCH and DELETE pass endpoints with full lifecycle semantics — updates both platforms, voids gracefully, and guards voided passes at all read endpoints.

## What Was Built

**updatePass (pass.service.ts):** Loads the pass, guards voided status (throws AppError PASS_VOIDED 409), updates `studentData` in DB, then fires-and-forgets: Google `walletPatch` with rebuilt complete `textModulesData`, and APNs `sendPassUpdatesToAllDevices`. Returns `PassResponse` with fresh HMAC link, fresh Google JWT save link, and `status: 'active'`.

**voidPass (pass.service.ts):** Loads the pass, early-returns if already voided (idempotent), sets `status='voided'` + `voidedAt=now` in DB via `withTenant`, then fires-and-forgets Google `walletPatch` with `{ state: 'INACTIVE' }`.

**PassResponse.status:** Added `status: 'active' | 'voided' | 'expired'` to the `PassResponse` interface. All three response paths (createPass, getPass, updatePass) now include the field.

**PATCH /v1/passes/:id (passes.ts):** Validates `{ student: {...} }` body with same schema as POST's student object. Calls `updatePass()`. Returns 200 with `PassResponse`.

**DELETE /v1/passes/:id (passes.ts):** Calls `voidPass()`. Returns 204 No Content.

**Voided guard in latest-pass.ts:** After `verifyApplePassToken` succeeds, checks `pass.status === 'voided'` before the `If-Modified-Since` block — returns 401 immediately.

**Voided guard in passes-download.ts:** After loading the pass record, checks `pass.status === 'voided'` — throws `AppError('EXPIRED_LINK', ..., 410)`. Also records `appleDownloadedAt` fire-and-forget on first download.

**Wave 0 stubs replaced:** `apple.signer.test.ts` (LIFE-07 expirationDate) and `google.signer.test.ts` (LIFE-04 walletPatch + LIFE-07 validTimeInterval) replaced with real passing tests.

## Verification

- Full Vitest suite: 258/258 tests pass (24 test files)
- TypeScript: clean (only pre-existing errors in google.renderer.test.ts remain)
- `updatePass` and `voidPass` exported from pass.service.ts
- PATCH /v1/passes/:id and DELETE /v1/passes/:id routes registered
- `pass.status === 'voided'` guard in latest-pass.ts before If-Modified-Since
- `apple_downloaded_at` recorded in passes-download.ts

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing stubs] Replaced Wave 0 test stubs in apple.signer.test.ts and google.signer.test.ts**
- **Found during:** Task 2 verification (full suite run)
- **Issue:** Three `expect.fail('not implemented')` stubs from Plan 05-01 caused full suite failures: LIFE-07 in apple.signer.test.ts, LIFE-04 and LIFE-07 in google.signer.test.ts
- **Fix:** Implemented real unit tests with proper module mocks (node-forge PKPass mock with getBags, fetch mock for walletPatch)
- **Files modified:** src/lib/signers/apple.signer.test.ts, src/lib/signers/google.signer.test.ts
- **Commits:** 1d7fba8, 81e571d

**2. [Rule 3 - Blocking] JWT dynamic import blocked vi.mock hoisting in test**
- **Found during:** Task 1 GREEN phase
- **Issue:** `await import('google-auth-library')` inside fire-and-forget prevented Vitest from intercepting JWT constructor via `vi.mock` — `JWT` was not a constructor error
- **Fix:** Changed to top-level `import { JWT } from 'google-auth-library'` at module level; updated test mock to use a class instead of `vi.fn().mockImplementation()`
- **Files modified:** src/services/pass.service.ts, src/services/pass.service.test.ts

## Self-Check: PASSED

- src/services/pass.service.ts: FOUND
- src/routes/v1/passes.ts: FOUND
- src/routes/apple-wallet/v1/latest-pass.ts: FOUND
- src/routes/v1/passes-download.ts: FOUND
- Commits e0f73fa, ddd022e, fcee0a4, 1d7fba8, 81e571d: all exist in git log
