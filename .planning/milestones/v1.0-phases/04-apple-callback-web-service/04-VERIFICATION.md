---
phase: 04-apple-callback-web-service
verified: 2026-03-06T09:00:00Z
status: passed
score: 17/17 must-haves verified
re_verification: false
---

# Phase 4: Apple Callback Web Service Verification Report

**Phase Goal:** Apple Wallet devices can register, receive push-triggered updates, and fetch the latest pass version through Apple's required web service protocol
**Verified:** 2026-03-06
**Status:** passed
**Re-verification:** No — initial verification

---

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | `device_registrations` table exists with unique constraint on `(device_library_identifier, pass_id)` | VERIFIED | `src/db/schema.ts` lines 210-234, migration SQL line 14 `CREATE UNIQUE INDEX` |
| 2 | `device_logs` table exists with `idx_device_logs_created` for cleanup queries | VERIFIED | `src/db/schema.ts` lines 239-256, migration SQL line 39 |
| 3 | `tenantCredentials.platform` accepts `'apple-apns'` | VERIFIED | `src/db/schema.ts` line 109: `.$type<'apple' | 'google' | 'apple-apns'>()` |
| 4 | `@parse/node-apn` and `node-cron` packages installed | VERIFIED | `package.json`: `"@parse/node-apn": "^7.1.0"`, `"node-cron": "^4.2.1"`, `"@types/node-cron": "^3.0.11"` |
| 5 | `DeviceRegistration`, `NewDeviceRegistration`, `DeviceLog`, `NewDeviceLog` types exported from `schema.ts` | VERIFIED | `src/db/schema.ts` lines 268-271 |
| 6 | `ApnsService` class uses `production: true`, broadcasts to all devices, auto-removes bad tokens | VERIFIED | `src/services/apns.service.ts`: `production: true` line 36, `sendPassUpdatesToAllDevices` lines 72-110, deregister on `BadDeviceToken`/`Unregistered` lines 61-63 |
| 7 | `POST /v1/tenants/:tenantId/credentials/apple-apns` accepts p8 key, stores encrypted as pending | VERIFIED | `src/routes/v1/credentials.ts` lines 197-261; `src/services/credential.service.ts` `uploadApnsCredential` lines 333-370, `status: 'pending'` line 349 |
| 8 | `POST /apple-wallet/v1/devices/:deviceLibraryId/registrations/:passTypeId/:serialNumber` returns 201 new / 200 duplicate / 401 bad token | VERIFIED | `src/routes/apple-wallet/v1/device-registration.ts` lines 73-150: 401 at lines 103,106; 200 at line 126; 201 at line 148 |
| 9 | `DELETE` on same registration path returns 200 idempotent / 401 bad token | VERIFIED | `src/routes/apple-wallet/v1/device-registration.ts` lines 153-191: 401 at lines 174,176; 200 at line 189 |
| 10 | `GET /apple-wallet/v1/devices/:deviceLibraryId/registrations/:passTypeId` returns 200+body or 204 | VERIFIED | `src/routes/apple-wallet/v1/changed-passes.ts`: 204 at lines 41,57; 200 at line 64 |
| 11 | `GET /apple-wallet/v1/passes/:passTypeId/:serialNumber` returns binary `.pkpass` with `Last-Modified`, supports 304 | VERIFIED | `src/routes/apple-wallet/v1/latest-pass.ts`: 304 at line 55; `Last-Modified` at line 116; `Content-Type: application/vnd.apple.pkpass` at line 115 |
| 12 | `POST /apple-wallet/v1/log` stores logs with no auth requirement, returns 200 | VERIFIED | `src/routes/apple-wallet/v1/device-log.ts`: no auth check, `insert(deviceLogs)` at line 31, `reply.code(200)` at line 40 |
| 13 | `GET /admin/device-logs` returns paginated logs, requires admin key auth | VERIFIED | `src/routes/admin/device-logs.ts`: `addHook('onRequest')` admin key check lines 9-19; pagination via `limit`/`offset` lines 48-50 |
| 14 | `node-cron` job runs daily and deletes `device_logs` older than 30 days | VERIFIED | `src/plugins/log-cleanup.ts`: cron `'0 3 * * *'` line 9, `lt(deviceLogs.createdAt, thirtyDaysAgo)` line 14 |
| 15 | All `/apple-wallet/` routes excluded from admin-auth (path prefix differs from `/v1/`) | VERIFIED | `src/plugins/admin-auth.ts` line 10: `if (!request.url.startsWith('/v1/'))` returns early; `/apple-wallet/` is registered without prefix in `src/app.ts` lines 110-113 |
| 16 | `authenticationToken` validated via `timingSafeEqual` with length guard on all endpoints except `POST /log` | VERIFIED | `src/routes/apple-wallet/v1/device-registration.ts` lines 43-47: length guard + `timingSafeEqual`; also verifies `passTypeIdentifier` against active credential metadata |
| 17 | All six plugins registered in `src/app.ts` | VERIFIED | `src/app.ts` lines 14-19 (imports), lines 110-119 (registrations) |

**Score:** 17/17 truths verified

---

## Required Artifacts

| Artifact | Status | Details |
|----------|--------|---------|
| `src/db/migrations/0003_device_registrations_and_logs.sql` | VERIFIED | Substantive — `CREATE TABLE device_registrations`, `CREATE TABLE device_logs`, all 6 indexes |
| `src/db/schema.ts` | VERIFIED | Exports `deviceRegistrations`, `deviceLogs`, `DeviceRegistration`, `NewDeviceRegistration`, `DeviceLog`, `NewDeviceLog`; platform type extended |
| `src/services/apns.service.ts` | VERIFIED | Exports `ApnsService` class and `apnsService` singleton; `production: true`; auto-deregister on bad token |
| `src/services/credential.service.ts` | VERIFIED | Exports `uploadApnsCredential`; follows pending→activate flow |
| `src/routes/v1/credentials.ts` | VERIFIED | Contains `POST /tenants/:tenantId/credentials/apple-apns`; imports and calls `uploadApnsCredential` |
| `src/routes/apple-wallet/v1/device-registration.ts` | VERIFIED | Exports `deviceRegistrationRoutesPlugin`; exports `extractApplePassToken`, `verifyApplePassToken` helpers |
| `src/routes/apple-wallet/v1/changed-passes.ts` | VERIFIED | Exports `changedPassesRoutesPlugin`; queries `deviceRegistrations` and `passes` |
| `src/routes/apple-wallet/v1/latest-pass.ts` | VERIFIED | Exports `latestPassRoutesPlugin`; calls `generateApplePkpass`; If-Modified-Since/304 support |
| `src/routes/apple-wallet/v1/device-log.ts` | VERIFIED | Exports `deviceLogRoutesPlugin`; no auth; inserts to `deviceLogs` |
| `src/routes/admin/device-logs.ts` | VERIFIED | Exports `adminDeviceLogsRoutesPlugin`; inline admin key auth hook |
| `src/plugins/log-cleanup.ts` | VERIFIED | Exports `logCleanupPlugin`; daily cron `'0 3 * * *'`; stops on `onClose` |

---

## Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| `src/routes/apple-wallet/v1/device-registration.ts` | `src/db/schema.ts deviceRegistrations` | INSERT/SELECT/DELETE on `deviceRegistrations` | WIRED | Lines 109-146 (select+insert), line 179 (delete) |
| `src/routes/apple-wallet/v1/latest-pass.ts` | `src/lib/signers/apple.signer.ts generateApplePkpass` | `generateApplePkpass(...)` call | WIRED | Line 8 (import), line 92 (call) |
| `src/routes/apple-wallet/v1/device-registration.ts` | `passes` table `studentData.authToken` | `verifyApplePassToken` reads `studentData.authToken` | WIRED | `device-registration.ts` line 41: `studentData.authToken ?? ''` |
| `src/app.ts` | `src/routes/apple-wallet/v1/*` | Four plugins registered at root (full paths in each route) | WIRED | `app.ts` lines 110-113; pattern `apple-wallet` in imports lines 14-17 |
| `src/services/apns.service.ts` | `src/db/schema.ts deviceRegistrations` | `sendPassUpdatesToAllDevices` queries then deletes by `id` | WIRED | Lines 80-109 |
| `src/services/apns.service.ts` | `@parse/node-apn` | `apn.Provider` with `production: true`, `apn.Notification` | WIRED | Lines 1 (import), 34-37 (Provider), 54-56 (Notification) |
| `src/routes/v1/credentials.ts` | `src/services/credential.service.ts uploadApnsCredential` | Import + call in `POST /credentials/apple-apns` handler | WIRED | Line 6 (import), line 251 (call) |

---

## Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|-------------|-------------|--------|----------|
| ACALL-01 | 04-03 | Device registration endpoint `POST` | SATISFIED | `device-registration.ts` POST route at `/apple-wallet/v1/devices/:deviceLibraryId/registrations/:passTypeId/:serialNumber` |
| ACALL-02 | 04-03 | Device unregistration endpoint `DELETE` | SATISFIED | `device-registration.ts` DELETE route on same path |
| ACALL-03 | 04-03 | Changed passes query GET with `passesUpdatedSince` | SATISFIED | `changed-passes.ts` GET route, filters by date |
| ACALL-04 | 04-03 | Latest pass serving with If-Modified-Since / 304 | SATISFIED | `latest-pass.ts`: 304 on `pass.updatedAt <= sinceDate`, `Last-Modified` header |
| ACALL-05 | 04-03 | Error logging POST /log (no auth) | SATISFIED | `device-log.ts` POST `/apple-wallet/v1/log`, no auth, 200 response |
| ACALL-06 | 04-01, 04-02 | APNs push with p8 auth keys | SATISFIED | `apns.service.ts` uses `token: { key, keyId, teamId }`, `production: true`; credential endpoint stores p8 |
| ACALL-07 | 04-01, 04-03 | Dedicated version-stable callback URL path | SATISFIED | Routes registered at `/apple-wallet/v1/` (not `/v1/apple-wallet/`) — stable base URL baked into pass via `APPLE_WALLET_WEB_SERVICE_URL` config |
| ACALL-08 | 04-03 | authenticationToken validated on every callback | SATISFIED | `verifyApplePassToken` called in POST, DELETE, GET (latest-pass) using `timingSafeEqual` + length guard + passTypeIdentifier cross-check |

**Note on path discrepancy:** REQUIREMENTS.md specifies paths as `/v1/devices/...` and `/v1/passes/...`, but the implementation uses `/apple-wallet/v1/devices/...` and `/apple-wallet/v1/passes/...`. This is intentional per ACALL-07 and RESEARCH.md — the `/apple-wallet/` prefix provides the version-stable, separately-namespaced URL that gets baked into issued passes. The requirement description's `/v1/` prefix was illustrative, not literal.

---

## Anti-Patterns Found

No blocker anti-patterns detected. Scanned all Phase 4 modified files.

| File | Pattern | Severity | Impact |
|------|---------|----------|--------|
| None | — | — | — |

Notable implementation choices (not anti-patterns):
- `latest-pass.ts` calls `decryptFromDb(appleCred)` without a second argument — the actual implementation reads `CREDENTIAL_ENCRYPTION_KEY` from environment internally (consistent with `passes-download.ts` pattern per SUMMARY note)
- `device-log.ts` sets `passId: null` always (no best-effort lookup) — minor, but no functional gap since raw `authToken` is stored for cross-referencing

---

## Human Verification Required

### 1. Apple Wallet Device Registration End-to-End

**Test:** Add a pass (with `webServiceURL` pointing to a deployed instance) to a real iPhone's Apple Wallet. Verify the device calls `POST /apple-wallet/v1/devices/.../registrations/...` and the row appears in `device_registrations`.
**Expected:** HTTP 201 in server logs, row inserted with correct `pushToken` and `passTypeIdentifier`.
**Why human:** Requires a real Apple device with a signed pass that includes a valid `authenticationToken`.

### 2. APNs Push Delivery in Production

**Test:** After step 1, trigger a pass update (Phase 5 integration). Verify the Apple Wallet pass refreshes on the device.
**Expected:** Device receives APNs push, calls `GET /apple-wallet/v1/passes/...`, receives updated `.pkpass`, and Wallet UI reflects the change.
**Why human:** Requires production APNs endpoint, real device, and Phase 5 pass-update trigger.

### 3. If-Modified-Since 304 Response

**Test:** Call `GET /apple-wallet/v1/passes/:passTypeId/:serialNumber` with `If-Modified-Since` set to a timestamp after `pass.updatedAt`. Verify 304 is returned with no body.
**Expected:** HTTP 304, no `Content-Type: application/vnd.apple.pkpass` header, no body.
**Why human:** Timing-sensitive; also verifies Apple Wallet correctly handles 304 without re-rendering.

### 4. Admin Device Logs Filtering

**Test:** Insert a log via `POST /apple-wallet/v1/log`, then query `GET /admin/device-logs?passSerial={uuid}` with a known `passId`. Verify filtering works.
**Expected:** Returns only logs for that pass serial (currently `passId` is always `null` in `device-log.ts` — this means `passSerial` filter will never match logs from `/log` endpoint).
**Note:** The `passSerial` filter on `GET /admin/device-logs` queries `deviceLogs.passId`, but `device-log.ts` always inserts `passId: null`. Filtering by `passSerial` will return zero results for all logs from the Apple log endpoint. This is a known limitation noted in the code comment. It does not block ACALL-05 (which only requires storing logs), but the admin filter is currently non-functional for the passSerial dimension.
**Why human:** Requires confirming operator expectations — is `passId: null` acceptable for all Apple-device-originated logs?

---

## Gaps Summary

No automated gaps detected. All 17 must-have truths verified, all 11 artifacts pass existence + substance + wiring checks, all 8 requirement IDs satisfied.

One observation for operator awareness (not a blocker): `GET /admin/device-logs?passSerial=...` will never return results because `POST /apple-wallet/v1/log` always stores `passId: null`. The admin filter feature is implemented but currently non-functional for this dimension. The `tenantId` filter has the same limitation. Both fields could be resolved in a follow-up with a DB lookup by auth token.

---

_Verified: 2026-03-06_
_Verifier: Claude (gsd-verifier)_
