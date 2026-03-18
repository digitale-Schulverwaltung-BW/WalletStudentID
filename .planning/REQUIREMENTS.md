# Requirements: WalletStudentID

**Defined:** 2026-03-16
**Core Value:** When a school management system creates a pass, the student receives working download links for both Apple and Google wallets

## v2.0 Requirements

Requirements for v2.0 "Get Visual" milestone. Each maps to roadmap phases.

### Preview Widget

- [x] **PREV-01**: Live Apple pass card mockup with correct aspect ratio, header/primary/secondary/auxiliary/back zones, QR placeholder, and colors from ThemeConfig
- [x] **PREV-02**: Live Google Wallet card mockup with header strip, hero image band, and textModulesData rows
- [x] **PREV-03**: Tabbed Apple/Google toggle to switch between platform previews
- [x] **PREV-04**: Apple front/back toggle to flip between front face and back fields

### JSON Theme Editor

- [x] **JSEDIT-01**: CodeMirror 6 JSON editor with syntax highlighting and lint errors, side-by-side with live pass preview
- [x] **JSEDIT-02**: Save with unsaved-changes indicator (dot badge), discard to revert, and navigation guard (useBlocker)

### Form Theme Editor

- [x] **FRMEDIT-01**: Field position dropdowns to assign fields to canonical positions with per-position count limits displayed inline
- [x] **FRMEDIT-02**: Color pickers (background, foreground, label) with hex input and image URL inputs with error fallback

### Pass Field Editor

- [x] **PEDIT-01**: Editable student data fields on pass detail page with live pass preview alongside
- [x] **PEDIT-02**: Save + Push button with confirmation dialog — PATCH pass data, triggers APNs push + Google Wallet update
- [x] **PEDIT-03**: Field-level change indicators highlighting modified fields before saving

## v2.1+ Requirements

Deferred to future release. Tracked but not in current roadmap.

### Editor Enhancements

- **ENHANCE-01**: Split-pane resizable layout for JSON editor (shadcn Resizable)
- **ENHANCE-02**: Drag-to-reorder fields within a position in form editor
- **ENHANCE-03**: Bidirectional JSON↔form editor state sync
- **ENHANCE-04**: Animated flip transition on Apple back face
- **ENHANCE-05**: Schema-aware JSON autocompletion via CodeMirror JSON schema plugin

## Out of Scope

Explicitly excluded. Documented to prevent scope creep.

| Feature | Reason |
|---------|--------|
| Server-side preview rendering | Preview is pure frontend; avoids auth mismatch and latency |
| Monaco Editor | React 19 stable incompatible; 10x larger bundle than CodeMirror 6 |
| Pixel-perfect pass replication | Apple controls fonts/spacing/chrome; mockup is approximate |
| Real-time collaborative editing | Single-tenant admin sessions; no multi-user editing needed |
| Image upload/hosting | Images provided as URLs; no server-side image processing |

## Traceability

Which phases cover which requirements. Updated during roadmap creation.

| Requirement | Phase | Status |
|-------------|-------|--------|
| PREV-01 | Phase 12 | Complete |
| PREV-02 | Phase 12 | Complete |
| PREV-03 | Phase 12 | Complete |
| PREV-04 | Phase 12 | Complete |
| JSEDIT-01 | Phase 13 | Complete |
| JSEDIT-02 | Phase 13 | Complete |
| FRMEDIT-01 | Phase 15 | Complete |
| FRMEDIT-02 | Phase 15 | Complete |
| PEDIT-01 | Phase 14 | Complete |
| PEDIT-02 | Phase 14 | Complete |
| PEDIT-03 | Phase 14 | Complete |

**Coverage:**
- v2.0 requirements: 11 total
- Mapped to phases: 11
- Unmapped: 0 ✓

---
*Requirements defined: 2026-03-16*
*Last updated: 2026-03-17 after roadmap creation (v2.0 phases 12-15 assigned)*
