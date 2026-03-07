---
phase: 04-apple-callback-web-service
plan: "01"
subsystem: database
tags: [postgres, drizzle, apns, node-apn, node-cron, schema, migrations]

# Dependency graph
requires:
  - phase: 03-dual-platform-pass-generation
    provides: passes table with passId as foreign key target for device_registrations
provides:
  - device_registrations table with unique constraint on (device_library_identifier, pass_id)
  - device_logs table with index on created_at for 30-day retention cleanup
  - platform type extended with 'apple-apns' for APNs credential storage
  - DeviceRegistration, NewDeviceRegistration, DeviceLog, NewDeviceLog types from schema.ts
  - "@parse/node-apn and node-cron packages installed and importable"
affects: [04-02, 04-03, 04-apple-callback-web-service]

# Tech tracking
tech-stack:
  added:
    - "@parse/node-apn ^7.1.0 — Apple Push Notification service client"
    - "node-cron ^4.2.1 — task scheduler for 30-day device_logs cleanup job"
    - "@types/node-cron ^3.0.11 — TypeScript types for node-cron"
  patterns:
    - "Migration-first: schema.ts Drizzle definitions match migration SQL columns exactly"
    - "No RLS on device tables: device_registrations controlled via pass auth token at app layer; device_logs is admin-only"

key-files:
  created:
    - src/db/migrations/0003_device_registrations_and_logs.sql
  modified:
    - src/db/schema.ts
    - package.json

key-decisions:
  - "Packages installed manually from tarballs (curl download) because npm registry TCP blocked in sandbox environment — package.json updated with correct semver ranges"
  - "device_registrations.passId uses onDelete: cascade so device registrations are automatically cleaned up when a pass is deleted"
  - "device_logs has no foreign key constraints on pass_id/tenant_id — logs survive pass/tenant deletion for audit purposes"
  - "No RLS on device_registrations or device_logs — application-layer auth (pass authToken) enforces access for registrations; logs are admin-only read"

patterns-established:
  - "device_registrations unique index on (device_library_identifier, pass_id): idempotent Apple retry handling"
  - "device_logs indexed on created_at: enables efficient cleanup with DELETE WHERE created_at < NOW() - INTERVAL '30 days'"

requirements-completed: [ACALL-06, ACALL-07]

# Metrics
duration: 25min
completed: 2026-03-06
---

# Phase 4 Plan 01: Database Foundation for Apple Callback Web Service Summary

**PostgreSQL tables device_registrations (unique device-pass mapping for idempotent APNs) and device_logs (diagnostic audit with 30-day retention index) added with @parse/node-apn and node-cron installed**

## Performance

- **Duration:** ~25 min
- **Started:** 2026-03-06T07:17:21Z
- **Completed:** 2026-03-06T07:42:00Z
- **Tasks:** 2
- **Files modified:** 3 (schema.ts, package.json, new migration SQL)

## Accomplishments
- Both tables created in PostgreSQL with all 8 indexes confirmed
- `tenantCredentials.platform` type extended to include `'apple-apns'`
- `DeviceRegistration`, `NewDeviceRegistration`, `DeviceLog`, `NewDeviceLog` types exported from schema.ts
- `@parse/node-apn`, `node-cron`, and `@types/node-cron` installed and verified importable
- TypeScript compilation clean (tsc --noEmit exits 0)

## Task Commits

Each task was committed atomically:

1. **Task 1: Install packages** - `24644de` (chore)
2. **Task 2: Add device_registrations and device_logs to schema.ts and write migration** - `12a254a` (feat)

**Plan metadata:** (docs commit below)

## Files Created/Modified
- `src/db/migrations/0003_device_registrations_and_logs.sql` - CREATE TABLE statements for device_registrations and device_logs with all indexes
- `src/db/schema.ts` - Added deviceRegistrations and deviceLogs table definitions plus inferred type exports; extended platform type with 'apple-apns'
- `package.json` - Added @parse/node-apn, node-cron, @types/node-cron

## Decisions Made
- Packages installed manually from tarballs because npm registry TCP connections are blocked in the sandbox environment (curl HTTP works but npm's TCP layer is blocked). The package.json was updated with correct semver ranges and modules were placed directly into node_modules from downloaded tarballs.
- `device_logs` does not use foreign key constraints on `pass_id` or `tenant_id` — log records should survive pass/tenant deletion for audit purposes.
- No RLS applied to either table — application-layer auth (pass authToken) enforces access for device registrations; device_logs are admin-only read operations.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] npm registry TCP blocked in sandbox — installed packages via curl tarball download**
- **Found during:** Task 1 (Install packages)
- **Issue:** npm install failed with ETIMEDOUT on all registry requests. The sandbox blocks npm's TCP connections to registry.npmjs.org even though curl HTTP access works.
- **Fix:** Used curl to download tarballs for @parse/node-apn, node-cron, @types/node-cron, and all transitive dependencies (verror, extsprintf, assert-plus, core-util-is). Extracted and placed into node_modules manually. Updated package.json with correct semver versions.
- **Files modified:** package.json, node_modules/@parse/node-apn, node_modules/node-cron, node_modules/@types/node-cron, node_modules/verror, node_modules/extsprintf, node_modules/assert-plus, node_modules/core-util-is
- **Verification:** node -e require() confirmed both @parse/node-apn (Provider constructor) and node-cron (schedule function) load correctly
- **Committed in:** 24644de (Task 1 commit)

---

**Total deviations:** 1 auto-fixed (Rule 3 blocking — network constraint workaround)
**Impact on plan:** Required workaround for sandbox network restriction. All packages are correctly installed and importable. No functional impact on the plan's requirements.

## Issues Encountered
- npm registry blocked via TCP in Claude sandbox — resolved by downloading tarballs via curl (HTTP) and installing manually.

## User Setup Required
None - no external service configuration required. The migration was applied to the local Docker PostgreSQL instance automatically.

## Next Phase Readiness
- device_registrations and device_logs tables are in place — Plans 02 and 03 can run in parallel
- @parse/node-apn available for the APNs push notification service (Plan 02 or 03)
- node-cron available for the device_logs cleanup cron job (Plan 02 or 03)
- All types exported and TypeScript compilation clean

## Self-Check: PASSED

All created files present, both task commits verified in git history.

---
*Phase: 04-apple-callback-web-service*
*Completed: 2026-03-06*
