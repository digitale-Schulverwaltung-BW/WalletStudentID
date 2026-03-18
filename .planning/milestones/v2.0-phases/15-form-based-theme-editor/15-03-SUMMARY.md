---
phase: 15-form-based-theme-editor
plan: 03
subsystem: admin-frontend
tags: [react, tanstack-router, codemirror, theme-editor, tabs, typescript]

# Dependency graph
requires:
  - phase: 15-01
    provides: theme-form-utils.ts (formToThemeConfig, themeConfigToForm, POSITION_CAPS, types)
  - phase: 15-02
    provides: ThemeFormEditor.tsx with ThemeFormEditorHandle (getConfig/resetFromConfig)
provides:
  - admin/src/routes/_tenant/themes.$themeId.edit.tsx — wired theme editor page with JSON|Form tab toggle and unified save/dirty/discard/block logic
affects: []

# Tech tracking
tech-stack:
  added: []
  patterns:
    - Imperative tab-switch coordination: form→JSON calls editorViewRef.current.dispatch; JSON→form calls formEditorRef.current.resetFromConfig
    - Unified dirty tracking: form tab computes isDirty by comparing JSON.stringify(config) to lastSavedRef.current; JSON tab compares raw text
    - Single save handler reads from active tab (formEditorRef.getConfig() vs editorView doc)
    - Discard resets both editors atomically to lastSavedRef.current
    - Abort-on-invalid-JSON: handleTabChange returns early without setActiveTab when JSON parse fails; banner displayed in form tab

key-files:
  created: []
  modified:
    - admin/src/routes/_tenant/themes.$themeId.edit.tsx

key-decisions:
  - "activeTab state defaults to 'form' — plan requirement; form tab is primary editing surface"
  - "handleTabChange aborts JSON→form switch on parse error, sets formTabJsonError banner instead of calling setActiveTab"
  - "handleFormConfigChange: setLastValidConfig + compare JSON.stringify to lastSavedRef — avoids extra state, matches JSON editor pattern"
  - "Save button disabled only when activeTab === 'json' && hasJsonError — form tab never blocks save (form always produces valid ThemeConfig)"

patterns-established:
  - "Two-editor tab coordination: each editor has its own ref; tab switch handler copies state between them imperatively"
  - "Unified save/discard/dirty: all state (both tabs) tracked at page level, not inside child editors"

requirements-completed:
  - FRMEDIT-01
  - FRMEDIT-02

# Metrics
duration: 2min
completed: 2026-03-18
---

# Phase 15 Plan 03: Theme Editor Tab Integration Summary

**JSON|Form tab toggle wired into themes.$themeId.edit.tsx with unified save/discard/dirty/block logic — both editors share one Save button, one isDirty indicator, and one navigation guard.**

## Performance

- **Duration:** ~2 min
- **Started:** 2026-03-18T07:10:56Z
- **Completed:** 2026-03-18T07:13:06Z
- **Tasks:** 2 (1 auto + 1 human-verify auto-approved)
- **Files modified:** 1

## Accomplishments
- Form tab is default on load; JSON tab available via Radix Tabs toggle
- Tab switch Form→JSON: serializes current form state into CodeMirror via `editorViewRef.current.dispatch`
- Tab switch JSON→Form: parses editor text and calls `formEditorRef.current.resetFromConfig`; if JSON is invalid, error banner appears and switch is aborted
- Single Save button reads from active tab: `formEditorRef.getConfig()` (form) or `editorView.state.doc.toString()` (JSON)
- Discard resets both JSON editor and form editor atomically to `lastSavedRef.current`
- isDirty tracked from both tabs; dot badge and `useBlocker` navigation guard apply universally
- All 74 vitest tests remain green

## Task Commits

Each task was committed atomically:

1. **Task 1: Add JSON|Form tab toggle and wire unified state** - `52a3da7` (feat)
2. **Task 2: Human verification** - auto-approved (auto_advance=true)

## Files Created/Modified
- `admin/src/routes/_tenant/themes.$themeId.edit.tsx` — modified to add Tabs component, ThemeFormEditor import, handleTabChange, handleFormConfigChange, updated handleSave/handleDiscard, DEFAULT_CONFIG constant

## Decisions Made

- **activeTab defaults to 'form':** Plan specified Form as the primary editing surface; JSON remains for power users.
- **Abort-on-invalid-JSON pattern:** `handleTabChange` returns early (without calling `setActiveTab`) when JSON→form parse fails. `formTabJsonError` banner is shown in the form tab's content area to explain why the switch did not occur.
- **Save button disabled only on JSON error:** Form tab always produces a valid ThemeConfig via `formEditorRef.getConfig()`, so the save button is never disabled when the form tab is active.
- **`handleFormConfigChange` for dirty detection:** Compares `JSON.stringify(config, null, 2)` to `lastSavedRef.current` — mirrors the JSON tab's `text !== lastSavedRef.current` approach, keeping dirty logic uniform.

## Deviations from Plan

None — plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None — no external service configuration required.

## Next Phase Readiness

- Phase 15 complete: form-based theme editor fully wired with tab toggle, unified save/discard/dirty/block
- All three plans (01-utils, 02-components, 03-integration) executed successfully
- Ready for next milestone phase

---
*Phase: 15-form-based-theme-editor*
*Completed: 2026-03-18*
