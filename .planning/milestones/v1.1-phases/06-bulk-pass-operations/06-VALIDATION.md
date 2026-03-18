---
phase: 6
slug: bulk-pass-operations
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-03-09
---

# Phase 6 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | vitest@^4.0.18 |
| **Config file** | `vitest.config.ts` (exists at project root) |
| **Quick run command** | `npm test -- --reporter=verbose src/routes/v1/bulk.test.ts src/workers/bulk.worker.test.ts` |
| **Full suite command** | `npm test` |
| **Estimated runtime** | ~15 seconds |

---

## Sampling Rate

- **After every task commit:** Run `npm test -- src/routes/v1/bulk.test.ts src/workers/bulk.worker.test.ts`
- **After every plan wave:** Run `npm test`
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** 15 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 6-W0-01 | W0 | 0 | BULK-01,02,04,05,06 | unit (route) | `npm test -- src/routes/v1/bulk.test.ts` | ❌ W0 | ⬜ pending |
| 6-W0-02 | W0 | 0 | BULK-03 | unit (service) | `npm test -- src/workers/bulk.worker.test.ts` | ❌ W0 | ⬜ pending |
| 6-01-01 | 01 | 1 | BULK-01 | unit (route) | `npm test -- src/routes/v1/bulk.test.ts` | ❌ W0 | ⬜ pending |
| 6-01-02 | 01 | 1 | BULK-01 | unit (route) | `npm test -- src/routes/v1/bulk.test.ts` | ❌ W0 | ⬜ pending |
| 6-02-01 | 02 | 1 | BULK-02 | unit (route) | `npm test -- src/routes/v1/bulk.test.ts` | ❌ W0 | ⬜ pending |
| 6-02-02 | 02 | 1 | BULK-04 | unit (route) | `npm test -- src/routes/v1/bulk.test.ts` | ❌ W0 | ⬜ pending |
| 6-02-03 | 02 | 1 | BULK-05 | unit (route) | `npm test -- src/routes/v1/bulk.test.ts` | ❌ W0 | ⬜ pending |
| 6-03-01 | 03 | 1 | BULK-03 | unit (service) | `npm test -- src/workers/bulk.worker.test.ts` | ❌ W0 | ⬜ pending |
| 6-04-01 | 04 | 2 | BULK-06 | unit (route) | `npm test -- src/routes/v1/bulk.test.ts` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `src/routes/v1/bulk.test.ts` — stubs for BULK-01, BULK-02, BULK-04, BULK-05, BULK-06 (route-level vitest with mocked services, same pattern as `passes.test.ts`)
- [ ] `src/workers/bulk.worker.test.ts` — stubs for BULK-03 (unit test for worker fan-out with mocked createPass/updatePass/voidPass)

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| pg-boss `pgboss` schema creation succeeds on first startup | BULK-01 | Requires live DB connection | Start server, check logs for pg-boss initialized message |
| 500-item batch completes within acceptable wall-clock time | BULK-01 | Load test outside unit scope | POST bulk with 500 mocked items, measure job duration via polling |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 15s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
