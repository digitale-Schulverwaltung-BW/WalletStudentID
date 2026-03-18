---
phase: 15-form-based-theme-editor
plan: 02
subsystem: admin-frontend
tags: [react, react-hook-form, theme-editor, tailwind, typescript, forwardRef]

# Dependency graph
requires:
  - phase: 15-01
    provides: theme-form-utils.ts (formToThemeConfig, themeConfigToForm, POSITION_CAPS, types)
provides:
  - FieldSlotRow.tsx — single slot row (native select, label input, remove button)
  - ColorRow.tsx — bidirectional color swatch + hex text input
  - ImageUrlRow.tsx — URL input with idle/ok/error probe image feedback
  - PositionSection.tsx — position group with count badge, combined-field read-only rows, editable rows
  - ThemeFormEditor.tsx — full form tab, forwardRef with ThemeFormEditorHandle
affects:
  - admin/src/routes/_tenant/themes.$themeId.edit.tsx (Plan 03 — imports ThemeFormEditor)

# Tech tracking
tech-stack:
  added: []
  patterns:
    - forwardRef + useImperativeHandle for ThemeFormEditorHandle (getConfig / resetFromConfig)
    - Seed-once useEffect (empty deps) to initialize RHF from config on mount
    - Color and image state managed independently from RHF; call onConfigChange directly
    - Static Tailwind classes only — no dynamic class construction at runtime (Tailwind v4 rule)
    - CombinedSlots side-channel passed through to formToThemeConfig to preserve combined fields

key-files:
  created:
    - admin/src/components/theme-editor/FieldSlotRow.tsx
    - admin/src/components/theme-editor/ColorRow.tsx
    - admin/src/components/theme-editor/ImageUrlRow.tsx
    - admin/src/components/theme-editor/PositionSection.tsx
    - admin/src/components/theme-editor/ThemeFormEditor.tsx

key-decisions:
  - "ThemeFormEditor exported as forwardRef component; ThemeFormEditorHandle provides getConfig and resetFromConfig for Plan 03 tab-switch integration"
  - "Color and image inputs managed outside RHF (useState) and call onConfigChange directly — allows immediate live preview updates without form submission"
  - "Static border-red-500 class on invalid hex (ColorRow) — avoids dynamic Tailwind class construction per Tailwind v4 rule"
  - "buildCurrentConfig() helper encapsulates the full config assembly from RHF values + color/image state, used by handleFormChange, color/image handlers, and the imperative handle"

patterns-established:
  - "makeImageChangeHandler factory: builds an image-change handler that updates one URL state while reading the other three from closure"
  - "PositionSection disableAdd prop: caller computes the combined sec+aux logic; PositionSection stays stateless about it"

requirements-completed:
  - FRMEDIT-01
  - FRMEDIT-02

# Metrics
duration: 7min
completed: 2026-03-18
---

# Phase 15 Plan 02: Form Component Layer Summary

**Five React components for the form-based theme editor: FieldSlotRow, ColorRow, ImageUrlRow, PositionSection, and ThemeFormEditor (forwardRef with ThemeFormEditorHandle) — all wired to react-hook-form and producing live ThemeConfig previews.**

## Performance

- **Duration:** ~7 min
- **Started:** 2026-03-18T07:05:00Z
- **Completed:** 2026-03-18T07:12:00Z
- **Tasks:** 2
- **Files modified:** 5

## Accomplishments
- Built three focused sub-components (FieldSlotRow, ColorRow, ImageUrlRow) as purely controlled components
- Built PositionSection with count badge, combined-field read-only rows, and per-position cap enforcement
- Built ThemeFormEditor as a forwardRef component with imperative handle for Plan 03 tab-switch integration
- Seed-once pattern (empty-deps useEffect) initializes RHF from ThemeConfig on mount without infinite loops
- Combined sec+aux cap (max 4) enforced inline; note rendered between secondary and auxiliary sections
- All 14 Plan 01 vitest tests remain green post-implementation

## Task Commits

Each task was committed atomically:

1. **Task 1: Build FieldSlotRow, ColorRow, ImageUrlRow** - `592bf6b` (feat)
2. **Task 2: Build PositionSection and ThemeFormEditor** - `74bedfe` (feat)

## Files Created/Modified
- `admin/src/components/theme-editor/FieldSlotRow.tsx` — single editable slot row: native select + label input + remove button, bound via useController
- `admin/src/components/theme-editor/ColorRow.tsx` — color input pair: native color swatch (immediate) + hex text input (buffered), red border on invalid hex
- `admin/src/components/theme-editor/ImageUrlRow.tsx` — URL input with hidden probe img; shows thumbnail on load success, error message on failure
- `admin/src/components/theme-editor/PositionSection.tsx` — position group with count badge (yellow at cap), combined-field read-only rows, editable slot rows, and add button
- `admin/src/components/theme-editor/ThemeFormEditor.tsx` — full form tab component; forwardRef exposing ThemeFormEditorHandle; five useFieldArray hooks; live onConfigChange via form onChange; color/image state independently managed

## Decisions Made

- **forwardRef + ThemeFormEditorHandle:** Plan specified imperative handle for Plan 03's tab-switch integration. `getConfig()` assembles the current ThemeConfig from form values and color/image state; `resetFromConfig()` calls both `reset(formValues)` and updates all color/image state.
- **Color/image outside RHF:** These scalar states don't benefit from field-array mechanics and need to fire `onConfigChange` immediately on every change (live preview). Keeping them as `useState` avoids the overhead of watching RHF field paths.
- **Static `border-red-500`:** ColorRow applies the Tailwind class statically using a ternary on className string — the class name itself is never constructed dynamically, satisfying the Tailwind v4 constraint.
- **`buildCurrentConfig` helper:** Centralizes assembly of the ThemeConfig from all state sources (RHF `getValues()`, `combinedSlots`, and color/image `useState` values) to avoid duplication across the imperative handle and form/color/image change handlers.

## Deviations from Plan

None — plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None — no external service configuration required.

## Next Phase Readiness

- All five component files compile cleanly with zero TypeScript errors
- ThemeFormEditor exports both the component and ThemeFormEditorHandle interface
- Ready for Plan 03: wiring ThemeFormEditor into the themes.$themeId.edit.tsx route with tab integration

---
*Phase: 15-form-based-theme-editor*
*Completed: 2026-03-18*
