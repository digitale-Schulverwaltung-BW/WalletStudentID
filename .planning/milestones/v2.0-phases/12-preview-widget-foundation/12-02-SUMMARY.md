---
phase: 12-preview-widget-foundation
plan: 02
subsystem: ui
tags: [react, components, preview, apple-wallet, google-wallet, tabs]

# Dependency graph
requires:
  - "admin/src/lib/preview/types.ts — ThemeConfig, ApplePassPreview, GooglePassPreview"
  - "admin/src/lib/preview/apple.renderer.ts — renderApplePreview"
  - "admin/src/lib/preview/google.renderer.ts — renderGooglePreview"
  - "admin/src/components/ui/tabs.tsx — Tabs, TabsList, TabsTrigger, TabsContent"
  - "admin/src/lib/utils.ts — cn()"
provides:
  - "admin/src/components/pass-preview/PassPreviewWidget.tsx — Top-level widget with platform tabs and face toggle state"
  - "admin/src/components/pass-preview/ApplePassCard.tsx — Apple front face card with header/primary/secondary/auxiliary zones and QR placeholder"
  - "admin/src/components/pass-preview/AppleBackCard.tsx — Apple back face with white background and labeled field list"
  - "admin/src/components/pass-preview/GooglePassCard.tsx — Google Wallet card with header strip, hero band, and text module rows"
  - "admin/src/components/pass-preview/ImageSlot.tsx — Reusable image component with broken/empty state handling"
affects: [13, 14, 15]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Inline style for dynamic colors — all rgb()/hex theme colors via style={} attribute; no dynamic Tailwind class generation"
    - "Radix Tabs for platform toggle — external tab state managed by Radix; face toggle via useState"
    - "Pure renderer call in render body — renderApplePreview/renderGooglePreview called synchronously, no useEffect or memoization needed"
    - "ImageSlot three-state pattern — empty slot / broken error / loaded image via useState<boolean> broken flag"

key-files:
  created:
    - admin/src/components/pass-preview/ImageSlot.tsx
    - admin/src/components/pass-preview/ApplePassCard.tsx
    - admin/src/components/pass-preview/AppleBackCard.tsx
    - admin/src/components/pass-preview/GooglePassCard.tsx
    - admin/src/components/pass-preview/PassPreviewWidget.tsx
  modified: []

key-decisions:
  - "All dynamic theme colors use inline style={} — Tailwind v4 cannot generate runtime dynamic classes like text-[${color}]"
  - "Renderers called synchronously in render body — pure functions with no side effects; no useEffect or useMemo required"
  - "Face state reset on tab change — onValueChange resets face to 'front' when switching to Google tab to prevent stale Apple back-face state"
  - "Hero band only shown when images.hero is a string — undefined/absent hero skips the band entirely per plan spec"

requirements-completed: [PREV-01, PREV-02, PREV-03, PREV-04]

# Metrics
duration: 2min
completed: 2026-03-17
---

# Phase 12 Plan 02: Pass Preview UI Components — React card components for Apple and Google Wallet pass preview widget

**Five React components forming the complete pass preview widget with tabbed Apple/Google toggle, front/back face toggle, and graceful image slot handling**

## Performance

- **Duration:** 2 min
- **Started:** 2026-03-17T09:25:06Z
- **Completed:** 2026-03-17T09:27:09Z
- **Tasks:** 2 (+ 1 auto-approved checkpoint)
- **Files modified:** 5

## Accomplishments

- ImageSlot: three-state reusable image component (empty dashed slot, broken error icon via onError + useState, loaded image)
- ApplePassCard: header strip with logo/header field, primary zone with thumbnail, secondary/auxiliary rows (skipped when absent), QR placeholder, conditional flip button
- AppleBackCard: white back face with Show Front button and labeled field list
- GooglePassCard: hex-colored header strip with circular logo, optional hero band, text module rows, QR placeholder
- PassPreviewWidget: top-level component with Radix Tabs for platform switch, useState face toggle, synchronous renderer calls, face reset on tab change
- TypeScript: zero errors across all five files (`tsc --noEmit`)
- All 60 Plan 01 renderer tests still passing

## Task Commits

Each task was committed atomically:

1. **Task 1: Build ImageSlot helper and all card components** - `d0a3f55` (feat)
2. **Task 2: Assemble PassPreviewWidget with tabs and face toggle** - `37738f8` (feat)
3. **Task 3: Visual verification** - Auto-approved (auto_advance=true); TypeScript check confirmed

## Files Created/Modified

- `admin/src/components/pass-preview/ImageSlot.tsx` — Three-state image with empty/broken/loaded handling
- `admin/src/components/pass-preview/ApplePassCard.tsx` — Apple front face: header/primary/secondary/auxiliary/QR zones
- `admin/src/components/pass-preview/AppleBackCard.tsx` — Apple back face: white card with labeled back fields list
- `admin/src/components/pass-preview/GooglePassCard.tsx` — Google card: header strip + hero band + text modules + QR
- `admin/src/components/pass-preview/PassPreviewWidget.tsx` — Top-level widget: platform tabs + face toggle + renderer calls

## Decisions Made

- All dynamic theme colors (backgroundColor, foregroundColor, labelColor, hexBackgroundColor) applied via inline `style={}` — Tailwind v4 does not generate runtime dynamic utility classes
- Renderer functions called synchronously in render body (not useEffect) — they are pure data-transformation functions with no async requirements or DOM dependency
- `onValueChange` on Radix `<Tabs>` resets face to 'front' when switching to Google tab — prevents stale Apple back-face state persisting across tab switches
- Hero band in GooglePassCard only rendered when `images?.hero` is a string — undefined hero skips band entirely (per plan spec)

## Deviations from Plan

None — plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Phases 13 (JSON Theme Editor), 14 (Pass Field Editor), and 15 (Live Preview Integration) can all import `PassPreviewWidget` from `@/components/pass-preview/PassPreviewWidget`
- Widget is fully prop-driven: accepts `ThemeConfig` + optional `studentData` — zero API calls
- Both platform cards accept `images?: ThemeConfig['images']` for logo/hero/icon/thumbnail URL display

---
*Phase: 12-preview-widget-foundation*
*Completed: 2026-03-17*

## Self-Check: PASSED

- All 5 component files created: FOUND
- SUMMARY.md created: FOUND
- Task 1 commit d0a3f55: FOUND
- Task 2 commit 37738f8: FOUND
