---
phase: 14
slug: pass-field-editor-push
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-03-17
---

# Phase 14 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | vitest 4.0.18 |
| **Config file** | `vitest.config.ts` (root backend); `admin/vitest.config.ts` (admin frontend) |
| **Quick run command** | `npm test -- --run src/routes/admin-api/passes.test.ts` |
| **Full suite command** | `npm test` |
| **Estimated runtime** | ~15 seconds |

---

## Sampling Rate

- **After every task commit:** Run `npm test -- --run src/routes/admin-api/passes.test.ts`
- **After every plan wave:** Run `npm test`
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** 15 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 14-01-01 | 01 | 0 | PEDIT-02 | unit | `npm test -- --run src/routes/admin-api/passes.test.ts` | ✅ new describe block | ⬜ pending |
| 14-01-02 | 01 | 0 | PEDIT-02 | unit | `npm test -- --run src/routes/admin-api/passes.test.ts` | ✅ new test case | ⬜ pending |
| 14-01-03 | 01 | 0 | PEDIT-02 | unit | `npm test -- --run src/routes/admin-api/passes.test.ts` | ✅ new test case | ⬜ pending |
| 14-02-01 | 02 | 1 | PEDIT-01 | manual | n/a — no React test infra | N/A | ⬜ pending |
| 14-02-02 | 02 | 1 | PEDIT-03 | manual | n/a — no React test infra | N/A | ⬜ pending |
| 14-02-03 | 02 | 2 | PEDIT-01 | manual | n/a — no React test infra | N/A | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `src/routes/admin-api/passes.test.ts` — add `describe('PATCH /admin/api/passes/:id', ...)` block with 3 test cases (200, 404, 403)

*Existing infrastructure covers all backend needs. Only new describe block required, not a new file.*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions | Status |
|----------|-------------|------------|-------------------|--------|
| Form fields editable with live preview update | PEDIT-01 | No jsdom/React Testing Library in admin frontend | Load pass detail page, type in a field, verify preview updates | ✅ verified |
| Modified fields show dirty highlight + dot badge | PEDIT-03 | No jsdom/React Testing Library in admin frontend | Edit a field, verify yellow highlight on changed inputs, dot badge in header | ✅ verified |
| Save + Push dialog confirms and triggers push | PEDIT-01, PEDIT-03 | UI interaction | Click Save + Push, confirm dialog, verify Sonner toast with ~30s note | ✅ verified |
| Unsaved changes blocker on navigation | PEDIT-01 | useBlocker UI interaction | Edit a field, try to navigate away, verify confirmation dialog | ✅ verified |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 15s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
