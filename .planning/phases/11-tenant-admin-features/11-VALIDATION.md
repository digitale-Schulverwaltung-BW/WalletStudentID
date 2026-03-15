---
phase: 11
slug: tenant-admin-features
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-03-15
---

# Phase 11 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | vitest 4.0.18 |
| **Config file** | vitest.config.ts (root) |
| **Quick run command** | `npx vitest run src/routes/admin-api/passes.test.ts` |
| **Full suite command** | `npx vitest run` |
| **Estimated runtime** | ~15 seconds |

---

## Sampling Rate

- **After every task commit:** Run `npx vitest run src/routes/admin-api/passes.test.ts`
- **After every plan wave:** Run `npx vitest run`
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** ~15 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 11-01-01 | 01 | 0 | PASS-01..07 | unit | `npx vitest run src/routes/admin-api/passes.test.ts` | ❌ W0 | ⬜ pending |
| 11-02-01 | 02 | 1 | PASS-01 | unit | `npx vitest run src/routes/admin-api/passes.test.ts` | ❌ W0 | ⬜ pending |
| 11-02-02 | 02 | 1 | PASS-02 | unit | `npx vitest run src/routes/admin-api/passes.test.ts` | ❌ W0 | ⬜ pending |
| 11-02-03 | 02 | 1 | PASS-03 | unit | `npx vitest run src/routes/admin-api/passes.test.ts` | ❌ W0 | ⬜ pending |
| 11-02-04 | 02 | 1 | PASS-05 | unit | `npx vitest run src/routes/admin-api/passes.test.ts` | ❌ W0 | ⬜ pending |
| 11-02-05 | 02 | 1 | PASS-06 | unit | `npx vitest run src/routes/admin-api/passes.test.ts` | ❌ W0 | ⬜ pending |
| 11-02-06 | 02 | 1 | PASS-07 | unit | `npx vitest run src/routes/admin-api/passes.test.ts` | ❌ W0 | ⬜ pending |
| 11-03-01 | 03 | 2 | PASS-04 | manual | N/A — browser/E2E only | N/A | ⬜ pending |
| 11-03-02 | 03 | 2 | PASS-01..04 | manual | N/A — browser/E2E only | N/A | ⬜ pending |
| 11-04-01 | 04 | 2 | PASS-05..07 | manual | N/A — browser/E2E only | N/A | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `src/routes/admin-api/passes.test.ts` — stubs for PASS-01 through PASS-07 (list, filter, sort, detail, delete, reissue-links); uses mock DB pattern from tenants.test.ts

*Framework and infrastructure already in place from prior phases.*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| URL reflects page/sort/filter/search state | PASS-04 | TanStack Router validateSearch URL sync requires a browser environment; vitest has no DOM router | Navigate to passes list, change sort/filter/search, copy URL, open in new tab — verify same view |
| Passes list renders with table, status tabs, sort controls | PASS-01, PASS-02, PASS-03 | React component rendering requires browser | Open /passes as tenant admin, verify columns visible, click status tabs, click sort headers |
| Pass detail page renders all sections | PASS-05 | React component rendering requires browser | Click a pass row, verify student fields, platform status badges, timestamps, action buttons visible |
| Delete confirmation dialog + redirect | PASS-06 | Dialog interaction requires browser | Click Delete, confirm dialog appears, confirm — verify redirect to list |
| Reissue links modal + copy-to-clipboard | PASS-07 | Clipboard API requires browser | Click Reissue Links, verify modal with Apple/Google URLs and Copy buttons |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 15s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
