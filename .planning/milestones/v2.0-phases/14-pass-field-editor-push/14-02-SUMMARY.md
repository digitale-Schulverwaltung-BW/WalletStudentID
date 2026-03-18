---
phase: 14-pass-field-editor-push
plan: 02
subsystem: ui
tags: [react, tanstack-router, tanstack-query, sonner, tailwind, pass-preview]

# Dependency graph
requires:
  - phase: 12-preview-widget-foundation
    provides: PassPreviewWidget, ThemeConfig, StudentFieldName types
  - phase: 14-pass-field-editor-push-plan-01
    provides: PATCH /admin/api/passes/:id backend endpoint
provides:
  - Full pass detail page with inline editable student fields and live pass preview
  - Save + Push confirmation flow with Sonner toast feedback
  - useBlocker navigation guard on dirty form state
  - Amber ring field-level dirty indicators and dot badge on Save + Push button
affects: [phase-15]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - seed-once form state with empty-check guard on useEffect
    - isDirty computed inline (no useEffect) from formValues vs initialValues
    - sequential useQuery with enabled: !!pass?.themeId for dependent data
    - static Tailwind ring classes (ring-2 ring-amber-400 ring-offset-1) — no template literals

key-files:
  created: []
  modified:
    - admin/src/routes/_tenant/passes.$passId.tsx

key-decisions:
  - "seed-once form pattern: useEffect with Object.keys(formValues).length === 0 guard prevents re-seed on re-render"
  - "isDirty computed inline via Object.keys(formValues).some() — avoids extra useState + useEffect"
  - "sequential theme query (enabled: !!pass?.themeId) loads only after pass data arrives — no parallel waterfall"
  - "static Tailwind ring classes used for dirty indicator — Tailwind v4 cannot generate dynamic utility classes at runtime"

patterns-established:
  - "Seed-once pattern: seed form state once when data arrives using empty-check guard on existing state"
  - "Inline isDirty: derive dirty boolean directly in render body from formValues vs initialValues comparison"
  - "Static dirty ring: className={condition ? 'ring-2 ring-amber-400 ring-offset-1' : ''} — full class strings only"

requirements-completed: [PEDIT-01, PEDIT-02, PEDIT-03]

# Metrics
duration: 5min
completed: 2026-03-17
---

# Phase 14 Plan 02: Pass Field Editor Summary

**Pass detail page reworked with always-editable student fields (including image URLs), 60/40 split layout with live PassPreviewWidget, sticky Save + Push with confirmation dialog and Sonner toasts, field-level amber ring dirty indicators, useBlocker navigation guard, and Discard button**

## Performance

- **Duration:** 5 min
- **Started:** 2026-03-17T14:19:43Z
- **Completed:** 2026-03-17T14:24:00Z
- **Tasks:** 1 (+ 1 auto-approved human-verify checkpoint)
- **Files modified:** 1

## Accomplishments

- Full replacement of passes.$passId.tsx: single-column read-only view replaced with 60/40 split editable form
- PassPreviewWidget integrated in right 40% pane, fed by formValues on every keystroke (no debounce)
- Save + Push mutation fires PATCH /admin/api/passes/:id; success clears dirty state and shows Sonner toast
- useBlocker navigation guard blocks routing away with unsaved changes (Stay/Leave dialog)
- HIDDEN_STUDENT_KEYS reduced to only 'authToken' — all image URL fields now editable

## Task Commits

Each task was committed atomically:

1. **Task 1: Rework pass detail page with editable fields, 60/40 layout, and sticky header** - `ed6c969` (feat)
2. **Task 2: Verify pass field editor end-to-end in browser** - auto-approved (checkpoint:human-verify, auto_advance=true)

**Plan metadata:** (docs commit below)

## Files Created/Modified

- `admin/src/routes/_tenant/passes.$passId.tsx` - Full rework: editable fields, 60/40 split, sticky header, live preview, save mutation, navigation guard

## Decisions Made

- Seed-once pattern with empty-check guard: `if (pass && Object.keys(formValues).length === 0)` prevents accidental re-seed when component re-renders
- isDirty derived inline: `Object.keys(formValues).some(k => formValues[k] !== initialValues[k])` — no extra state needed
- Static Tailwind dirty ring: full class string `'ring-2 ring-amber-400 ring-offset-1'` — Tailwind v4 cannot generate dynamic utility classes
- Sequential theme query with `enabled: !!pass?.themeId` — loads theme only after pass data resolves

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- PEDIT-01, PEDIT-02, PEDIT-03 all complete
- Phase 14 is fully delivered; admin can edit student fields and push updates to installed passes
- Phase 15 can proceed: react-hook-form useFieldArray behavior with position-constrained repeaters still needs verification during planning

---
*Phase: 14-pass-field-editor-push*
*Completed: 2026-03-17*
