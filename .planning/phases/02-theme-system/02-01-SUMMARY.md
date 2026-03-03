---
phase: 02-theme-system
plan: "01"
subsystem: api
tags: [typescript, apple-wallet, google-wallet, renderers, theme-system, type-definitions]

# Dependency graph
requires:
  - phase: 01-multi-tenant-api-foundation
    provides: "Project structure, TypeScript ESM patterns, errors.ts hierarchy"
provides:
  - "ThemeConfig, CanonicalField, StudentFieldName, ApplePassPreview, GooglePassPreview, RenderingPreview, ApplePassField type definitions"
  - "renderApplePreview() — pure function producing Apple pass.json preview with rgb() colors"
  - "renderGooglePreview() — pure function producing Google GenericObject preview with hex color and explicit canonical textModulesData ordering"
affects: [02-02, 02-03, 03-pass-generation]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Pure renderer functions (no class state, no side effects) — take ThemeConfig, return platform-specific preview"
    - "hexToRgb helper for Apple color conversion (hex -> rgb() format)"
    - "humanize helper for snake_case -> Title Case field label defaults"
    - "Explicit canonical ordering for Google textModulesData (secondary -> auxiliary -> back) — never Object.entries()"
    - "Protected field stripping before apple_overrides merge (barcode, passTypeIdentifier, serialNumber)"
    - "Placeholder map for preview output with realistic sample data"

key-files:
  created:
    - src/lib/renderers/types.ts
    - src/lib/renderers/apple.renderer.ts
    - src/lib/renderers/google.renderer.ts
  modified: []

key-decisions:
  - "humanize/PLACEHOLDER kept in each renderer file as implementation details — not exported from types.ts (types.ts is purely type definitions)"
  - "Apple generic object only includes position keys that have values — undefined fields are omitted entirely (no undefined keys in output)"
  - "Protected apple_overrides fields stripped via shallow copy + delete before Object.assign merge — barcode is a system field per CONTEXT.md"
  - "Google cardTitle hardcoded as 'Student ID' system constant — NOT populated from positions.header (Pitfall 6 from RESEARCH.md)"
  - "images field made optional on ThemeConfig (images?: {...}) — themes without image references are valid"

patterns-established:
  - "Renderer pure function pattern: (config: ThemeConfig) => PlatformPreview — no class, no state, no side effects"
  - "Explicit canonical iteration order for Google: for secondary, for auxiliary, for back — never Object.entries()"

requirements-completed: [THEME-01, THEME-03, THEME-05, THEME-06, THEME-07, THEME-08]

# Metrics
duration: 2min
completed: 2026-03-03
---

# Phase 2 Plan 01: Renderer Type Definitions and Dual-Platform Renderers Summary

**ThemeConfig canonical type abstraction with pure Apple pass.json renderer (hex->rgb() conversion) and Google GenericObject renderer (explicit textModulesData ordering)**

## Performance

- **Duration:** 2 min
- **Started:** 2026-03-03T14:04:51Z
- **Completed:** 2026-03-03T14:07:44Z
- **Tasks:** 2
- **Files modified:** 3 created

## Accomplishments
- Created `src/lib/renderers/types.ts` with all 7 exported type definitions (StudentFieldName, CanonicalField, ThemeConfig, ApplePassField, ApplePassPreview, GooglePassPreview, RenderingPreview)
- Created `src/lib/renderers/apple.renderer.ts` with `renderApplePreview()` — hex->rgb() conversion, position-to-field-array mapping, protected field stripping from apple_overrides
- Created `src/lib/renderers/google.renderer.ts` with `renderGooglePreview()` — explicit canonical textModulesData ordering (secondary->auxiliary->back), cardTitle as system constant, hex color passed directly

## Task Commits

Each task was committed atomically:

1. **Task 1: Create renderer type definitions** - `cf47fad` (feat)
2. **Task 2: Create Apple and Google renderer functions** - `fcc67d9` (feat)

**Plan metadata:** (see final docs commit)

## Files Created/Modified
- `src/lib/renderers/types.ts` — Single source of truth for all theme system types: StudentFieldName union, CanonicalField, ThemeConfig, ApplePassField, ApplePassPreview, GooglePassPreview, RenderingPreview
- `src/lib/renderers/apple.renderer.ts` — Apple pass.json preview renderer: hexToRgb(), humanize(), PLACEHOLDER map, renderApplePreview()
- `src/lib/renderers/google.renderer.ts` — Google GenericObject preview renderer: humanize(), PLACEHOLDER map, lv() LocalizedString helper, renderGooglePreview()

## Decisions Made
- `humanize` and `PLACEHOLDER` are implementation details in each renderer file — not exported from `types.ts`. This keeps types.ts as a pure type-definition module.
- `images` field on `ThemeConfig` made optional (`images?: {...}`) — themes without image references are valid configurations; images are set later when assets are uploaded.
- Apple `generic` object built by conditional assignment (not spread) to ensure no undefined keys appear in the output object.
- Protected fields (barcode, passTypeIdentifier, serialNumber) stripped from `apple_overrides` via shallow copy before Object.assign merge, as these are system-controlled fields.
- Google `cardTitle` is hardcoded as system constant `'Student ID'`, not sourced from `positions.header` — per RESEARCH.md Pitfall 6 and CONTEXT.md documentation.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None — both renderers compiled and produced correct output on first attempt.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- All 3 renderer files exist and compile cleanly with no TypeScript errors
- `renderApplePreview()` and `renderGooglePreview()` are ready for use by the theme service and route validation preview in Plan 02-02
- Types are ready for Drizzle schema `.$type<ThemeConfig>()` annotation in the themes table (Plan 02-02)
- Both renderers can be imported from `./renderers/apple.renderer.js` and `./renderers/google.renderer.js` using ESM `.js` extensions

---
*Phase: 02-theme-system*
*Completed: 2026-03-03*
