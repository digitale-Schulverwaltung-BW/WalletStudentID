---
phase: 03-dual-platform-pass-generation
plan: "03"
subsystem: api
tags: [googleapis, google-wallet, jwt, jsonwebtoken, rs256, google-auth-library, walletobjects]

# Dependency graph
requires:
  - phase: 03-01
    provides: googleapis and jsonwebtoken packages installed
  - phase: 02-theme-system
    provides: ThemeConfig type, positions.secondary/auxiliary/back structure, StudentFieldName type
  - phase: 01-foundation
    provides: AppError class (GOOGLE_WALLET_FAILED error re-thrown)

provides:
  - Google Wallet GenericClass ensure-exists (GET-before-insert) function
  - Google Wallet GenericObject creation with canonical textModulesData ordering
  - RS256 JWT save link generation referencing object by ID only (< 1800 chars)
  - createGooglePass() async function: accepts credentials + student data, returns objectId + saveUrl
  - GoogleSignerInput and GoogleSignerOutput types

affects:
  - 03-04-pass-service (calls createGooglePass(), stores objectId in passes.google_object_id)
  - 03-05-pass-routes (indirectly via pass service)

# Tech tracking
tech-stack:
  added: []
  patterns:
    - GET-before-insert class creation (GoogleAuth + walletobjects.genericclass.get → 404 → insert)
    - RS256 JWT signed locally with service account private key (no Google API call for JWT generation)
    - Canonical textModulesData order via explicit loops (secondary → auxiliary → back) never Object.entries()
    - 409 AlreadyExists handling on genericobject.insert for idempotency at object level
    - Type-safe resolveValue switch over StudentFieldName exhaustiveness-checked by TypeScript

key-files:
  created:
    - src/lib/signers/google.signer.ts
  modified: []

key-decisions:
  - "as any cast on GoogleAuth for walletobjects client: googleapis TypeScript types distinguish GoogleAuth<JSONClient> from GoogleAuth<AuthClient> but the runtime behavior is identical; cast avoids fragile cross-package generic variance without changing behavior"

patterns-established:
  - "Google Wallet signer pattern: authenticate once per call (stateless), ensure class, insert object, sign JWT — no state held between calls"
  - "Error boundary pattern: catch all Google API errors and re-throw as AppError(GOOGLE_WALLET_FAILED, 502) so pass service Promise.allSettled isolates the Google branch"

requirements-completed: [PASS-02, PASS-08, PASS-09]

# Metrics
duration: 3min
completed: 2026-03-04
---

# Phase 3 Plan 03: Google Wallet Signer Summary

**googleapis walletobjects v1 signer with GET-before-insert class creation, canonical textModulesData ordering, and RS256 JWT save link referencing object by ID only (Pitfall 4 compliance)**

## Performance

- **Duration:** 3 min
- **Started:** 2026-03-04T06:35:00Z
- **Completed:** 2026-03-04T06:38:00Z
- **Tasks:** 1
- **Files modified:** 1

## Accomplishments

- Implemented `createGooglePass()` as a pure async function with no database calls and no side effects beyond Google Wallet REST API requests
- Enforced correct wallet_object.issuer auth scope (not cloud-platform — Pitfall 7) via GoogleAuth scopes array
- Implemented GET-before-insert ensureGoogleClass() pattern: tries genericclass.get first, creates only on 404 (Pitfall 3)
- Deterministic IDs: classId `{issuerId}.{tenantId}.{themeId}` (PASS-08), objectId `{issuerId}.{tenantId}_{passUuid}` (PASS-09)
- RS256 JWT payload uses `{ id: objectId }` reference-only (not full body), keeping JWT under 1800-char browser safe limit (Pitfall 4)
- buildTextModules helper uses explicit loops over secondary/auxiliary/back — never Object.entries() — guaranteeing canonical render order (Phase 2 decision)

## Task Commits

Each task was committed atomically:

1. **Task 1: Google Wallet signer — class, object, and save link** - `41aae92` (feat)

## Files Created/Modified

- `src/lib/signers/google.signer.ts` - Google Wallet signer: GoogleSignerInput/Output types, createGooglePass() entry point, ensureGoogleClass() GET-before-insert helper, buildTextModules() canonical order helper, 409 idempotency guard on object insert, AppError re-throw boundary

## Decisions Made

- **as any cast on GoogleAuth for walletobjects client:** The googleapis and google-auth-library packages have a TypeScript type variance issue where `GoogleAuth<JSONClient>` is not assignable to `GoogleAuth<AuthClient>` due to private class members. At runtime the types are compatible. Used an `as any` cast (suppressed with eslint-disable comment) rather than importing internal types, which would create a fragile coupling to googleapis internals.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Fixed GoogleAuth generic type incompatibility with walletobjects client**
- **Found during:** Task 1 (TypeScript compilation)
- **Issue:** `new GoogleAuth({ credentials, scopes })` returns `GoogleAuth<JSONClient>` which TypeScript rejects as a parameter to `google.walletobjects({ version: 'v1', auth })` because `GoogleAuth<JSONClient>` is not assignable to `GoogleAuth<AuthClient>`. TypeScript error TS2769.
- **Fix:** Added `as any` cast on the auth parameter with an eslint-disable comment: `auth: auth as any`. Runtime behavior is unchanged — GoogleAuth works correctly for walletobjects at runtime.
- **Files modified:** `src/lib/signers/google.signer.ts`
- **Verification:** `npx tsc --noEmit` exits zero after fix
- **Committed in:** `41aae92` (Task 1 commit)

---

**Total deviations:** 1 auto-fixed (1 type bug)
**Impact on plan:** The fix is narrowly scoped to the googleapis auth type incompatibility — a known cross-package TypeScript issue documented in googleapis issues. No scope creep.

## Issues Encountered

None beyond the TypeScript generic variance issue (documented above as auto-fixed deviation).

## User Setup Required

None - this module is a pure async function. Callers (Pass Service, Plan 04) provide `serviceAccountEmail`, `serviceAccountPrivateKey`, and `issuerId` from decrypted tenant credentials and the `GOOGLE_WALLET_ISSUER_ID` environment variable.

## Next Phase Readiness

- Apple signer (Plan 02) can proceed in parallel — no dependencies on this module
- Pass service (Plan 04) can call `createGooglePass()` directly: pass credentials + student data → receive `objectId` and `saveUrl`
- `objectId` format is `{issuerId}.{tenantId}_{passUuid}` — matches the `google_object_id TEXT` column in the passes table schema (03-01)
- Google blocker resolved: Generic pass type schema and field names verified against current API (textModulesData, genericclass, genericobject endpoints confirmed)

## Self-Check: PASSED

- src/lib/signers/google.signer.ts: FOUND
- 03-03-SUMMARY.md: FOUND
- commit 41aae92 (Task 1): FOUND
- tsc --noEmit: PASS

---
*Phase: 03-dual-platform-pass-generation*
*Completed: 2026-03-04*
