---
phase: 7
slug: certificate-expiration-alerting
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-03-09
---

# Phase 7 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest ^4.0.18 |
| **Config file** | `vitest.config.ts` (project root) |
| **Quick run command** | `npx vitest run src/services/cert-alert.service.test.ts src/routes/v1/credential-status.test.ts` |
| **Full suite command** | `npx vitest run` |
| **Estimated runtime** | ~10 seconds |

---

## Sampling Rate

- **After every task commit:** Run `npx vitest run src/services/cert-alert.service.test.ts src/routes/v1/credential-status.test.ts`
- **After every plan wave:** Run `npx vitest run`
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** 15 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 7-01-01 | 01 | 0 | CERT-01,CERT-02,CERT-04 | unit | `npx vitest run src/services/cert-alert.service.test.ts` | ❌ W0 | ⬜ pending |
| 7-01-02 | 01 | 0 | CERT-03 | unit | `npx vitest run src/routes/v1/credential-status.test.ts` | ❌ W0 | ⬜ pending |
| 7-02-01 | 02 | 1 | CERT-01 | unit | `npx vitest run src/services/cert-alert.service.test.ts -t "sends alert"` | ❌ W0 | ⬜ pending |
| 7-02-02 | 02 | 1 | CERT-02 | unit | `npx vitest run src/services/cert-alert.service.test.ts -t "deduplication"` | ❌ W0 | ⬜ pending |
| 7-02-03 | 02 | 1 | CERT-02 | unit | `npx vitest run src/services/cert-alert.service.test.ts -t "catch-up"` | ❌ W0 | ⬜ pending |
| 7-02-04 | 02 | 1 | CERT-04 | unit | `npx vitest run src/services/cert-alert.service.test.ts -t "fallback"` | ❌ W0 | ⬜ pending |
| 7-03-01 | 03 | 1 | CERT-03 | unit | `npx vitest run src/routes/v1/credential-status.test.ts` | ❌ W0 | ⬜ pending |
| 7-04-01 | 04 | 2 | CERT-01,CERT-02,CERT-03,CERT-04 | integration | `npx vitest run` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `src/services/cert-alert.service.test.ts` — stubs for CERT-01, CERT-02, CERT-04 (mock `fastify.db`, mock nodemailer transport)
- [ ] `src/routes/v1/credential-status.test.ts` — stubs for CERT-03 (mock `tenantAuth`, mock `fastify.db`)
- [ ] Install `nodemailer` and `@types/nodemailer` — prerequisite for cert-alert service

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Email actually delivered to inbox | CERT-01 | Requires live SMTP connection | Configure real SMTP env vars, run cert-check cron manually, check inbox |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 15s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
