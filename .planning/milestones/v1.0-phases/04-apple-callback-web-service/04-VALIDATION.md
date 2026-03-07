---
phase: "04"
slug: apple-callback-web-service
status: complete
nyquist_compliant: true
wave_0_complete: true
created: 2026-03-06
---

# Phase 4 — Validation Strategy

> Per-phase validation contract for Apple Callback Web Service.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest 4.x |
| **Config file** | package.json `"test": "vitest run"` |
| **Quick run command** | `npx vitest run src/routes/apple-wallet src/services/apns.service.test.ts src/routes/admin` |
| **Full suite command** | `npx vitest run` |
| **Estimated runtime** | ~5 seconds |

---

## Sampling Rate

- **After every task commit:** Run quick run command
- **After every plan wave:** Run `npx vitest run`
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** ~5 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 04-01-01 | 01 | 1 | ACALL-07 | unit | `npx vitest run src/db` | n/a (schema) | ✅ green |
| 04-01-02 | 01 | 1 | ACALL-06, ACALL-07 | unit | `npx vitest run` | n/a (migration) | ✅ green |
| 04-02-01 | 02 | 2 | ACALL-06 | unit | `npx vitest run src/services/apns.service.test.ts` | ✅ | ✅ green |
| 04-02-02 | 02 | 2 | ACALL-06 | integration | `npx vitest run src/routes/v1` | ✅ (in credentials suite) | ✅ green |
| 04-03-01 | 03 | 2 | ACALL-01, ACALL-02, ACALL-08 | integration | `npx vitest run src/routes/apple-wallet/v1/device-registration.test.ts` | ✅ | ✅ green |
| 04-03-02a | 03 | 2 | ACALL-03 | integration | `npx vitest run src/routes/apple-wallet/v1/changed-passes.test.ts` | ✅ | ✅ green |
| 04-03-02b | 03 | 2 | ACALL-04 | integration | `npx vitest run src/routes/apple-wallet/v1/latest-pass.test.ts` | ✅ | ✅ green |
| 04-03-02c | 03 | 2 | ACALL-05 | integration | `npx vitest run src/routes/apple-wallet/v1/device-log.test.ts` | ✅ | ✅ green |
| 04-03-02d | 03 | 2 | ACALL-07 | integration | `npx vitest run src/routes/admin/device-logs.test.ts` | ✅ | ✅ green |
| 04-03-02e | 03 | 2 | ACALL-08 | unit | `npx vitest run src/plugins/log-cleanup.test.ts` | n/a (cron plugin) | ✅ green |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

Existing test infrastructure covered all requirements. No new framework installation needed.

Test files generated retroactively by Nyquist validation audit:
- [x] `src/routes/apple-wallet/v1/device-registration.test.ts` — ACALL-01, ACALL-02, ACALL-08
- [x] `src/routes/apple-wallet/v1/changed-passes.test.ts` — ACALL-03
- [x] `src/routes/apple-wallet/v1/latest-pass.test.ts` — ACALL-04
- [x] `src/routes/apple-wallet/v1/device-log.test.ts` — ACALL-05
- [x] `src/routes/admin/device-logs.test.ts` — ACALL-07 (admin endpoint)
- [x] `src/services/apns.service.test.ts` — ACALL-06

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Apple Wallet device registration end-to-end | ACALL-01 | Requires real iPhone + signed pass with valid authenticationToken | Add pass to iPhone Wallet; verify POST /apple-wallet/v1/devices/.../registrations/... returns 201 in logs and row appears in device_registrations |
| APNs push delivery in production | ACALL-06 | Requires production APNs endpoint, real device, Phase 5 trigger | Trigger pass update (Phase 5); verify iPhone Wallet refreshes pass after APNs push |
| If-Modified-Since 304 from real Apple device | ACALL-04 | Apple Wallet caching behavior requires real device timing | Confirm iPhone respects 304 and does not re-render unchanged pass |
| passSerial filter on GET /admin/device-logs | ACALL-07 | POST /apple-wallet/v1/log always stores passId: null; passSerial filter is non-functional for Apple-device-originated logs | Operator to decide if passId: null is acceptable or requires follow-up index by authToken |

---

## Validation Sign-Off

- [x] All tasks have automated verify commands
- [x] Sampling continuity: no consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references (57 new tests generated, all green)
- [x] No watch-mode flags
- [x] Feedback latency < 5s
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** approved 2026-03-06

---

## Validation Audit 2026-03-06

| Metric | Count |
|--------|-------|
| Gaps found | 8 |
| Resolved | 8 |
| Escalated | 0 |

*Auditor: gsd-nyquist-auditor · Full suite: 232 tests / 19 files, all green*
