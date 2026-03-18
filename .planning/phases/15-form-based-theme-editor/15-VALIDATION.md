---
phase: 15
slug: form-based-theme-editor
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-03-18
---

# Phase 15 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | vitest 4.x |
| **Config file** | `admin/vitest.config.ts` |
| **Quick run command** | `cd admin && npx vitest run src/components/theme-editor/` |
| **Full suite command** | `cd admin && npx vitest run` |
| **Estimated runtime** | ~10 seconds |

---

## Sampling Rate

- **After every task commit:** Run `cd admin && npx vitest run src/components/theme-editor/`
- **After every plan wave:** Run `cd admin && npx vitest run`
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** 15 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 15-??-01 | 01 | 0 | FRMEDIT-01 | unit | `cd admin && npx vitest run src/components/theme-editor/ThemeFormEditor.test.ts -t "formToThemeConfig"` | ❌ W0 | ⬜ pending |
| 15-??-02 | 01 | 0 | FRMEDIT-01 | unit | `cd admin && npx vitest run src/components/theme-editor/ThemeFormEditor.test.ts -t "combined"` | ❌ W0 | ⬜ pending |
| 15-??-03 | 01 | 0 | FRMEDIT-01 | unit | `cd admin && npx vitest run src/components/theme-editor/ThemeFormEditor.test.ts -t "themeConfigToForm"` | ❌ W0 | ⬜ pending |
| 15-??-04 | 01 | 0 | FRMEDIT-02 | unit | `cd admin && npx vitest run src/components/theme-editor/ThemeFormEditor.test.ts -t "hex"` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `admin/src/components/theme-editor/ThemeFormEditor.test.ts` — stubs for FRMEDIT-01 (formToThemeConfig, combined-field preservation, themeConfigToForm partitioning) and FRMEDIT-02 (hex validation)

*Note: `admin/vitest.config.ts` sets `environment: 'node'` — no DOM. UI component rendering tests require jsdom. Unit tests target pure utility functions only; UI behavior verified manually.*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions | Status |
|----------|-------------|------------|-------------------|--------|
| Form tab renders with dropdowns, add/remove buttons, count badges | FRMEDIT-01 | No jsdom environment — DOM rendering not automatable | Open `/themes/:themeId/edit`, click Form tab, verify all position sections visible with add buttons and count badges | ✅ verified |
| Color picker swatch and hex text sync bidirectionally | FRMEDIT-02 | DOM interaction required | Change swatch → verify hex text updates; type valid hex → verify swatch updates; type invalid hex → verify red border, swatch unchanged | ✅ verified |
| Image URL shows inline thumbnail on success, error message on failure | FRMEDIT-02 | Network/DOM required | Enter valid image URL → verify thumbnail appears; enter broken URL → verify error message; clear URL → verify neither shown | ✅ verified (fixed: ImageUrlRow uses useEffect+fresh Image(); ImageSlot resets broken state on url change) |
| Tab switch Form→JSON serializes form state into editor | FRMEDIT-01/02 | CodeMirror integration | Edit fields in Form tab, switch to JSON tab, verify JSON reflects form values | ✅ verified |
| Tab switch JSON→Form with invalid JSON shows banner, no crash | FRMEDIT-01/02 | Error handling path | Type invalid JSON in JSON tab, switch to Form tab, verify error banner shown, form fields unchanged | ✅ verified |
| Live preview updates on any valid form change | FRMEDIT-02 | Visual/DOM required | Change color or position field → verify pass preview updates without delay | ✅ verified |
| Save deep-merges ThemeConfig (colors only edit leaves positions intact) | FRMEDIT-01/02 | End-to-end save required | Edit only colors, save, reload — verify positions unchanged | ✅ verified |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 15s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
