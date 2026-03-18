---
phase: 13
slug: json-theme-editor
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-03-17
---

# Phase 13 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | vitest ^4.0.18 |
| **Config file** | `admin/vitest.config.ts` |
| **Quick run command** | `cd admin && npx vitest run` |
| **Full suite command** | `cd admin && npx vitest run` |
| **Estimated runtime** | ~15 seconds |

---

## Sampling Rate

- **After every task commit:** Run `cd admin && npx vitest run`
- **After every plan wave:** Run `cd admin && npx vitest run` + manual editor smoke test in browser
- **Before `/gsd:verify-work`:** Full suite must be green + manual editor/preview/save/discard/blocker walkthrough
- **Max feedback latency:** ~15 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 13-01-01 | 01 | 0 | JSEDIT-02 | unit/integration | `cd .. && npx vitest run src/routes/admin-api/themes.test.ts -x` | ❌ W0 | ⬜ pending |
| 13-01-02 | 01 | 1 | JSEDIT-02 | unit/integration | `cd .. && npx vitest run src/routes/admin-api/themes.test.ts -x` | ❌ W0 | ⬜ pending |
| 13-02-01 | 02 | 1 | JSEDIT-01 | manual | N/A — CodeMirror DOM behavior | N/A | ⬜ pending |
| 13-02-02 | 02 | 1 | JSEDIT-01 | manual | N/A — live preview integration | N/A | ⬜ pending |
| 13-03-01 | 03 | 2 | JSEDIT-02 | manual | N/A — useBlocker requires Router context | N/A | ⬜ pending |
| 13-03-02 | 03 | 2 | JSEDIT-02 | manual | N/A — dirty state UI behavior | N/A | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `src/routes/admin-api/themes.test.ts` — stubs/tests for JSEDIT-02 backend routes (GET, POST, PATCH, DELETE, POST /default), mirrors existing `passes.test.ts` pattern

*Framework already installed (vitest configured in admin/vitest.config.ts).*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions | Status |
|----------|-------------|------------|-------------------|--------|
| CodeMirror editor renders with JSON syntax highlighting and lint markers | JSEDIT-01 | DOM-dependent; vitest runs in node environment (no jsdom) | Open `/themes/:id/edit`, verify syntax colors and red gutter icon on invalid JSON | ✅ verified (fixed: custom linter using Lezer tree for accurate error position) |
| Live preview updates in real time on valid JSON typing (debounced ~300ms) | JSEDIT-01 | Requires mounted editor + live preview interaction | Type a valid JSON change; verify preview updates within ~300ms | ✅ verified |
| Preview retains last valid state when JSON has parse errors | JSEDIT-01 | Integration behavior across two components | Introduce a syntax error mid-type; verify preview stays at last valid config and warning banner appears | ✅ verified |
| Dot badge appears on Save button when editor differs from saved state | JSEDIT-02 | Requires mounted component with dirty state tracking | Edit the JSON; verify dot badge appears on Save button | ✅ verified |
| Save button disabled with tooltip when JSON has parse errors | JSEDIT-02 | UI state behavior requiring mounted component | Introduce JSON error; verify Save is disabled and tooltip shows "Fix JSON errors before saving" | ✅ verified |
| Discard reverts editor to last saved JSON | JSEDIT-02 | Imperative view.dispatch() behavior | Make changes, click Discard; verify editor content reverts to last saved state | ✅ verified |
| useBlocker confirmation dialog when navigating away with unsaved changes | JSEDIT-02 | Requires TanStack Router navigation context | Make unsaved edits, click a nav link; verify dialog appears with Stay/Leave options | ✅ verified |
| Toast notification on successful save | JSEDIT-02 | Requires Sonner Toaster mounted in root | Save a valid theme; verify "Theme saved" toast appears bottom-right | ✅ verified |
| Toast error on save failure | JSEDIT-02 | Requires network error simulation | (Network tab: block PATCH) Save; verify error toast with failure detail | ✅ verified |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 15s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
