# Project Research Summary

**Project:** WalletStudentID — v2.0 "Get Visual" milestone
**Domain:** Visual editing layer on top of a multi-tenant Apple/Google Wallet pass API
**Researched:** 2026-03-16
**Confidence:** HIGH

## Executive Summary

The v2.0 milestone adds live visual editing to an already-complete backend: a React 19 admin SPA with pass preview mockups, a JSON code editor, a form-based theme editor, and pass field editing with push-to-device. The existing stack (Fastify, Drizzle, PostgreSQL, React + Vite, TanStack Router, TanStack Query, shadcn/ui, Tailwind v4) requires only four new frontend packages: `@uiw/react-codemirror`, `@codemirror/lang-json`, `react-hook-form`, and `zod`. There are no new backend packages. The preview widget is a pure CSS/React mockup of Apple and Google pass cards — no npm library exists for this, and no server-side image generation is needed.

The recommended implementation order is dictated by a single hard dependency: the `PassPreviewWidget` component is consumed by all three editors. Build it first as a pure prop-driven component with no API calls, verify it in isolation, then build the JSON editor and pass field editor on top of it, followed by the more complex form-based editor. The backend prerequisite — new `/admin/api/themes` routes protected by the admin session JWT — must be added before any editor can save, since the existing `/v1/themes` endpoints use incompatible tenant API key auth.

The top risks are data-loss bugs caused by partial object replacement: (1) the theme PATCH endpoint replaces the entire `config` JSONB atomically, so editors must always send the full `ThemeConfig` or they will silently wipe positions, images, and overrides; (2) the Google Wallet PATCH API replaces array fields entirely, so `textModulesData` must always be rebuilt from the full student data, never sent as a single-entry patch. Both risks are fully mitigated by routing all writes through the existing `updateTheme()` and `updatePass()` service functions, which already enforce these invariants.

---

## Key Findings

### Recommended Stack

The frontend adds three categories of packages to the existing admin workspace. For the JSON code editor, `@uiw/react-codemirror@4.25.8` with `@codemirror/lang-json@6.0.2` is the clear choice over Monaco Editor: CodeMirror 6 is ~300 KB vs Monaco's ~2.4 MB gzipped, is React 19 compatible without a pre-release caveat, and is fully ESM/Vite-native. For the form-based editor, `react-hook-form@7.71.2` with `@hookform/resolvers@5.2.2` and `zod@4.3.6` is the correct stack — the `watch()` subscription model is the right primitive for real-time preview updates across 20+ form fields, which React 19's built-in `useActionState` cannot serve. The pass preview widget has no library — it is a bespoke CSS/React component family, because no maintained npm package exists for rendering Apple or Google Wallet passes as HTML mockups.

**Core new technologies:**
- `@uiw/react-codemirror` + `@codemirror/lang-json`: JSON editor with syntax highlighting and lint — 10x smaller than Monaco for JSON-only use
- `react-hook-form` + `zod`: form state and validation for the theme form editor with live preview
- `PassPreviewWidget` (custom): Apple and Google pass card mockups as pure CSS `<div>` components; no library
- `shadcn/ui Select + Slider` (via shadcn CLI): two new components needed for form editor dropdowns and position sliders

**No new backend packages required.**

**Critical version note:** Monaco `@monaco-editor/react@4.7.0` stable does not list React 19 as a supported peer. Only the pre-release `4.7.0-rc.0` adds it. Use CodeMirror 6.

### Expected Features

The four feature areas are VISUAL-01 through VISUAL-04, with a hard dependency order: everything depends on VISUAL-01.

**Must have (table stakes):**
- VISUAL-01: Apple pass card mockup (correct aspect ratio, header/primary/secondary/auxiliary layout, QR placeholder, colors from ThemeConfig)
- VISUAL-01: Google Wallet card mockup (separate layout — header strip, hero image band, textModulesData rows)
- VISUAL-01: Tabbed Apple / Google toggle using existing `@radix-ui/react-tabs`
- VISUAL-01: Apple front/back toggle
- VISUAL-02: JSON editor with syntax highlighting, lint errors, debounced side-by-side preview, save/discard
- VISUAL-02: Split-pane layout using `shadcn/ui Resizable`
- VISUAL-03: Form-based editor with field position dropdowns, color pickers, image URL inputs, live preview
- VISUAL-03: Per-position field count limits displayed inline (Apple: header max 1, secondary max 2, etc.)
- VISUAL-04: Editable student data fields on pass detail page
- VISUAL-04: Save + Push button (PATCH pass, triggers APNs push + Google Wallet PATCH)
- VISUAL-04: Confirmation dialog before push

**Should have (differentiators):**
- VISUAL-01: "Preview with real student data" toggle (pick an existing pass, substitute its values)
- VISUAL-02: Unsaved changes indicator (dot badge on Save button)
- VISUAL-03: Drag-to-reorder fields within a position
- VISUAL-04: Field-level change indicators (highlight modified fields)
- VISUAL-04: Push status per platform in pass detail ("Last pushed to Apple: …")

**Defer to v2.1+:**
- Animated flip transition on Apple back face (cosmetic only)
- Bidirectional JSON editor to form editor state sync (high complexity, error-state edge cases)
- Schema-aware JSON autocompletion via CodeMirror JSON schema plugin (~100 KB added for minimal benefit)

### Architecture Approach

The central architectural decision is that preview rendering is entirely client-side. The existing `renderApplePreview()` and `renderGooglePreview()` functions in `src/lib/renderers/` are pure TypeScript with no external imports — they are duplicated into `admin/src/lib/preview/` and called synchronously on every form change. This avoids the auth mismatch between `/v1/themes/validate` (requires tenant API key) and the admin session JWT, eliminates server round-trip latency, and keeps the preview widget a pure presentational component. The duplication is a deliberate trade-off: low risk (types are stable), zero latency, no auth complexity.

**Major components:**

1. `PassPreviewWidget` — pure prop-driven component; receives `ThemeConfig`, calls `applePreview()` + `googlePreview()`, renders `ApplePassCard` / `ApplePassBack` / `GooglePassCard` CSS mockups; no API calls, no internal state
2. `ThemeJsonEditor` — CodeMirror 6 JSON editor + `PassPreviewWidget` side-by-side; optimistic parse (updates preview only on syntactically valid JSON); saves via `PATCH /admin/api/themes/:themeId`
3. `ThemeFormEditor` — react-hook-form form; field position dropdowns, color pickers, image URL inputs; `watch()` drives debounced preview updates; saves via same PATCH endpoint
4. `PassFieldEditor` — form for student fields on the pass detail page; `PassPreviewWidget` alongside for layout preview; `PATCH /admin/api/passes/:id` triggers APNs + Google Wallet update
5. `src/routes/admin-api/themes.ts` — new backend file; GET + PATCH under `adminSessionPlugin` JWT auth; delegates to existing `theme.service.ts` functions; no raw DB queries

### Critical Pitfalls

1. **Theme PATCH sends incomplete config — positions/images/overrides silently wiped.** The `updateTheme` service replaces `config` as a whole JSONB blob. Editors must load the full current theme on open, perform a deep merge with edits, and send the complete `ThemeConfig`. Add a 422 guard in the admin API if `positions` or `colors` are absent. Detection: edit only `colors`, save, verify `positions` still present.

2. **Google Wallet textModulesData array is wholly replaced on PATCH.** The Google Wallet API replaces any array field included in a PATCH body entirely. Always rebuild the complete `textModulesData` array via `buildTextModulesForPatch()` even when only one field changed. Never add a shortcut path that sends a single-entry array. Detection: update one field, then GET the wallet object and count `textModulesData` entries.

3. **APNs push is fire-and-forget — admin shows success before device updates.** The push is intentionally not awaited. The admin UI must distinguish "data saved to DB" from "push sent to device." UI copy: "Pass data saved — push notification sent. Updates appear on device within ~30 seconds." Do not imply delivery confirmation.

4. **Invalid ThemeConfig in JSON editor crashes the preview renderer.** `hexToRgb` in the Apple renderer has no defensive guards; `NaN` colors or malformed positions will throw. Wrap the preview update in try/catch; on error, keep the last valid preview and show a non-blocking "Fix JSON errors to update preview" message.

5. **Admin theme routes must use session JWT auth, not the existing `/v1/themes` API key auth.** The existing `PATCH /v1/themes/:themeId` uses `tenantAuth` plugin (Argon2-hashed API key). Admin UI uses session JWTs. Add `/admin/api/themes` under `adminSessionPlugin`. Do not call `/v1/` endpoints from the admin UI.

---

## Implications for Roadmap

Based on research, the build order is fixed by the dependency graph. All three editors depend on the preview widget; all editors that save depend on the admin theme API routes. The form editor is the most complex and should come last. Pass field editing is independent of the theme editor pages and can be done in parallel with the form editor.

### Phase 1: Preview Widget Foundation

**Rationale:** VISUAL-01 is the single shared dependency for all three editors. It can be built and verified in isolation with zero API dependency — hardcode a `ThemeConfig` and visually inspect. Unblocks all subsequent phases.
**Delivers:** `PassPreviewWidget`, `ApplePassCard`, `ApplePassBack`, `GooglePassCard`, client-side `applePreview()` + `googlePreview()` functions
**Addresses:** VISUAL-01 table stakes (both platforms, tabbed, front/back)
**Avoids:** Pitfall 5 (establish debounce pattern here), Pitfall 7 (both Apple and Google tabs required from day one), Pitfall 8 (wrap renderer calls in try/catch from the start)
**Research flag:** Standard patterns — pure React/CSS component; no research needed

### Phase 2: Admin Theme API Routes (Backend)

**Rationale:** Editors need real save endpoints. Cannot validate end-to-end flow without them. This is a thin backend addition that reuses existing service functions.
**Delivers:** `src/routes/admin-api/themes.ts` with GET + PATCH; registered in `src/app.ts`
**Uses:** Existing `theme.service.ts`, existing `adminSessionPlugin` JWT auth
**Avoids:** Pitfall 15 (correct JWT auth from the start), Pitfall 1 (422 safeguard for missing `positions`/`colors`), Anti-Pattern 6 (delegate to service layer, no raw DB)
**Research flag:** Standard patterns — mirrors existing `admin-api/passes.ts` structure

### Phase 3: JSON Theme Editor

**Rationale:** The JSON editor is simpler to wire than the form editor (no form library, no field repeaters) and establishes the theme editor page shell (`themes.$themeId.tsx`) that the form editor will tab into. Delivers high value for developer-users who already edit theme JSON.
**Delivers:** `ThemeJsonEditor`, theme list page, theme detail page with JSON editor + preview side-by-side; save/discard flow
**Uses:** `@uiw/react-codemirror`, `@codemirror/lang-json`, `shadcn/ui Resizable`, `PassPreviewWidget` (Phase 1), `PATCH /admin/api/themes/:themeId` (Phase 2)
**Implements:** Optimistic parse pattern, unsaved-changes blocker (`useBlocker`), TanStack Query mutation + `invalidateQueries`
**Avoids:** Pitfall 4 (CodeMirror 6 not Monaco), Pitfall 8 (try/catch on renderer), Pitfall 10 (vite build before tsc -b), Pitfall 11 (useBlocker), Pitfall 14 (cache invalidation)
**Research flag:** Standard patterns — CodeMirror 6 integration is well-documented

### Phase 4: Pass Field Editor + Push to Device

**Rationale:** High operational value, independent page (`passes.$passId.tsx`), depends only on Phase 1 (the widget). Can be built in parallel with Phase 3 or immediately after. The backend endpoint (`PATCH /admin/api/passes/:id`) is a small addition to an existing file.
**Delivers:** `PassFieldEditor`, `PATCH /admin/api/passes/:id` handler, integrated into pass detail page; Save + Push button with confirmation dialog
**Uses:** `PassPreviewWidget` (Phase 1), react-hook-form (install here if not yet installed in Phase 3)
**Implements:** Full student data pre-population, complete object submission, APNs + Google Wallet update via existing service
**Avoids:** Pitfall 2 (always use `buildTextModulesForPatch` — full array), Pitfall 3 (UI copy distinguishes save from delivery), Pitfall 13 (pre-populate all fields; submit complete object)
**Research flag:** Standard patterns — extends existing pass detail page; all backend plumbing already exists

### Phase 5: Form-Based Theme Editor

**Rationale:** Highest complexity of the four features — field position repeaters with count constraints, color pickers, image URL inputs with inline validation, all wired to live preview. Benefits from Phase 3's page shell. Defer bidirectional JSON to form sync to a later iteration.
**Delivers:** `ThemeFormEditor` as a second tab on the theme detail page; a no-JSON editing experience for school staff
**Uses:** `react-hook-form` + `zod`, `shadcn/ui Select + Slider` (shadcn CLI), `PassPreviewWidget` (Phase 1)
**Implements:** Position repeater UI with per-position count limits, duplicate field guard, color pickers with hex input, image URL inputs with `onError` fallback, debounced preview via `watch()`
**Avoids:** Pitfall 1 (deep merge on save), Pitfall 6 (character count warnings on primary field), Pitfall 7 (annotate each position with per-platform layout note), Pitfall 9 (duplicate field validation), Pitfall 12 (image URL `onError` with clear message)
**Research flag:** May benefit from a brief research spike on react-hook-form `useFieldArray` for position-constrained repeater UI before building

### Phase Ordering Rationale

- Phase 1 first because all three editors consume the widget and it has zero external dependencies
- Phase 2 second because editors cannot fully verify their save flows without real backend endpoints
- Phase 3 third because it is simpler than the form editor and establishes the theme editor page shell
- Phase 4 is independent and can be done before or after Phase 3, or in parallel with a second developer
- Phase 5 last because it is the most complex, benefits from all prior phases being in place, and builds on the page shell from Phase 3

### Research Flags

Phases likely needing deeper research during planning:
- **Phase 5 (Form editor):** react-hook-form `useFieldArray` for the position repeater UI — specifically, reordering semantics when the array has position-specific constraints (max 1 header, max 2 secondary). Confirm behavior before building.

Phases with standard patterns (skip research-phase):
- **Phase 1 (Preview Widget):** Pure React/CSS component; Apple and Google layout specs are well-documented in official docs and the existing renderer code
- **Phase 2 (Admin Theme API):** Mirrors existing `admin-api/passes.ts` exactly; no new patterns
- **Phase 3 (JSON Editor):** CodeMirror 6 + React integration is well-documented; optimistic parse is a standard pattern
- **Phase 4 (Pass Field Editor):** Extends existing pass detail page; all backend plumbing already exists

---

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | All package versions npm-verified on 2026-03-16; CodeMirror over Monaco rationale confirmed by Sourcegraph real-world migration (43% reduction); React 19 Monaco limitation confirmed on npm |
| Features | HIGH | Apple and Google field layout specs from official docs; complexity estimates based on direct code inspection; feature dependency graph is unambiguous |
| Architecture | HIGH | Key decisions derived from direct codebase inspection; renderer functions confirmed pure TS with zero external imports; auth mismatch confirmed by reading route files |
| Pitfalls | HIGH | Critical pitfalls 1, 2, 3, and 5 confirmed from direct source code reading; Google array-replace behavior confirmed from official Google Wallet docs |

**Overall confidence:** HIGH

### Gaps to Address

- **`useFieldArray` pattern for the form editor position repeater (Phase 5):** The exact binding of react-hook-form `useFieldArray` to position-constrained arrays with add/remove/reorder has not been prototyped. Validate during Phase 5 planning or in a short research spike.
- **`PATCH /admin/api/passes/:id` body schema:** The admin API endpoint shape needs to be explicitly defined and type-checked during Phase 4 implementation. Confirm all `StudentFieldName` fields are required in the body schema to prevent partial-update bugs.
- **routeTree.gen.ts commit status:** Confirm whether the file is currently committed before Phase 3 adds new routes. If not, add it in Phase 3 to resolve the CI build-order issue.
- **Air-gapped deployment:** Schools running the Docker image behind a firewall may see image preview failures. Image `onError` fallback is required in Phase 1 and Phase 5 — not optional for air-gapped environments.

---

## Sources

### Primary (HIGH confidence)
- `src/lib/renderers/apple.renderer.ts` — confirmed pure TS, no external imports; `hexToRgb` has no defensive guards
- `src/lib/renderers/google.renderer.ts` — confirmed pure TS; `buildTextModules` builds full array; array ordering note confirmed
- `src/services/pass.service.ts` — APNs push and Google PATCH fire-and-forget confirmed; `updatePass` spread merge confirmed
- `src/services/theme.service.ts` — `updateTheme` full JSONB replace confirmed; `validateThemeConstraints` checks counts only (not duplicates)
- `src/routes/v1/themes.ts` — `tenantAuth` plugin confirmed on all `/v1/themes` routes
- `src/lib/signers/apple.signer.ts` — `canonicalField.field` used as Apple `key`; duplicate key risk confirmed
- [Google Wallet: Update Passes Classes and Objects](https://developers.google.com/wallet/generic/use-cases/updates) — array replacement behavior (official docs)
- [Apple PassFields](https://developer.apple.com/documentation/walletpasses/passfields) — field count constraints (official docs)
- [Adding a Web Service to Update Passes](https://developer.apple.com/documentation/walletpasses/adding-a-web-service-to-update-passes) — APNs push flow (official docs)
- [TanStack Router Navigation Blocking](https://tanstack.com/router/v1/docs/framework/react/guide/navigation-blocking) — `useBlocker` API (official docs)
- [TanStack Query Invalidations from Mutations](https://tanstack.com/query/v5/docs/react/guides/invalidations-from-mutations) — mutation invalidation pattern (official docs)

### Secondary (MEDIUM confidence)
- [Sourcegraph: Migrating Monaco to CodeMirror](https://sourcegraph.com/blog/migrating-monaco-codemirror) — 43% JS download reduction; real-world bundle comparison
- [Replit: Betting on CodeMirror](https://blog.replit.com/codemirror) — CodeMirror 6 ESM, tree-shaking, modular architecture
- [PassNinja: Designing Apple Wallet Passes](https://www.passninja.com/blogs/design-tips/designing-apple-wallet-passes-text-alignment-layout-and-behavior) — primary field ~20 char truncation limit
- [TanStack Router GitHub Discussion #1218](https://github.com/TanStack/router/discussions/1218) — recommendation to commit `routeTree.gen.ts`
- [TanStack Router GitHub Issue #4912](https://github.com/TanStack/router/issues/4912) — CI build order: vite build before tsc -b

### Tertiary (LOW confidence)
- npm-compare: codemirror vs monaco-editor bundle size ranges — directionally correct; exact numbers vary by extension set

---

*Research completed: 2026-03-16*
*Ready for roadmap: yes*
