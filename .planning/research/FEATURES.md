# Feature Landscape

**Domain:** Visual editing capabilities — live pass preview, JSON/form-based theme editing, pass field editing with push-to-device (v2.0 milestone)
**Project:** WalletStudentID — React + Vite SPA served at /admin
**Researched:** 2026-03-16
**Overall confidence:** HIGH (each individual pattern is well-established; complexity is in their composition)

---

## Scope

This file covers **v2.0 visual editing features only**. The backend API (v1.0–v1.5) is complete.
The existing theme system (`ThemeConfig`) is well-defined with typed positions, colors, images, and
overrides. The existing renderers (`renderApplePreview`, `renderGooglePreview`) already produce
structured preview data from a `ThemeConfig` — the frontend needs to consume and render this
visually.

Four capabilities are in scope:

- **VISUAL-01** — Live preview widget (Apple + Google mockup, tabbed, front/back)
- **VISUAL-02** — JSON text editor + live preview side-by-side for theme config
- **VISUAL-03** — Form-based theme editor (dropdowns/inputs/pickers) + live preview
- **VISUAL-04** — Pass field editing with live preview + push-to-device

---

## Feature Area 1: Live Preview Widget (VISUAL-01)

The widget consumes a `ThemeConfig` (or the preview data structures the renderers already return)
and renders a browser-faithful mockup of what the pass looks like on device.

### Apple Pass Layout Facts

Apple generic passes have a fixed field grid — positions are not arbitrary. The system enforces
this already via `ThemeConfig.positions`:

- **Header row** (top): logo (image) left, headerFields right (max 1 field)
- **Primary row**: primaryFields center-large (max 1 field, large text)
- **Secondary row**: secondaryFields left-to-right (max 2 fields)
- **Auxiliary row**: auxiliaryFields left-to-right (max 2 fields; combined sec+aux ≤ 4)
- **QR barcode** bottom center
- **Back**: flip side, unlimited fields in a scrollable list

Colors: `backgroundColor` fills the card body; `foregroundColor` is body text; `labelColor` is
label text (smaller, above the value).

**No custom fonts or font sizes** — Apple Wallet controls these. The preview widget must not
attempt to pixel-match fonts; visual hierarchy is what matters.

### Google Wallet Layout Facts

Google Generic Pass layout:
- **Header strip**: logo (upper left) + `cardTitle` ("Student ID", system constant) + `header` field
- **Subheader**: below header strip
- **Hero image**: full-width banner below header strip (when present)
- **textModulesData**: rows of label + value pairs (secondary → auxiliary → back order)
- **QR barcode** bottom

`hexBackgroundColor` fills the card. Google does not have a `labelColor` concept.

### Table Stakes

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Apple pass mockup card (correct proportions) | Preview is only useful if it approximates real layout | Medium | Fixed-width card with correct aspect ratio; approximate Apple Wallet chrome |
| Google pass mockup card | Both platforms ship together; preview must cover both | Medium | Different card shape and header layout from Apple |
| Tabbed platform toggle (Apple / Google) | Users manage both platforms; one tab per platform | Low | Use existing shadcn/ui Tabs component already in admin |
| Front/back toggle for Apple | Apple passes have a back face with additional fields | Low | Button or second tab within the Apple preview |
| Real placeholder data in fields | "Jane Smith" not "first_name" — preview must show realistic values | Low | Renderers already provide placeholder values |
| Colors applied from ThemeConfig | Background/foreground/label colors applied to mockup card | Low | CSS variables or inline styles driven by ThemeConfig.colors |
| Logo image displayed when present | Theme config may include a logo URL | Low | `<img>` tag with fallback placeholder when no logo URL |
| Empty-state when no fields configured | Preview must not break when positions are empty | Low | Show placeholder "No fields configured" text in position zones |

### Differentiators

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Hero image display in Google preview | Schools with a banner image see it in context | Low | Conditionally render heroImage band when `images.hero` is set |
| Thumbnail image in Apple preview | Completes Apple layout accuracy | Low | Small square image in correct position on Apple card |
| "Preview with real student data" toggle | See the pass with actual student field values vs placeholders | Medium | Requires picking a real pass from the list and substituting values |
| Animated flip transition for Apple back face | Visual clarity that front/back are two faces of the same card | Low | CSS transform: rotateY — cosmetic only; skip if polish budget is tight |

### Anti-Features

| Anti-Feature | Why Avoid | What to Do Instead |
|--------------|-----------|-------------------|
| Pixel-perfect Apple Wallet replication | Apple controls font rendering, precise spacing, system chrome — impossible in browser | Show correct layout proportions and visual zones; label it "approximate preview" |
| Rendering the actual .pkpass file in browser | Only Safari supports pkpass natively; not feasible cross-browser | Build a styled HTML/CSS mockup driven by the existing renderer preview data |
| Per-pixel barcode rendering | QR code in preview doesn't need to be scannable | Placeholder QR image or simplified visual indicator is sufficient |
| Dynamic resize to match device screen size | Adds complexity; adds no operational value | Fixed card width appropriate for the admin UI column width |

### Dependencies

```
ThemeConfig → renderApplePreview / renderGooglePreview → ApplePassPreview / GooglePassPreview
Preview widget consumes ApplePassPreview | GooglePassPreview (no new backend calls needed)
```

The renderers already exist on the backend. The preview widget can either:
1. Call `POST /admin/api/themes/validate` (existing endpoint) and consume the returned preview
2. Re-implement the mapping logic client-side (simpler, no round-trip, but duplicates logic)

Option 1 is recommended — keeps the backend as the single source of truth for rendering logic.

---

## Feature Area 2: JSON Text Editor + Live Preview (VISUAL-02)

Side-by-side layout: left pane is a JSON text editor with syntax highlighting and validation; right
pane is the live preview widget (VISUAL-01) updating as the user types.

### Table Stakes

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| JSON syntax highlighting | Without this a "code editor" is just a textarea | Low | CodeMirror 6 with @codemirror/lang-json; ~300 KB vs Monaco's ~2.4 MB |
| JSON syntax error indicator | User must know when their JSON is invalid before saving | Low | CodeMirror built-in linting; show error gutter marker |
| Debounced preview update | Prevent API call on every keystroke | Low | 400–600 ms debounce; call validate endpoint only on syntactically valid JSON |
| Save button (disabled when invalid JSON) | Prevent saving broken config | Low | Disable if JSON parse fails client-side |
| Discard / reset to saved state | Escape hatch for edits gone wrong | Low | Button resets editor content to last saved ThemeConfig |
| Schema validation error display | Surface Apple constraint violations (e.g. "max 1 header field") | Medium | Backend validate endpoint returns structured errors; display inline |
| Split-pane layout | Both editor and preview visible simultaneously | Low | shadcn/ui Resizable (built on react-resizable-panels) matches existing Tailwind v4 stack |

### Differentiators

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| JSON format button | Normalize whitespace/indentation with one click | Low | JSON.stringify(JSON.parse(value), null, 2) |
| Schema-aware autocompletion | Reduce typos in field names like "first_name" | Medium | Requires CodeMirror JSON schema plugin; adds setup complexity |
| Unsaved changes indicator | Prevent accidental navigation away | Low | Compare editor content to saved config; show dot badge on Save button |

### Anti-Features

| Anti-Feature | Why Avoid | What to Do Instead |
|--------------|-----------|-------------------|
| Monaco Editor | ~2.4 MB JS download; adds 40%+ to page weight for a feature used occasionally by admins | Use CodeMirror 6 (~300 KB modular) — same JSON + linting experience at a fraction of the size |
| Auto-save on every valid change | Accidental intermediate states get saved to DB | Save explicitly via button; auto-save is fine for the preview but not for persistence |
| Diff view vs previous saved state | Nice but complex; not needed for operational theme editing | Show reset button instead |
| Inline `apple_overrides` / `google_overrides` editing | Power-user escape hatch; complex to validate | Allow editing but show a warning banner "advanced — may break pass generation" |

### Dependencies

```
VISUAL-01 (preview widget) — must exist before JSON editor preview pane is useful
POST /admin/api/themes/:id/validate (or similar) — for live preview during edit
PATCH /admin/api/themes/:id — for saving the updated config
ThemeConfig TypeScript type — must be importable in the admin frontend for JSON validation
```

---

## Feature Area 3: Form-Based Theme Editor + Live Preview (VISUAL-03)

Structured form with dropdowns, color pickers, and inputs for each part of ThemeConfig. No JSON
required. Suitable for school staff who are not developers. Live preview updates as fields change.

### ThemeConfig Form Sections

The `ThemeConfig` structure maps directly to form sections:

1. **Positions section** — For each position (header, primary, secondary, auxiliary, back): a
   repeater UI to add/remove fields; each row is a dropdown of `StudentFieldName` values + optional
   label text input. Per-position field count limits are shown inline.

2. **Colors section** — Three color pickers (background, foreground, label). Color picker with hex
   input fallback covers both developer and non-developer users.

3. **Images section** — URL inputs for logo, hero, thumbnail, icon. Each has a small inline image
   preview when the URL is valid. Guidance text shows expected dimensions per platform per image.

4. **Advanced overrides section** — Collapsible. Raw JSON textareas for `apple_overrides` and
   `google_overrides`. Warning text: "For advanced use only."

### Table Stakes

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Field position repeater UI (add/remove canonical fields) | Core of theme config; must be editable without JSON | Medium | Drag-to-reorder is a differentiator; add/remove is table stakes |
| Dropdown of StudentFieldName values per position | Prevent typos; constrain to valid values | Low | Enum is fixed: 8 values in `StudentFieldName` |
| Per-position count limit display | Apple has strict limits; users must see constraints inline | Low | "Header: 0/1 fields", "Secondary: 1/2 fields" |
| Color pickers with hex input | Background, foreground, label colors | Low | Browser native `<input type="color">` + hex text input for precision; no third-party lib needed |
| Image URL inputs with inline validation | Logo/hero/thumbnail/icon; must be valid URLs | Low | URL regex validation; img preview on blur |
| Live preview connected to form state | Preview updates as user changes any field | Medium | Form state → ThemeConfig shape → validate endpoint → preview widget |
| Debounced preview update | Avoid hammering API on every keystroke | Low | 400–600 ms debounce on form watch |
| Save and Cancel buttons | Explicit persist action; discard changes | Low | Disable Save when form has validation errors |
| Constraint violation errors inline | Show "max 1 field in header" next to the header section | Medium | Zod schema mirrors ThemeConfig constraints; validate client-side first |

### Differentiators

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Drag-to-reorder fields within a position | Natural UX for adjusting field order | Medium | react-beautiful-dnd or dnd-kit; order matters for Google textModulesData rendering |
| Inline image preview next to URL input | See if the image URL is correct and accessible | Low | `<img>` tag loaded conditionally on URL blur; show broken-image fallback |
| Tab between JSON editor and form editor | Power users use JSON mode; others use form mode; show the same theme both ways | High | Synchronize form state ↔ JSON text state bidirectionally; tricky when either is invalid |
| Theme name and description fields | Required metadata; easy to include in form | Low | Already in ThemeRecord — name + description inputs at the top |

### Anti-Features

| Anti-Feature | Why Avoid | What to Do Instead |
|--------------|-----------|-------------------|
| Drag-and-drop field positioning across positions | Complex; Apple layout is fixed anyway — fields can't move between positions | Add/remove per-position; drag only within a position for ordering |
| Server-side image validation / format checking | Out of scope per PROJECT.md; images must be pre-sized by caller | Show expected dimensions as guidance text next to each image input |
| Rich text / HTML in field labels | Apple Wallet renders plain text only | Plain text input for label override |
| Color palette presets / theme templates | Adds scope; schools have their own branding requirements | Blank state with defaults; let users set their own colors |
| Bidirectional JSON ↔ form sync in MVP | Complex state management when either side has errors | Ship form editor standalone first; JSON ↔ form sync can be a later iteration |

### Dependencies

```
VISUAL-01 (preview widget) — right pane of the form editor
VISUAL-02 (JSON editor) — optional bidirectional sync with form editor; defer if complex
react-hook-form + zod — already implied by existing stack patterns; validate ThemeConfig schema
PATCH /admin/api/themes/:id — persist updated theme config
GET /admin/api/themes/:id — load existing theme config on editor open
```

---

## Feature Area 4: Pass Field Editing + Live Preview + Push to Device (VISUAL-04)

Tenant admin can edit the student data fields of an already-issued pass, see the changes in a
live preview, then push the updated pass to registered devices via APNs/Google.

### How Pass Update Works (Existing Infrastructure)

The backend already supports the full update flow:

1. `PATCH /v1/passes/:id` — updates `studentData` fields on the pass record
2. APNs push is triggered server-side after update (via `@parse/node-apn`)
3. Apple devices receive push notification → pull latest pass from `GET /passes/:id/pkpass`
4. Google Wallet update: `PATCH` the GenericObject via Google Wallet API

The admin UI needs to expose steps 1 and 2 through the pass detail screen.

### Table Stakes

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Editable student data fields inline on pass detail | Core purpose of VISUAL-04 | Medium | Replace read-only dl/dd display with editable inputs for each field |
| Live preview shows field values as user types | "What will this look like on the student's device?" | Medium | Debounced; shows the preview widget with current edited values substituted |
| Save + Push button | Persists the change AND triggers APNs push in one action | Medium | PATCH /admin/api/passes/:id; backend handles APNs push automatically |
| Confirmation before push | Device update is irreversible in-flight | Low | Confirmation dialog: "This will update the pass on all registered devices" |
| Success/failure feedback per platform | Apple and Google updates can fail independently | Low | Toast or inline message: "Updated on Apple, Google update failed: {reason}" |
| Cancel / discard changes | Editing without saving should not persist | Low | Reset editable fields to last saved values on cancel |

### Differentiators

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Field-level change indicators | Show which fields changed vs saved state | Low | Highlight modified fields with a border color change |
| Push status per platform in pass detail | "Last pushed to Apple: 2026-03-15 14:30" | Low | Show `updatedAt` from existing pass record alongside push button |
| Preview mode toggle (Apple / Google) | See what both platforms will look like after save | Low | Reuse VISUAL-01 preview widget with edited values injected |
| Optimistic UI update in pass list | Edited pass immediately shows new values in list without refetch | Medium | TanStack Query `queryClient.setQueryData` on mutation success |

### Anti-Features

| Anti-Feature | Why Avoid | What to Do Instead |
|--------------|-----------|-------------------|
| Editing `external_id` or `themeId` from this UI | These are system identifiers; changing them would break pass linkage | Read-only in the UI; these are managed by the SIS |
| Push to specific device subset | APNs does not expose per-device targeting from this layer; Apple pushes to all registered devices | Document behavior: all registered Apple devices for this pass receive the update |
| Real-time preview API call on every keystroke | Student data fields include free-text inputs; excessive API calls | Debounce 400–600 ms; only call preview on stable input |
| Bulk field edit across multiple passes from this screen | Out of scope; existing bulk API covers cohort updates | Link to "use bulk update API" for mass updates |
| Edit image URLs per-pass | Images are part of the theme, not the pass record; changing them here would be a theme change | Link to theme editor for image changes |

### Dependencies

```
VISUAL-01 (preview widget) — embedded in pass detail to show edited state
PATCH /admin/api/passes/:id — already exists for delete; needs student data field update support
Backend APNs push — already implemented; triggered automatically on pass update
Existing pass detail page (passes.$passId.tsx) — extended, not replaced
```

---

## Feature Dependencies Map

```
VISUAL-01 (preview widget)
  ← consumed by VISUAL-02 (JSON editor right pane)
  ← consumed by VISUAL-03 (form editor right pane)
  ← consumed by VISUAL-04 (pass detail preview)

VISUAL-02 (JSON editor) — standalone; no dependency on VISUAL-03 or VISUAL-04

VISUAL-03 (form editor)
  ← depends on VISUAL-01
  ← optionally syncs with VISUAL-02 (defer bidirectional sync)

VISUAL-04 (pass field editing)
  ← depends on VISUAL-01
  ← extends existing pass detail page

Backend: renderApplePreview / renderGooglePreview (existing)
Backend: POST /admin/api/themes/validate (new, or reuse existing validate endpoint)
Backend: PATCH /admin/api/themes/:id (existing)
Backend: PATCH /admin/api/passes/:id with studentData update (needs verification/extension)
```

**VISUAL-01 is the foundational dependency. Build it first.**

---

## MVP Recommendation

**Priority order for v2.0:**

1. **VISUAL-01: Preview widget** — foundation for everything else; isolated component; ~2 days.
   Deliver Apple + Google card mockups, tabbed, with front/back for Apple. No drag-and-drop, no
   animated flip. Powered by the existing validate endpoint.

2. **VISUAL-02: JSON editor + preview** — high value for developer-users who already edit theme
   JSON. CodeMirror 6, debounced preview, save button. Split pane using shadcn/ui Resizable. ~2 days.

3. **VISUAL-04: Pass field editing + push** — high operational value; tenant admins can fix a
   student's name without going through the SIS API. Extend the existing pass detail page. ~2 days.
   Requires verifying that PATCH /admin/api/passes/:id accepts studentData updates.

4. **VISUAL-03: Form-based theme editor** — highest complexity due to repeater UIs, color pickers,
   and connecting all form state to the live preview. Skip bidirectional JSON sync in v2.0; deliver
   as a standalone form. ~3-4 days.

**Defer:**
- Bidirectional JSON ↔ form state sync: complex edge cases; add in a later iteration
- "Preview with real student data" toggle: nice-to-have; add after core preview works
- Animated flip transition on Apple back face: cosmetic; trim if time-constrained
- Schema-aware JSON autocompletion (CodeMirror JSON schema plugin): useful but complex to configure

---

## Complexity Assessment Summary

| Feature | Complexity | Key Risk |
|---------|------------|----------|
| VISUAL-01: Apple pass mockup | Medium | CSS approximation of Apple layout must be close enough to be useful; exact pixel match is impossible |
| VISUAL-01: Google pass mockup | Medium | Google card layout differs significantly from Apple; needs separate CSS template |
| VISUAL-02: CodeMirror JSON editor | Low-Medium | Bundle size: CodeMirror 6 is ~300 KB (acceptable); integration with Vite is straightforward |
| VISUAL-02: Debounced preview | Low | useEffect + setTimeout + AbortController pattern; well understood |
| VISUAL-03: Positions repeater UI | Medium | Add/remove/reorder canonical fields per position with count constraints |
| VISUAL-03: Color pickers | Low | Browser native `<input type="color">` covers the case; no third-party lib needed |
| VISUAL-03: Live preview connected to form | Medium | react-hook-form watch + debounce + validate endpoint |
| VISUAL-04: Pass field editing | Medium | Needs backend confirmation that PATCH /admin/api/passes/:id accepts studentData partial updates |
| VISUAL-04: APNs push trigger | Low | Backend already handles push on pass update; UI just needs to call PATCH and show status |
| VISUAL-04: Optimistic list update | Low-Medium | TanStack Query cache invalidation/update on mutation |

---

## Sources

- [Apple PassFields Documentation — developer.apple.com](https://developer.apple.com/documentation/walletpasses/passfields) — HIGH confidence
- [Designing Apple Wallet Passes: Text Alignment, Layout, and Behavior — passninja.com](https://www.passninja.com/blogs/design-tips/designing-apple-wallet-passes-text-alignment-layout-and-behavior) — MEDIUM confidence
- [passkit-visual-designer (by passkit-generator author) — github.com/alexandercerutti](https://github.com/alexandercerutti/passkit-visual-designer) — MEDIUM confidence (exists as a standalone web tool, not a React component npm package; custom HTML/CSS mockup is the correct approach)
- [Google Wallet Generic Pass overview — developers.google.com](https://developers.google.com/wallet/generic) — HIGH confidence
- [Google Wallet Generic Pass builder — developers.google.com](https://developers.google.com/wallet/generic/resources/pass-builder) — HIGH confidence (official interactive tool showing field layout)
- [Migrating Monaco to CodeMirror (Sourcegraph) — sourcegraph.com](https://sourcegraph.com/blog/migrating-monaco-codemirror) — HIGH confidence (real-world bundle analysis: Monaco = 2.4 MB, CodeMirror 6 = ~300 KB)
- [shadcn/ui Resizable — ui.shadcn.com](https://www.shadcn.io/ui/resizable) — HIGH confidence (built on react-resizable-panels; matches existing stack)
- [Adding a Web Service to Update Passes — developer.apple.com](https://developer.apple.com/documentation/walletpasses/adding-a-web-service-to-update-passes) — HIGH confidence (APNs push flow documentation)
- [Optimistic Updates — TanStack Query v5 — tanstack.com](https://tanstack.com/query/v5/docs/react/guides/optimistic-updates) — HIGH confidence (official docs)
- [react-hook-form + shadcn/ui integration — ui.shadcn.com](https://ui.shadcn.com/docs/forms/react-hook-form) — HIGH confidence (official shadcn docs)
