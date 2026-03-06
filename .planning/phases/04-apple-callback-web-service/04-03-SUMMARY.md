---
plan: 04-03
phase: 04-apple-callback-web-service
status: complete
completed: 2026-03-06
duration: ~20 min
commits:
  - 245a8b2
  - 409cc49
---

# Plan 04-03: Apple Wallet Callback Routes + Admin Logs + Cron Cleanup

## What Was Built

All five Apple PassKit Web Service protocol endpoints, admin device-logs viewer, and daily log cleanup cron.

## Key Artifacts

- **`src/routes/apple-wallet/v1/device-registration.ts`** — `extractApplePassToken` + `verifyApplePassToken` auth helpers (shared with latest-pass.ts). POST (201 new / 200 existing) and DELETE (200 idempotent) device registration routes. Soft limit of 5 devices per pass.
- **`src/routes/apple-wallet/v1/changed-passes.ts`** — GET changed passes; returns `{serialNumbers, lastUpdated}` or 204 when nothing changed. Filters by `passesUpdatedSince` date.
- **`src/routes/apple-wallet/v1/latest-pass.ts`** — GET latest .pkpass with If-Modified-Since/304 support and `Last-Modified` header. Loads theme + WWDR PEM + decrypts apple credential to regenerate pass on demand.
- **`src/routes/apple-wallet/v1/device-log.ts`** — POST /apple-wallet/v1/log (no auth required per Apple spec); stores logs + IP + userAgent + authToken to `device_logs`.
- **`src/routes/admin/device-logs.ts`** — GET /admin/device-logs with inline admin key auth hook; supports pagination and filtering by passSerial/tenantId.
- **`src/plugins/log-cleanup.ts`** — Fastify plugin registering daily 3:00 AM cron job to delete `device_logs` older than 30 days. Stops on server close.
- **`src/app.ts`** — All 5 apple-wallet routes + admin logs + log-cleanup registered. No prefix — full paths declared in each route.

## Decisions Made

- `verifyApplePassToken` validates both authToken (timingSafeEqual) AND passTypeIdentifier against tenant's active apple credential — prevents cross-tenant token abuse
- `/apple-wallet/` routes automatically excluded from `adminAuthPlugin` (which only protects `/v1/` paths)
- `decryptFromDb(credential)` without second arg — reads CREDENTIAL_ENCRYPTION_KEY from env (consistent with passes-download.ts pattern)
- `rowCount` removed from delete result (not available on Drizzle's return type for delete)

## Self-Check: PASSED

- `npx tsc --noEmit` exits 0
- All 5 Apple callback routes created and registered
- Requirements ACALL-01 through ACALL-08 addressed
