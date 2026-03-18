---
phase: 12
slug: preview-widget-foundation
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-03-17
---

# Phase 12 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest |
| **Config file** | none — Wave 0 installs |
| **Quick run command** | `cd admin && npx vitest run admin/src/lib/preview/` |
| **Full suite command** | `cd admin && npx vitest run` |
| **Estimated runtime** | ~5 seconds |

---

## Sampling Rate

- **After every task commit:** Run `cd admin && npx vitest run admin/src/lib/preview/`
- **After every plan wave:** Run `cd admin && npx vitest run`
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** 5 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 12-01-01 | 01 | 0 | PREV-01 | unit | `cd admin && npx vitest run admin/src/lib/preview/apple.renderer.test.ts` | ❌ W0 | ⬜ pending |
| 12-01-02 | 01 | 0 | PREV-02 | unit | `cd admin && npx vitest run admin/src/lib/preview/google.renderer.test.ts` | ❌ W0 | ⬜ pending |
| 12-02-01 | 02 | 1 | PREV-01 | unit | `cd admin && npx vitest run admin/src/lib/preview/apple.renderer.test.ts` | ❌ W0 | ⬜ pending |
| 12-02-02 | 02 | 1 | PREV-02 | unit | `cd admin && npx vitest run admin/src/lib/preview/google.renderer.test.ts` | ❌ W0 | ⬜ pending |
| 12-03-01 | 03 | 2 | PREV-03 | manual | n/a | n/a | ⬜ pending |
| 12-03-02 | 03 | 2 | PREV-04 | manual | n/a | n/a | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `admin/vitest.config.ts` — Vitest configuration for admin frontend
- [ ] Framework install: `cd admin && npm install -D vitest @vitejs/plugin-react` (if not already present)
- [ ] `admin/src/lib/preview/apple.renderer.test.ts` — stubs for PREV-01
- [ ] `admin/src/lib/preview/google.renderer.test.ts` — stubs for PREV-02

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions | Status |
|----------|-------------|------------|-------------------|--------|
| Tab switching renders correct card | PREV-03 | Visual/interactive — no JSDOM or @testing-library setup in admin | Load widget in browser with hardcoded ThemeConfig, click Apple/Google tabs, verify correct card renders | ✅ verified |
| Front/back toggle shows fields | PREV-04 | Visual/interactive — same reason | On Apple tab, click flip toggle, verify back fields list shows; click again, verify front face returns | ✅ verified |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 5s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
