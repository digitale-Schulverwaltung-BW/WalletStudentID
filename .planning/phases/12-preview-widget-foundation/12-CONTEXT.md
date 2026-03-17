# Phase 12: Preview Widget Foundation - Context

**Gathered:** 2026-03-17
**Status:** Ready for planning

<domain>
## Phase Boundary

Pure frontend React component that renders Apple Wallet and Google Wallet pass card mockups from a ThemeConfig object. Tabbed Apple/Google toggle, Apple front/back toggle. No API calls — the widget is prop-driven and renders client-side. This component is the shared visual dependency consumed by all three editor phases (13, 14, 15).

</domain>

<decisions>
## Implementation Decisions

### Card visual style
- Realistic mockups for both Apple and Google — recognizable at a glance as wallet passes
- Apple: rounded corners matching Apple's card radius, subtle shadow, correct field zone proportions (header, primary, secondary, auxiliary, QR area)
- Google: Material Design card shape, header strip band, correct text module row layout
- QR code area: styled placeholder square with QR icon — no generated QR code (no library dependency)
- Apple back face: flipped card with white/light background showing a labeled field list — mimics real Apple back face

### Image handling
- Show actual images from theme URLs (logo, hero, thumbnail, icon) in the preview
- Broken image URLs (404, CORS block): show a broken-image icon
- Missing/unconfigured images (no URL set): show a dashed empty slot with a label (e.g. "Add Logo", "Hero Image")

### Card sizing & layout
- Fixed card width ~320px (matches approximate device size)
- Tabs only — one card at a time, switch via Apple/Google tabs (no side-by-side view)
- Card floats on a neutral dark surface background — mimics wallet app, makes the card pop

### Preview data
- Use built-in placeholder values for theme preview (Jane Smith, JS2024, Example University)
- Widget accepts an optional `studentData` prop from day one — when provided, substitutes real values; when absent, uses placeholders
- Real data toggle UI is deferred to a later milestone; but the prop interface is ready for Phase 14 (pass field editing)

### Claude's Discretion
- Exact CSS for card shadows, border radius values, and spacing
- Apple field zone height proportions
- Google text module row styling details
- Animation approach for Apple front/back toggle (CSS flip, state swap, etc.)
- Empty position handling (positions with no fields configured)

</decisions>

<specifics>
## Specific Ideas

- Cards should look like the real thing at a glance — the admin should feel confident the preview represents what the student will see
- Neutral dark surface background gives a "showcase" feel, like viewing passes in the actual Wallet app

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets
- `src/lib/renderers/apple.renderer.ts`: `renderApplePreview(config: ThemeConfig)` — pure TS function, no external imports. Returns `ApplePassPreview` with field arrays, rgb() colors, barcode placeholder. Can be ported directly to admin frontend.
- `src/lib/renderers/google.renderer.ts`: `renderGooglePreview(config: ThemeConfig)` — pure TS function, no external imports. Returns `GooglePassPreview` with header, subheader, textModulesData[], hex colors. Can be ported directly.
- `src/lib/renderers/types.ts`: All type definitions — `ThemeConfig`, `ApplePassPreview`, `GooglePassPreview`, `CanonicalField`, `StudentFieldName`, `ApplePassField`. Must be duplicated into admin frontend.
- `admin/src/components/ui/tabs.tsx`: Existing Tabs component for Apple/Google toggle.
- `admin/src/components/ui/card.tsx`: Existing Card component — may be useful for the preview container.
- `admin/src/components/ui/badge.tsx`: Could be used for status indicators.

### Established Patterns
- Renderers use `PLACEHOLDER` record for realistic preview values (Jane Smith, JS2024, etc.)
- Apple renderer: `hexToRgb()` converts hex to `rgb(r, g, b)` for Apple colors
- Google renderer: `lv()` helper builds LocalizedString objects
- Google textModulesData built in explicit canonical order: secondary -> auxiliary -> back
- Apple positions: header max 1, primary max 1, secondary max 2, auxiliary max 2, back unlimited
- Both renderers handle undefined positions gracefully (omit from output)

### Integration Points
- Widget will be imported by Phase 13 (JSON editor page), Phase 14 (pass detail page), Phase 15 (form editor page)
- Widget receives `ThemeConfig` as primary prop — same type used by backend renderers
- Optional `studentData` prop (Record<StudentFieldName, string>) overrides PLACEHOLDER values
- TanStack Router file-based routing: new route files need `vite build` before `tsc -b`

</code_context>

<deferred>
## Deferred Ideas

- Real data toggle UI ("Preview with real student data" picker) — v2.1+ or later milestone
- Side-by-side Apple + Google view — deferred, tabs-only for v2.0
- Generated QR code in preview — deferred, placeholder square sufficient

</deferred>

---

*Phase: 12-preview-widget-foundation*
*Context gathered: 2026-03-17*
