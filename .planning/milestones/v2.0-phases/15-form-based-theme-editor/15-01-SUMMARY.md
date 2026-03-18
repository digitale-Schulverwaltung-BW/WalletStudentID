---
phase: 15-form-based-theme-editor
plan: 01
subsystem: admin-frontend
tags: [tdd, react-hook-form, theme-editor, serialization, utilities]
dependency_graph:
  requires: []
  provides:
    - theme-form-utils.ts (formToThemeConfig, themeConfigToForm, isValidHex, POSITION_CAPS, types)
    - react-hook-form installed in admin/
  affects:
    - admin/src/components/theme-editor/ThemeFormEditor.tsx (Plan 02 — uses these utilities)
tech_stack:
  added:
    - react-hook-form ^7.71.2
  patterns:
    - TDD red-green cycle (vitest, node environment)
    - CombinedSlots extraction pattern — combined-field CanonicalFields extracted with originalIndex, re-inserted at correct position on serialize
    - Omit-empty-label pattern — label key only written when non-empty string
key_files:
  created:
    - admin/src/components/theme-editor/theme-form-utils.ts
    - admin/src/components/theme-editor/ThemeFormEditor.test.ts
  modified:
    - admin/package.json
    - package-lock.json
decisions:
  - "react-hook-form v7.71.2 resolved (latest v7.x at install time); no version pinning per plan"
  - "CombinedSlotEntry.originalIndex preserved through themeConfigToForm → formToThemeConfig round-trip to ensure combined fields stay at their original array positions"
  - "images key omitted entirely from ThemeConfig output when all URL fields are empty strings"
  - "label key omitted from CanonicalField output when label is empty string (mirrors existing ThemeConfig conventions)"
metrics:
  duration: "~3 minutes"
  completed: "2026-03-18"
  tasks_completed: 2
  files_changed: 4
---

# Phase 15 Plan 01: theme-form-utils Utility Layer Summary

**One-liner:** Pure serialization utilities (formToThemeConfig / themeConfigToForm) + react-hook-form installation for the form-based theme editor, validated by 14 TDD vitest tests.

## What Was Built

Installed react-hook-form v7 and built the foundational pure-function utility layer that powers the form-based theme editor. No UI was built in this plan — this is deliberately the pure-logic-first plan before any React components are written.

**theme-form-utils.ts** exports:
- **Types:** `FormValues`, `SlotValue`, `CombinedSlotEntry`, `CombinedSlots`, `PositionName`
- **Constants:** `POSITION_CAPS` (per-position Apple Wallet caps), `SEC_AUX_COMBINED_MAX` (4), `DEFAULT_SLOT`, `STUDENT_FIELD_OPTIONS`
- **Guards:** `isCombinedField` — distinguishes `{ fields: [...] }` from `{ field: "..." }` CanonicalFields
- **Validators:** `isValidHex` — validates `/^#[0-9a-fA-F]{6}$/`
- **Serializers:** `themeConfigToForm`, `formToThemeConfig`

**ThemeFormEditor.test.ts** — 14 tests across 3 describe blocks, all green:
- `formToThemeConfig`: positions serialization, color/image mapping, combined-field preservation, apple_overrides/google_overrides passthrough
- `themeConfigToForm`: partitioning, colors, empty positions graceful handling, field classification
- `isValidHex`: valid/invalid hex patterns

## Key Design Decisions

**CombinedSlots extraction pattern:** Combined-field CanonicalFields (`{ fields: [...] }`) are extracted into a `CombinedSlots` side-channel with their `originalIndex`. On `formToThemeConfig`, they are re-inserted at their `originalIndex` positions; editable slots fill the remaining gaps in order. This ensures combined fields survive a round-trip through the form without being dropped, reordered, or corrupted.

**Omit-empty-label:** When a `SlotValue.label` is an empty string, the `label` key is omitted from the output CanonicalField entirely, keeping ThemeConfig clean.

**Omit-empty-images:** When all image URL fields are empty, the `images` key is omitted from ThemeConfig output.

## Commits

| Task | Commit | Description |
|------|--------|-------------|
| 1 - Install react-hook-form | bf75ea2 | `chore(15-01): install react-hook-form v7` |
| 2 - RED tests | 67ff052 | `test(15-01): add failing tests for theme-form-utils` |
| 2 - GREEN implementation | 8018f1d | `feat(15-01): implement theme-form-utils with formToThemeConfig and themeConfigToForm` |

## Deviations from Plan

None — plan executed exactly as written.

## Self-Check: PASSED

- [x] `admin/src/components/theme-editor/theme-form-utils.ts` — EXISTS
- [x] `admin/src/components/theme-editor/ThemeFormEditor.test.ts` — EXISTS
- [x] Commit bf75ea2 — FOUND
- [x] Commit 67ff052 — FOUND
- [x] Commit 8018f1d — FOUND
- [x] All 14 vitest tests pass
- [x] TypeScript: no errors
- [x] react-hook-form ^7.71.2 in admin/package.json
