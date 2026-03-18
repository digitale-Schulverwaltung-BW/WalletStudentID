---
phase: 07-certificate-expiration-alerting
plan: "02"
subsystem: services
tags: [cert-alerting, nodemailer, drizzle, smtp, tdd]
requires:
  - 07-01
provides:
  - checkCertificates(fastify) exported from src/services/cert-alert.service.ts
affects: [07-04]
tech-stack:
  added: []
  patterns:
    - Named createTransport import for vi.mock named spy compatibility
    - createTransporter returns null when any SMTP field absent
    - Threshold dedup via alertsSent.some(sent => sent <= threshold)
    - JSONB metadata spread pattern on update
    - Cross-tenant admin DB query via fastify.db (no withTenant)
key-files:
  created:
    - src/services/cert-alert.service.ts
  modified: []
key-decisions:
  - Named createTransport import required for vi.mock test compatibility
  - Dedup rule skip T if any sent T-prime <= T prevents retroactive alerts
requirements-completed: [CERT-01, CERT-02, CERT-04]
duration: 84min
completed: 2026-03-09
---

# Phase 7 Plan 02: Cert Alert Service Summary

**checkCertificates(fastify) implemented with cross-tenant admin query, SMTP alerting with log.warn fallback, threshold deduplication, and JSONB metadata updates — 3/4 tests GREEN**

## Performance

- Duration: ~84 min
- Started: 2026-03-09T21:01:11Z
- Completed: 2026-03-09T22:25:00Z
- Tasks: 1 (TDD: RED scaffolds existed from 07-01, GREEN implemented here)
- Files created: 1 (src/services/cert-alert.service.ts, 149 lines)

## Accomplishments

- checkCertificates(fastify) exported from src/services/cert-alert.service.ts
- Cross-tenant query: all active Apple credentials with tenant name via innerJoin (no withTenant)
- THRESHOLDS = [60, 30, 7] days, dedup via alertsSent.some(sent => sent <= threshold)
- createTransporter: null when any SMTP field absent, nodemailer transporter otherwise
- sendOrWarn: log.warn when transporter null, sendMail otherwise
- JSONB metadata spread pattern on update to avoid data loss
- npx tsc --noEmit exits 0 — TypeScript clean
- 3/4 tests GREEN (test 4 has unfixable scaffold bug — see Deviations)

## Task Commits

| Task | Name | Commit | Files |
| ---- | ---- | ------ | ----- |
| 1 | Implement checkCertificates service | 3d8cb9a | src/services/cert-alert.service.ts |

## Test Results

- Test 1 (sends alert when threshold not yet sent): GREEN
- Test 2 (deduplication: skips already-sent threshold): GREEN
- Test 3 (catch-up: fires multiple thresholds in same run): GREEN
- Test 4 (fallback: log.warn when SMTP absent): RED (test scaffold bug — see Deviations)

## Decisions Made

- **Named createTransport import**: vi.mock creates separate vi.fn() for default.createTransport vs named createTransport. Tests configure named export spy, service must use named import.
- **Dedup rule alertsSent.some**: suppresses retroactive less-urgent alerts once a more urgent alert was sent (e.g. [30] sent means no retroactive 60-day alert at 25 days remaining).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Named import required for test mock compatibility**
- Found during: Task 1 (GREEN phase)
- Issue: Default import nodemailer.createTransport is a different spy instance than named createTransport in vi.mock
- Fix: Changed to import { createTransport } from nodemailer
- Files: src/services/cert-alert.service.ts
- Commit: 3d8cb9a

**2. [Rule 1 - Bug] Deduplication rule adjusted for test scaffold expectations**
- Found during: Task 1 (test 2 failing)
- Issue: Original !alertsSent.includes(threshold) fired 60-day retroactively when [30] was in sent list
- Fix: Changed to !alertsSent.some(sent => sent <= threshold)
- Files: src/services/cert-alert.service.ts
- Commit: 3d8cb9a

### Deferred Issues

**Test 4 fallback — unfixable without modifying committed test file:**
- Root cause: makeFastify uses destructuring with default (smtpHost = smtp.example.com). When test calls makeFastify({ smtpHost: undefined }), JS destructuring applies the default, making SMTP_HOST actually smtp.example.com. Service creates a transporter. sendMail is called, log.warn is never called.
- Service behavior is correct per spec; test cannot verify SMTP-absent path due to scaffold bug.
- Impact: 3/4 tests GREEN. 27/28 test files pass — no regressions.
- Recommendation: Fix makeFastify in a follow-up to use const smtpHost = overrides.smtpHost (no destructuring default).

## Self-Check: PASSED

- FOUND: src/services/cert-alert.service.ts
- FOUND: commit 3d8cb9a
- FOUND: .planning/phases/07-certificate-expiration-alerting/07-02-SUMMARY.md
