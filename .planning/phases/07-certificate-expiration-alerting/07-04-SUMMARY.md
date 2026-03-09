---
phase: 07-certificate-expiration-alerting
plan: "04"
subsystem: plugins/routes
tags: [cert-alerting, node-cron, fastify-plugin, integration]
requires:
  - 07-02
  - 07-03
provides:
  - certCheckPlugin — daily at 05:00 AM, calls checkCertificates(fastify)
  - GET /v1/credentials/status live via credentialStatusPlugin registration
affects: []
tech-stack:
  added: []
  patterns:
    - node-cron plugin with onClose hook for clean shutdown
    - fastify-plugin with named dependencies array
    - Cron plugins grouped together in app.ts registration order
key-files:
  created:
    - src/plugins/cert-check.ts
  modified:
    - src/app.ts
key-decisions:
  - certCheckPlugin placed after bulkCleanupPlugin (cron plugins grouped at 03:00 / 04:00 / 05:00)
  - credentialStatusPlugin placed after bulkRoutesPlugin (credential routes grouped)
  - Single-instance constraint documented in code comment; pg-boss advisory lock deferred to v1.2
requirements-completed: [CERT-01, CERT-02, CERT-03, CERT-04]
duration: ~10min
completed: 2026-03-09
---

# Phase 7 Plan 04: Cert-Check Plugin and App Integration Summary

**cert-check cron plugin created (daily 05:00 AM) and both certCheckPlugin and credentialStatusPlugin wired into app.ts — all CERT requirements integrated and live**

## Performance

- Duration: ~10 min
- Started: 2026-03-09T22:30:00Z
- Completed: 2026-03-09T22:40:00Z
- Tasks: 2
- Files created: 1 (src/plugins/cert-check.ts, 25 lines)
- Files modified: 1 (src/app.ts, +8 lines)

## Accomplishments

- `src/plugins/cert-check.ts` created: daily at 05:00 cron calling checkCertificates(fastify) with try/catch error logging
- onClose hook added to cert-check plugin for clean shutdown and test safety
- certCheckPlugin registered in app.ts after bulkCleanupPlugin (cron plugins grouped 03:00 / 04:00 / 05:00)
- credentialStatusPlugin registered in app.ts at /v1 prefix — GET /v1/credentials/status live
- All 3 credential-status route tests GREEN
- TypeScript build clean (npx tsc --noEmit exits 0)
- 272/273 tests pass (1 pre-existing test scaffold bug from 07-02 not caused by this plan)

## Task Commits

| Task | Name | Commit | Files |
| ---- | ---- | ------ | ----- |
| 1 | Create cert-check cron plugin | c120f16 | src/plugins/cert-check.ts |
| 2 | Wire plugins into app.ts | 2f966ec | src/app.ts |

## Test Results

- src/routes/v1/credential-status.test.ts: 3/3 GREEN
- src/services/cert-alert.service.test.ts: 3/4 GREEN (test 4 pre-existing scaffold bug from 07-02)
- All other test files: GREEN (27/28 test files pass)
- Total: 272 passed / 1 failed (pre-existing)

## Decisions Made

- **certCheckPlugin placement**: grouped after bulkCleanupPlugin to keep all cron plugins together (log-cleanup 03:00, bulk-cleanup 04:00, cert-check 05:00)
- **credentialStatusPlugin placement**: grouped after bulkRoutesPlugin to keep credential-related registrations near each other
- **Single-instance constraint in code comment**: `// pg-boss advisory lock deferred to v1.2` documents horizontal scaling limitation for future work

## Deviations from Plan

None — plan executed exactly as written.

### Pre-existing Issue (not caused by this plan)

**Test 4 in cert-alert.service.test.ts (fallback: log.warn when SMTP absent)**
- Root cause documented in 07-02-SUMMARY.md: makeFastify destructuring applies default value when undefined is passed, making SMTP_HOST actually 'smtp.example.com' instead of undefined
- This test was already failing before 07-04 execution
- Not caused by any changes in this plan
- Impact: 272/273 tests pass — no regressions from 07-04 changes

## Self-Check: PASSED

- FOUND: src/plugins/cert-check.ts
- FOUND: src/app.ts (modified)
- FOUND: commit c120f16 (cert-check cron plugin)
- FOUND: commit 2f966ec (app.ts wiring)
- FOUND: .planning/phases/07-certificate-expiration-alerting/07-04-SUMMARY.md
