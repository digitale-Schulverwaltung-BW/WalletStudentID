---
phase: 05-pass-lifecycle-google-callbacks
plan: "03"
subsystem: google-wallet-callbacks
tags: [google-wallet, callbacks, ecdsa, ecv2signingonly, lifecycle, tdd]
dependency_graph:
  requires:
    - 05-01 (passes table lifecycle columns google_installed_at, google_removed_at)
  provides:
    - POST /google-wallet/v1/callbacks with ECv2SigningOnly verification
    - googleCallbackRoutesPlugin registered in app.ts
  affects:
    - src/app.ts (googleCallbackRoutesPlugin added)
tech_stack:
  added: []
  patterns:
    - ECv2SigningOnly two-step ECDSA verification using node:crypto createVerify
    - Module-level root key cache with 1-hour TTL (avoids hammering pay.google.com/gp/m/issuer/keys)
    - Raw EC point (65 bytes) to SPKI envelope wrapping for secp256r1/prime256v1 keys
    - Idempotent DB update via Drizzle isNull() WHERE clause for OBJECT_SAVE deduplication
    - TDD with real prime256v1 key pair generation per test (no mocked signatures)
key_files:
  created:
    - src/routes/google-wallet/v1/callbacks.ts
  modified:
    - src/routes/google-wallet/v1/callbacks.test.ts
    - src/app.ts
decisions:
  - "Module-level key cache reset exposed as _resetKeyCache() for test isolation — each test generates a fresh EC key pair so the cache must be cleared between tests to avoid stale root key rejection"
  - "Tests use real ECDSA signing with crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' }) — no pre-baked test vectors; this exercises the actual verification logic end-to-end"
  - "SPKI envelope wrapping handled in toSpkiDer() — secp256r1 SPKI header concatenated with 65-byte raw EC point when needed (Google API may return either format)"
metrics:
  duration: "5 min"
  completed_date: "2026-03-06"
  tasks_completed: 2
  files_changed: 3
---

# Phase 5 Plan 03: Google Wallet Callback Endpoint Summary

**One-liner:** POST /google-wallet/v1/callbacks implements ECv2SigningOnly two-step ECDSA verification with module-level root key caching, handling OBJECT_SAVE (sets google_installed_at idempotently) and OBJECT_DELETE (sets google_removed_at), registered in app.ts on a stable version-free path.

## Tasks Completed

| Task | Name | Commit | Key Files |
|------|------|--------|-----------|
| 1 | Google callback route with ECv2SigningOnly verification | d85290d | src/routes/google-wallet/v1/callbacks.ts, callbacks.test.ts |
| 2 | Register Google callback route in app.ts | 13c7aed | src/app.ts |

## Decisions Made

1. **_resetKeyCache() exported for test isolation** — The module-level root key cache persists across tests in the same process. Each test generates a fresh EC key pair and mocks `fetch` to return that test's specific root key. Without cache reset, test 2+ would try to verify against test 1's cached key and fail with `INVALID_SIGNATURE`. Exporting `_resetKeyCache()` and calling it in `beforeEach` solves this cleanly.

2. **Real ECDSA signing in tests** — Tests use `crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' })` and `createSign('SHA256')` to build genuine ECv2SigningOnly payloads. This directly exercises the verification logic rather than relying on mocked outcomes — a stronger test strategy.

3. **SPKI wrapping for raw EC points** — Google's key endpoint may return either 65-byte raw uncompressed EC points (04||x||y format) or 91-byte SPKI-wrapped keys. The `toSpkiDer()` helper distinguishes by byte count and wraps raw points with the secp256r1 SPKI header before passing to `crypto.createPublicKey`.

## Deviations from Plan

None — plan executed exactly as written.

## Verification

- `npx vitest run src/routes/google-wallet/v1/callbacks.test.ts` — 8/8 tests pass
- `npx tsc --noEmit` — no errors in callbacks.ts or callbacks.test.ts (pre-existing Wave 0 errors in unrelated files unchanged)
- `googleCallbackRoutesPlugin` exported from callbacks.ts
- POST /google-wallet/v1/callbacks registered in app.ts without /v1 prefix
- 400 returned for invalid ECv2SigningOnly signature
- 400 returned for expired callback (expTimeMillis in past)
- 200 returned for valid OBJECT_SAVE; google_installed_at set via isNull() WHERE (idempotent)
- 200 returned for valid OBJECT_DELETE; google_removed_at set in DB
- GOOGLE_WALLET_ISSUER_ID already present in fastify.config (from prior plan)

## Self-Check: PASSED

All key files verified present. All commits verified in git history.
