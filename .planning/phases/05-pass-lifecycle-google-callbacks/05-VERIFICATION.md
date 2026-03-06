---
phase: 05-pass-lifecycle-google-callbacks
verified: 2026-03-06T23:33:00Z
status: passed
score: 17/17 must-haves verified
re_verification: false
---

# Phase 5: Pass Lifecycle + Google Callbacks Verification Report

**Phase Goal:** Passes are living documents — they update on student devices when data changes, expire gracefully, and can be voided when students leave
**Verified:** 2026-03-06T23:33:00Z
**Status:** PASSED
**Re-verification:** No — initial verification

---

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | passes table has status, voided_at, google_installed_at, apple_downloaded_at, google_removed_at columns | VERIFIED | `0004_pass_lifecycle.sql` has all 5 ADD COLUMN statements; schema.ts lines 190-195 define all columns |
| 2 | Pass TypeScript type reflects the new lifecycle columns | VERIFIED | `Pass = typeof passes.$inferSelect` (schema.ts:272) — picks up all 5 new columns automatically |
| 3 | Apple .pkpass includes expirationDate from student.valid_until | VERIFIED | `pass.setExpirationDate(new Date(input.student.valid_until))` at apple.signer.ts:288 |
| 4 | Google GenericObject includes validTimeInterval.end.date | VERIFIED | `validTimeInterval: { end: { date: input.student.valid_until } }` at google.signer.ts:228-230 |
| 5 | PATCH /v1/passes/:id returns 200 with fresh links and status field | VERIFIED | passes.ts:171-183 wired to `updatePass()`; PassResponse.status field in pass.service.ts:73 |
| 6 | PATCH on voided pass returns 409 PASS_VOIDED | VERIFIED | pass.service.ts:538-540 guards with `throw new AppError('PASS_VOIDED', ..., 409)` |
| 7 | APNs push is called fire-and-forget after PATCH DB update | VERIFIED | pass.service.ts:587-622 — void IIFE outside withTenant transaction block |
| 8 | Google walletPatch with rebuilt textModulesData called for google-success passes | VERIFIED | pass.service.ts:556-584 — buildTextModulesForPatch() result passed to walletPatch() |
| 9 | DELETE /v1/passes/:id returns 204, sets status=voided | VERIFIED | passes.ts:188-198 calls voidPass(); pass.service.ts:697-702 sets status+voidedAt via withTenant |
| 10 | DELETE calls Google walletPatch state=INACTIVE fire-and-forget | VERIFIED | pass.service.ts:704-729 — void IIFE with `{ state: 'INACTIVE' }` payload |
| 11 | GET /v1/passes/:id response includes status field | VERIFIED | getPass() at pass.service.ts:449 returns `status: existing.status` in PassResponse |
| 12 | latest-pass returns 401 for voided passes before If-Modified-Since | VERIFIED | latest-pass.ts:51-53 checks `pass.status === 'voided'` before ifModifiedSince block (line 56) |
| 13 | HMAC download endpoint returns 410 for voided passes | VERIFIED | passes-download.ts:112-114 throws AppError('EXPIRED_LINK', ..., 410) on voided status |
| 14 | POST /google-wallet/v1/callbacks returns 400 for invalid/expired JWT | VERIFIED | callbacks.ts:214-224 returns 400 INVALID_SIGNATURE; lines 237-241 return 400 EXPIRED_CALLBACK |
| 15 | POST /google-wallet/v1/callbacks returns 200 for OBJECT_SAVE and sets google_installed_at | VERIFIED | callbacks.ts:254-259 — isNull() idempotent update with googleInstalledAt |
| 16 | POST /google-wallet/v1/callbacks returns 200 for OBJECT_DELETE and sets google_removed_at | VERIFIED | callbacks.ts:260-263 — sets googleRemovedAt on passes table |
| 17 | Callback endpoint registered in app.ts on /google-wallet/v1/callbacks path | VERIFIED | app.ts line 19 imports, line 118 registers googleCallbackRoutesPlugin |

**Score:** 17/17 truths verified

---

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `src/db/migrations/0004_pass_lifecycle.sql` | ALTER TABLE with 5 lifecycle columns + status index | VERIFIED | All 5 ADD COLUMN statements present; partial index on status |
| `src/db/schema.ts` | Drizzle passes table with lifecycle columns | VERIFIED | Lines 190-195: status, voidedAt, googleInstalledAt, appleDownloadedAt, googleRemovedAt |
| `src/lib/signers/apple.signer.ts` | setExpirationDate() call with student.valid_until | VERIFIED | Line 288: `pass.setExpirationDate(new Date(input.student.valid_until))` |
| `src/lib/signers/google.signer.ts` | validTimeInterval + walletPatch export + callbackOptions | VERIFIED | Lines 149-161: `export async function walletPatch`; lines 228-230: validTimeInterval; lines 172-175: callbackOptions.url at class creation |
| `src/services/pass.service.ts` | updatePass() and voidPass() exported | VERIFIED | Line 13 imports walletPatch; line 516 exports updatePass; line 671 exports voidPass; PassResponse.status at line 73 |
| `src/routes/v1/passes.ts` | PATCH and DELETE handlers | VERIFIED | Lines 171-183 PATCH handler; lines 188-198 DELETE handler; imports updatePass+voidPass at line 3 |
| `src/routes/apple-wallet/v1/latest-pass.ts` | 401 check for voided passes before If-Modified-Since | VERIFIED | Lines 50-53: voided guard precedes If-Modified-Since block at line 56 |
| `src/routes/v1/passes-download.ts` | 410 for voided passes + apple_downloaded_at tracking | VERIFIED | Lines 112-114: voided guard; lines 180-188: apple_downloaded_at fire-and-forget |
| `src/routes/google-wallet/v1/callbacks.ts` | ECv2SigningOnly route + googleCallbackRoutesPlugin export | VERIFIED | Full ECv2 two-step verification implemented; exported at line 275 |
| `src/app.ts` | googleCallbackRoutesPlugin registered | VERIFIED | Import line 19; registration line 118 |

---

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| `src/db/schema.ts` | `0004_pass_lifecycle.sql` | Drizzle columns mirror SQL exactly | VERIFIED | All 5 column names match between migration SQL and schema.ts |
| `apple.signer.ts` | student.valid_until | `setExpirationDate(new Date(input.student.valid_until))` | VERIFIED | Line 288 — uses method, not constructor prop (correct per passkit-generator API) |
| `google.signer.ts` | student.valid_until | `validTimeInterval.end.date` in genericObject | VERIFIED | Lines 228-230 in createGooglePass |
| `passes.ts` | `pass.service.ts` | `import { updatePass, voidPass }` | VERIFIED | Line 3 of passes.ts |
| `pass.service.ts` | `apns.service.ts` | `apnsService.sendPassUpdatesToAllDevices()` | VERIFIED | Line 609 — called in fire-and-forget IIFE outside withTenant |
| `pass.service.ts` | `google.signer.ts` | `walletPatch()` called with rebuilt textModulesData | VERIFIED | Line 574 (updatePass); line 719 (voidPass) |
| `latest-pass.ts` | pass.status | `if (pass.status === 'voided') return 401` | VERIFIED | Line 51-53 — guard precedes If-Modified-Since |
| `callbacks.ts` | passes table | `UPDATE passes SET google_installed_at/google_removed_at` | VERIFIED | Lines 255-263 — Drizzle update with isNull() guard for SAVE |
| `callbacks.ts` | pay.google.com/gp/m/issuer/keys | `fetch(GOOGLE_KEYS_URL)` for ECv2 root key fetch | VERIFIED | Line 58 in getRootKeys(); module-level cache with 1-hour TTL |

---

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|-------------|-------------|--------|----------|
| LIFE-02 | 05-02 | Pass data updatable via single API call on both platforms | SATISFIED | updatePass() calls walletPatch (Google) + APNs push (Apple) fire-and-forget after DB update |
| LIFE-03 | 05-02 | Apple pass updates trigger APNs push → device query → fetch | SATISFIED | apnsService.sendPassUpdatesToAllDevices() called fire-and-forget at pass.service.ts:609 |
| LIFE-04 | 05-02 | Google pass updates use PATCH on PassObject via REST | SATISFIED | walletPatch() called with rebuilt textModulesData at pass.service.ts:574 |
| LIFE-05 | 05-02 | Passes can be voided — DB marked, Apple 401 on device fetch, Google INACTIVE | SATISFIED | voidPass() sets status=voided; latest-pass.ts returns 401; walletPatch state=INACTIVE fire-and-forget |
| LIFE-06 | 05-01 | Pass status tracked through lifecycle states | SATISFIED | status column with 'active'/'voided'/'expired' types in schema; PassResponse.status in all response paths |
| LIFE-07 | 05-01 | Pass expiration handled — expirationDate (Apple) and validTimeInterval (Google) | SATISFIED | setExpirationDate() in apple.signer.ts:288; validTimeInterval in google.signer.ts:228-230 |
| GCALL-01 | 05-03 | Callback endpoint receives Google Wallet save/delete events with ECv2SigningOnly auth | SATISFIED | Full two-step ECDSA verification in callbacks.ts:104-160; 400 on invalid/expired |
| GCALL-02 | 05-03 | Lifecycle events update pass status in database | SATISFIED | OBJECT_SAVE sets google_installed_at (idempotent); OBJECT_DELETE sets google_removed_at |

No orphaned requirements — all 8 phase-5 requirements claimed by plans and verified in implementation.

---

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| `pass.service.ts` | 525-529 | Complex cast chain `(tx as Parameters<...> extends ...)` for withTenant return | Info | Ugly but functional — TypeScript type gymnastics to work around withTenant generic constraints; tests pass green |
| `pass.service.ts` | 549-553 | Same complex cast pattern in update call | Info | Same as above — no functional impact |
| `pass.service.ts` | 679-683 | Same complex cast pattern in voidPass load | Info | Same as above |

No blocker or warning-level anti-patterns found. The cast patterns are a side-effect of withTenant's generic signature not being narrowed; they do not affect runtime correctness as confirmed by 258 passing tests.

---

### Test Suite Status

| Test File | Tests | Status |
|-----------|-------|--------|
| `src/services/pass.service.test.ts` | 6 | PASSED (real mocked unit tests — updatePass, voidPass guards) |
| `src/routes/v1/passes.test.ts` | present | PASSED |
| `src/routes/google-wallet/v1/callbacks.test.ts` | 8 | PASSED (real EC key generation, actual verification logic) |
| `src/lib/signers/google.signer.test.ts` | present | PASSED (walletPatch + validTimeInterval) |
| `src/lib/signers/apple.signer.test.ts` | 1 | PASSED (setExpirationDate) |
| Full suite | 258/258 | ALL GREEN |

TypeScript: Clean on all Phase 5 files. Pre-existing errors in `src/lib/renderers/google.renderer.test.ts` (2 type assertion errors) are unrelated to Phase 5 and were present before this phase.

---

### Human Verification Required

None. All Phase 5 requirements are verifiable programmatically:
- DB schema: verified by reading schema.ts
- Route handlers: verified by reading source + grep for key patterns
- Service logic: verified by reading pass.service.ts + test mocks
- Test coverage: verified by running full Vitest suite (258/258 green)
- Wiring: verified by import chains and function call presence

The one item that could benefit from live testing is the actual ECv2SigningOnly verification against Google's real key endpoint — however, the test suite constructs genuine EC key pairs and exercises the full verification code path with real cryptographic operations, making this a strong programmatic guarantee.

---

### Summary

Phase 5 goal is fully achieved. All 17 observable truths verified against actual code. All 8 requirement IDs (LIFE-02 through LIFE-07, GCALL-01, GCALL-02) satisfied with implementation evidence. The full test suite runs green at 258/258 across 24 test files.

Key implementation highlights:
- **setExpirationDate() method** (not constructor prop) correctly used for Apple expiration — passkit-generator API constraint handled
- **Fire-and-forget pattern** correctly applied: both APNs and Google API calls occur outside withTenant transactions
- **ECv2SigningOnly verification** is a real two-step ECDSA implementation, not a stub — root key caching, SPKI envelope handling, and both verification steps are present
- **Idempotent OBJECT_SAVE** update uses `isNull(passes.googleInstalledAt)` WHERE clause
- **voidPass idempotency**: already-voided passes return early without error

---

_Verified: 2026-03-06T23:33:00Z_
_Verifier: Claude (gsd-verifier)_
