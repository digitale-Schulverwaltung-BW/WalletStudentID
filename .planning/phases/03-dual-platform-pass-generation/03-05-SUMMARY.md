---
phase: 03-dual-platform-pass-generation
plan: "05"
subsystem: api-routes
tags: [apple-wallet, pkpass, hmac, on-demand-generation, download-endpoint]

dependency_graph:
  requires:
    - 03-01 (passes DB schema, StudentData type, HMAC link-tokens module)
    - 03-02 (Apple signer: generateApplePkpass)
    - 03-04 (pass service: stored student snapshot, authToken in StudentData)
    - 01-04 (credential encryption: decryptFromDb)
  provides:
    - src/routes/v1/passes-download.ts (GET /v1/passes/:id/apple.pkpass)
  affects:
    - Phase 4 (Apple callbacks use same HMAC token pattern)
    - src/app.ts (passDownloadRoutesPlugin registered)
    - src/plugins/admin-auth.ts (apple.pkpass URL exclusion)

tech-stack:
  added: []
  patterns:
    - HMAC token as self-contained auth for public download endpoints (no API key required)
    - On-demand .pkpass regeneration from stored student snapshot (PASS-07 — no PII at rest in files)
    - Admin-auth URL exclusion for public endpoints that use their own auth mechanism

key-files:
  created:
    - src/routes/v1/passes-download.ts
  modified:
    - src/app.ts
    - src/plugins/admin-auth.ts

key-decisions:
  - "HMAC token is the sole auth mechanism for the download endpoint — no tenantAuth required; token encodes passId and expiry so no Authorization header is needed from Apple Wallet"
  - "Invalid and expired tokens both return 410 EXPIRED_LINK (not 401/403) — consistent with Apple's expectation that expired links are gone, not unauthorized"
  - "admin-auth exclusion added for /apple.pkpass URLs — Apple Wallet fetches without Authorization header, same pattern as /v1/themes public read"

patterns-established:
  - "HMAC-token-only routes: register without tenantAuth, add URL exclusion to admin-auth.ts"
  - "On-demand binary generation: load snapshot from DB, regenerate, stream with Content-Type header"

requirements-completed: [PASS-07]

duration: ~5 min
completed: 2026-03-06
---

# Phase 3 Plan 5: Apple .pkpass On-Demand Download Endpoint Summary

**HMAC-verified GET endpoint that regenerates .pkpass binary on-demand from stored student snapshot, streaming it with Content-Type: application/vnd.apple.pkpass — no pass files stored on disk.**

## Performance

- **Duration:** ~5 min
- **Started:** 2026-03-06
- **Completed:** 2026-03-06
- **Tasks:** 2 (1 auto + 1 human-verify checkpoint)
- **Files modified:** 3

## Accomplishments

- GET /v1/passes/:id/apple.pkpass endpoint with HMAC token verification (expiry + tamper detection)
- On-demand .pkpass regeneration from stored student snapshot — satisfies PASS-07 (no PII at rest in generated files)
- Expired and tampered tokens return HTTP 410 EXPIRED_LINK; Apple Wallet sees a clean "link expired" response
- Phase 3 end-to-end verified by human: POST creates pass with both platform links, GET /apple.pkpass streams valid ZIP binary, idempotency confirmed, 410 on expired tokens confirmed

## Task Commits

1. **Task 1: Apple .pkpass download endpoint** - `e8d87ed` (feat)
2. **Task 2: Human verify checkpoint** - Approved (no commit — verification only)

## Files Created/Modified

- `src/routes/v1/passes-download.ts` — GET /v1/passes/:id/apple.pkpass handler; verifies HMAC token, loads pass record + credentials from DB, regenerates .pkpass via generateApplePkpass(), streams binary response
- `src/app.ts` — registered passDownloadRoutesPlugin before passRoutes
- `src/plugins/admin-auth.ts` — added `/apple.pkpass` URL exclusion so Apple Wallet can fetch without Authorization header

## Decisions Made

- HMAC token is the sole auth for the download endpoint. No tenantAuth plugin applied — the token encodes passId and expiry, making it self-contained. Apple Wallet does not send API key headers when tapping a pkpass link.
- Both invalid and expired tokens return 410 (not 401/403). Apple's Wallet behavior treats expired/invalid pass links as "gone," not "unauthorized."
- admin-auth.ts exclusion added for the apple.pkpass path, consistent with the existing /v1/themes exclusion pattern established in Phase 2.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None. TypeScript compiled cleanly. End-to-end verification passed all 6 criteria in the checkpoint.

## User Setup Required

None - no external service configuration required beyond what was set up in Phase 3 Plan 4.

## Next Phase Readiness

Phase 3 is complete. All five plans delivered the full dual-platform pass generation system:
- POST /v1/passes creates Apple and Google passes with time-limited download links
- GET /v1/passes/:id/apple.pkpass streams the .pkpass binary on demand
- Idempotency, partial failure handling, and HMAC token expiry all verified

Phase 4 (Apple Callback Web Service) can proceed. The authenticationToken stored in StudentData and the APPLE_WALLET_WEB_SERVICE_URL baked into every .pkpass are ready for Phase 4's device registration protocol.

---
*Phase: 03-dual-platform-pass-generation*
*Completed: 2026-03-06*
