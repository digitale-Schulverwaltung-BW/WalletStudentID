# Phase 2: Theme System - Context

**Gathered:** 2026-03-03
**Status:** Ready for planning

<domain>
## Phase Boundary

Define, validate, store, and render JSON-based theme configurations that map student data fields to abstract canonical positions. Themes translate to both Apple pass.json and Google PassObject structures. Pass generation using themes is Phase 3; this phase only covers theme authoring, validation, and renderer output.

</domain>

<decisions>
## Implementation Decisions

### Theme schema structure
- Colors stored as hex in the theme definition; renderers auto-convert (Apple receives `rgb()` format, Google receives hex)
- Images referenced as stored URL or asset key — image upload is a separate operation; themes stay lightweight
- Typography: full text styling exposed — foreground color, label color, and per-field label text overrides
- Theme controls BOTH which student fields appear AND how they appear; omitting a canonical position hides that field entirely
- QR code is a fixed system field — always present, always the barcode slot; renderers handle it automatically, not part of theme field mapping
- Optional `apple_overrides` and `google_overrides` blocks allowed for edge cases; abstract layer covers standard cases
- Apple pass type is always "generic" — a system-level constant, not a theme option
- Theme has a human-readable `name` field and optional `description`; these are stored alongside the config for management UI use

### Canonical position abstraction
- Five fixed canonical positions: `header`, `primary`, `secondary`, `auxiliary`, `back`
- Overflow is rejected at theme creation time — if a position has more fields than the platform allows (e.g., Apple generic: 1 header, 1 primary, 2 secondary, 3 auxiliary), validation fails with a clear error citing the platform constraint
- Google mapping is best-effort and documented per position (e.g., header → title, primary → hero text area, secondary/auxiliary → text modules); structural mismatches are handled by the renderer with documented behavior
- Available student data fields are the fixed set defined by Phase 3: `first_name`, `last_name`, `student_shortcode`, `birthdate`, `valid_from`, `valid_until`, `school_name`, `school_url`; theme mappings reference these field names

### Validation behavior
- Validation errors are field-level with platform context — error identifies the specific field, the constraint violated, and which platform (e.g., `primary.fields: Apple generic allows max 1 field, got 2`)
- Separate `POST /themes/validate` endpoint for dry-run validation — runs all checks and returns result without persisting anything
- Both the validate endpoint and the creation endpoint return a rendering preview in the response: the resulting Apple pass.json structure and Google PassObject structure with placeholder values substituted for student fields
- Validation is binary — valid or rejected; no warnings or partial-success states

### Theme mutability
- Themes are mutable; updates apply to future passes only — existing passes keep the field values from when they were generated
- Each tenant can mark one theme as the default; pass generation without an explicit `theme_id` uses the tenant default
- Theme deletion is soft — archived themes are not removed from the database; existing pass records retain valid theme references; archived themes cannot be used for new passes
- No draft/active states — themes are active immediately on creation; the validate endpoint serves the pre-creation testing need

### Claude's Discretion
- Exact database schema for theme storage and the archived status flag
- How the optional override blocks are structured and merged with abstract output in renderers
- Exact documented mapping table for canonical positions → Google Wallet slots

</decisions>

<specifics>
## Specific Ideas

- The validate endpoint exists specifically so operators can test a theme config before committing — it returns errors and a rendering preview, making it the primary authoring feedback loop before creation

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope.

</deferred>

---

*Phase: 02-theme-system*
*Context gathered: 2026-03-03*
