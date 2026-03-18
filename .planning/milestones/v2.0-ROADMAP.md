# Roadmap: WalletStudentID

## Milestones

- ✅ **v1.0 MVP** — Phases 1-5 (shipped 2026-03-07)
- ✅ **v1.1 Bulk Operations + Cert Alerting** — Phases 6-7 (shipped 2026-03-11)
- ✅ **v1.5 Admin Web UI** — Phases 8-11 (shipped 2026-03-16)
- 🚧 **v2.0 Get Visual** — Phases 12-15 (in progress)

## Phases

<details>
<summary>✅ v1.0 MVP (Phases 1-5) — SHIPPED 2026-03-07</summary>

- [x] Phase 1: Multi-Tenant API Foundation (4/4 plans) — completed 2026-03-03
- [x] Phase 2: Theme System (4/4 plans) — completed 2026-03-03
- [x] Phase 3: Dual-Platform Pass Generation (5/5 plans) — completed 2026-03-06
- [x] Phase 4: Apple Callback Web Service (3/3 plans) — completed 2026-03-06
- [x] Phase 5: Pass Lifecycle + Google Callbacks (3/3 plans) — completed 2026-03-06

Full phase details: .planning/milestones/v1.0-ROADMAP.md

</details>

<details>
<summary>✅ v1.1 Bulk Operations + Cert Alerting (Phases 6-7) — SHIPPED 2026-03-11</summary>

- [x] Phase 6: Bulk Pass Operations (6/6 plans) — completed 2026-03-09
- [x] Phase 7: Certificate Expiration Alerting (5/5 plans) — completed 2026-03-10

Full phase details: .planning/milestones/v1.1-ROADMAP.md

</details>

<details>
<summary>✅ v1.5 Admin Web UI (Phases 8-11) — SHIPPED 2026-03-16</summary>

- [x] Phase 8: Infrastructure Plumbing (2/2 plans) — completed 2026-03-13
- [x] Phase 9: Admin Authentication (3/3 plans) — completed 2026-03-13
- [x] Phase 10: Platform Admin Features (8/8 plans) — completed 2026-03-15
- [x] Phase 11: Tenant Admin Features (4/4 plans) — completed 2026-03-16

Full phase details: .planning/milestones/v1.5-ROADMAP.md

</details>

### 🚧 v2.0 Get Visual (In Progress)

**Milestone Goal:** Add live pass preview and visual theme/pass editing to the tenant admin UI — replacing JSON-only workflows with interactive editors.

- [x] **Phase 12: Preview Widget Foundation** - Pure React/CSS pass card mockups for Apple and Google, tabbed with front/back toggle (completed 2026-03-17)
- [x] **Phase 13: JSON Theme Editor** - CodeMirror 6 JSON editor side-by-side with live preview, plus admin theme API routes backend (completed 2026-03-17)
- [x] **Phase 14: Pass Field Editor + Push** - Editable student fields on pass detail page with live preview and push-to-device (completed 2026-03-17)
- [x] **Phase 15: Form-Based Theme Editor** - Dropdown/input form editor for themes with live preview; no JSON required (completed 2026-03-18)

## Phase Details

### Phase 12: Preview Widget Foundation
**Goal**: Tenant admins can see a live mockup of both Apple and Google pass cards, switching between platforms and Apple front/back faces
**Depends on**: Phase 11 (v1.5 admin UI foundation)
**Requirements**: PREV-01, PREV-02, PREV-03, PREV-04
**Success Criteria** (what must be TRUE):
  1. An Apple pass card mockup renders with correct aspect ratio, header/primary/secondary/auxiliary field zones, a QR code placeholder, and colors drawn from the current ThemeConfig
  2. A Google Wallet card mockup renders with a header strip, hero image band, and textModulesData rows
  3. A tab toggle switches between the Apple and Google previews without page navigation
  4. An Apple front/back toggle flips the Apple card to show the back fields list and back to the front face
  5. The widget accepts ThemeConfig as props with no API calls — it renders correctly when given hardcoded test data
**Plans**: 2 plans

Plans:
- [ ] 12-01-PLAN.md — Port renderers to admin frontend with Vitest test infrastructure and studentData override
- [ ] 12-02-PLAN.md — Build Apple/Google card components and PassPreviewWidget with tabs and face toggle

### Phase 13: JSON Theme Editor
**Goal**: Tenant admins can edit a theme's JSON config in a code editor with live preview alongside, save changes, and discard to revert — with the backend admin API routes to persist saves
**Depends on**: Phase 12
**Requirements**: JSEDIT-01, JSEDIT-02
**Success Criteria** (what must be TRUE):
  1. A CodeMirror 6 editor shows the current theme JSON with syntax highlighting and inline lint error markers for invalid JSON
  2. The pass preview updates in real time as the admin types valid JSON (parse errors keep the last valid preview with a non-blocking "Fix JSON errors to update preview" message)
  3. A dot badge appears on the Save button when the editor content differs from the last saved state
  4. Clicking Discard reverts the editor to the last saved theme JSON
  5. Navigating away with unsaved changes triggers a confirmation guard (useBlocker) before leaving the page
**Plans**: 3 plans

Plans:
- [ ] 13-01-PLAN.md — Backend admin API routes for themes (adminApiThemesRoutes, TDD)
- [ ] 13-02-PLAN.md — Themes nav link, layout route, and themes list page
- [ ] 13-03-PLAN.md — JSON editor page with CodeMirror 6, live preview, save/discard, navigation guard

### Phase 14: Pass Field Editor + Push
**Goal**: Tenant admins can edit student data fields directly on the pass detail page, see a live preview of how the pass will look, and push the update to the student's installed pass
**Depends on**: Phase 12
**Requirements**: PEDIT-01, PEDIT-02, PEDIT-03
**Success Criteria** (what must be TRUE):
  1. All student data fields on the pass detail page are editable inline, pre-populated with current pass values
  2. Modified fields are visually highlighted before saving, distinguishing changed values from unchanged ones
  3. A "Save + Push" button opens a confirmation dialog explaining that the update will be sent to the student's device
  4. After confirming, the pass data is saved to the database and a push notification is sent; the UI conveys that device update may take ~30 seconds (not instant delivery confirmation)
**Plans**: 2 plans

Plans:
- [ ] 14-01-PLAN.md — TDD: PATCH /admin/api/passes/:id backend endpoint (thin wrapper over updatePass)
- [ ] 14-02-PLAN.md — Frontend: full pass detail page rework with editable fields, 60/40 layout, live preview, Save + Push

### Phase 15: Form-Based Theme Editor
**Goal**: Tenant admins can edit a theme's field positions, colors, and image URLs through a form UI — with live preview — without touching JSON
**Depends on**: Phase 13
**Requirements**: FRMEDIT-01, FRMEDIT-02
**Success Criteria** (what must be TRUE):
  1. Dropdowns allow assigning student data fields to canonical pass positions (header, primary, secondary, auxiliary, back), with per-position count limits shown inline
  2. Color picker inputs (background, foreground, label) accept hex values and update the live pass preview immediately
  3. Image URL inputs (logo, icon, hero) show an inline error fallback when the URL cannot be loaded
  4. Saving from the form sends the complete ThemeConfig (deep merge with existing data) — editing only colors leaves positions and overrides intact
**Plans**: 3 plans

Plans:
- [ ] 15-01-PLAN.md — Install react-hook-form; TDD utility layer (formToThemeConfig, themeConfigToForm, isValidHex)
- [ ] 15-02-PLAN.md — Build ThemeFormEditor and sub-components (PositionSection, FieldSlotRow, ColorRow, ImageUrlRow)
- [ ] 15-03-PLAN.md — Wire ThemeFormEditor into theme edit page with JSON|Form tab toggle and unified save/dirty/discard

## Progress

| Phase | Milestone | Plans Complete | Status | Completed |
|-------|-----------|----------------|--------|-----------|
| 1. Multi-Tenant API Foundation | v1.0 | 4/4 | Complete | 2026-03-03 |
| 2. Theme System | v1.0 | 4/4 | Complete | 2026-03-03 |
| 3. Dual-Platform Pass Generation | v1.0 | 5/5 | Complete | 2026-03-06 |
| 4. Apple Callback Web Service | v1.0 | 3/3 | Complete | 2026-03-06 |
| 5. Pass Lifecycle + Google Callbacks | v1.0 | 3/3 | Complete | 2026-03-06 |
| 6. Bulk Pass Operations | v1.1 | 6/6 | Complete | 2026-03-09 |
| 7. Certificate Expiration Alerting | v1.1 | 5/5 | Complete | 2026-03-10 |
| 8. Infrastructure Plumbing | v1.5 | 2/2 | Complete | 2026-03-13 |
| 9. Admin Authentication | v1.5 | 3/3 | Complete | 2026-03-13 |
| 10. Platform Admin Features | v1.5 | 8/8 | Complete | 2026-03-15 |
| 11. Tenant Admin Features | v1.5 | 4/4 | Complete | 2026-03-16 |
| 12. Preview Widget Foundation | 2/2 | Complete    | 2026-03-17 | - |
| 13. JSON Theme Editor | 3/3 | Complete    | 2026-03-17 | - |
| 14. Pass Field Editor + Push | 2/2 | Complete   | 2026-03-17 | - |
| 15. Form-Based Theme Editor | 3/3 | Complete   | 2026-03-18 | - |
