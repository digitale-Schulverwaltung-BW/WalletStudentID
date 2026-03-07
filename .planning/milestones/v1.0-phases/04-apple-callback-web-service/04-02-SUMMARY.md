---
plan: 04-02
phase: 04-apple-callback-web-service
status: complete
completed: 2026-03-06
duration: ~30 min
commits:
  - 1c50ab3
  - af14a2d
---

# Plan 04-02: APNs Push Service + Credential Upload Endpoint

## What Was Built

APNs push notification infrastructure and the apple-apns credential upload endpoint.

## Key Artifacts

- **`src/services/apns.service.ts`** — `ApnsService` class with lazy per-tenant `apn.Provider` creation, `sendPassUpdate`, `sendPassUpdatesToAllDevices` (broadcasts to all registered devices, auto-removes bad tokens), `shutdown`. Exported `apnsService` singleton for Phase 5 integration.
- **`src/services/credential.service.ts`** — Added `uploadApnsCredential` function following same pending→activate flow as existing apple/google credentials. Stores encrypted p8 key, `{ keyId, teamId }` in metadata.
- **`src/routes/v1/credentials.ts`** — Added `POST /v1/tenants/:tenantId/credentials/apple-apns` route accepting p8 file + keyId + teamId as multipart form data.

## Decisions Made

- `production: true` always — sandbox does not deliver wallet pass pushes (RESEARCH.md confirmed)
- Bad tokens (`BadDeviceToken`, `Unregistered`) trigger immediate deregistration from `device_registrations`
- New apple-apns credential starts as `pending` status — operator calls `/activate` to go live

## Self-Check: PASSED

- `npx tsc --noEmit` exits 0
- `src/services/apns.service.ts` exports `ApnsService` class and `apnsService` singleton
- `POST /v1/tenants/:tenantId/credentials/apple-apns` route exists
- Requirements ACALL-06 addressed
