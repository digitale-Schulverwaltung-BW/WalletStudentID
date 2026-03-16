# Domain Pitfalls

**Domain:** Adding live preview widgets, JSON code editor, form-based theme editor, and pass field editing with push-to-device to an existing multi-tenant wallet pass admin UI
**Milestone focus:** v2.0 Get Visual — visual editing features on top of existing v1.5 admin UI
**Researched:** 2026-03-16
**Overall confidence:** HIGH (code-verified against actual implementation + official docs + web-confirmed patterns)

---

## Critical Pitfalls

Mistakes that cause rewrites, broken pass generation, data corruption, or silent device update failures.

---

### Pitfall 1: Theme PATCH Sends Incomplete Config — Existing Fields Silently Wiped

**What goes wrong:** The existing `PATCH /v1/themes/:themeId` endpoint accepts a partial `config` object. However, the `updateTheme` service replaces `config` as a whole JSONB value — not a deep merge. If the form editor or JSON editor sends only the fields the user explicitly touched (e.g., just `colors`), the full `ThemeConfig` stored in the database loses `positions`, `images`, `apple_overrides`, and `google_overrides`. The next pass generation against that theme silently uses a stripped config.

**Why it happens:** Developers building the form editor often construct the PATCH body from only the form's dirty fields. The natural pattern is "send only what changed." But because `config` is stored and replaced atomically as a JSONB blob, partial `config` in the body = partial `config` in the database.

**Consequences:** Theme positions are wiped — next pass generation produces a pass with no fields. Images are lost — Apple signer throws `MISSING_REQUIRED_IMAGE`. Platform-specific overrides (`apple_overrides`, `google_overrides`) silently disappear. This is a data loss bug that is not immediately visible: the theme list shows the theme as valid, but pass generation fails or produces a broken pass.

**Prevention:**
- The form editor and JSON editor must always send the complete `config` object in the PATCH body. Load the current theme config when the editor opens, merge edits on top of it, and send the full merged object.
- Pattern: `const updatedConfig = { ...currentTheme.config, ...formEdits }`. For nested objects like `positions` or `colors`, perform a deep merge, not a shallow spread.
- Add a safeguard in the admin API layer: if the incoming `config` object is missing `positions` or `colors`, reject it with a 422 before touching the database.
- The existing `validateThemeConstraints` in `theme.service.ts` is the right gate — ensure it runs on every PATCH before persistence.

**Detection:** Edit only the `colors` field in the form editor and save. Fetch the theme via `GET /v1/themes/:themeId` and verify that `positions` and `images` are still present. If they are absent, the editor is not sending the full config.

**Phase relevance:** Phase that builds the form editor or JSON editor. Must be enforced on the first save operation implemented.

---

### Pitfall 2: Google Wallet textModulesData Array Is Wholly Replaced on PATCH — Not Partially Updated

**What goes wrong:** When the pass field editor calls the existing pass PATCH flow, it triggers `buildTextModulesForPatch` in `pass.service.ts` and sends the full `textModulesData` array to the Google Wallet API. This is currently correct because `buildTextModulesForPatch` rebuilds the complete array. However, if a developer adds a shortcut path that sends only the changed field (e.g., just one updated `{ id, header, body }` entry), the Google Wallet PATCH API replaces the entire `textModulesData` array with that single entry. All other fields disappear from the device.

**Why it happens:** The Google Wallet PATCH API follows standard REST partial-update semantics for scalar fields (omit a field = keep it). However, **all array fields are exceptions**: any array field included in the PATCH body replaces the existing array entirely. The official Google Wallet documentation confirms: "When making patch requests to update arrays, the original array is replaced with the one included in the request body. You cannot modify the elements in an array individually."

**Consequences:** A student's Google Wallet pass shows only the one field that was in the patch array, losing all other text modules. The bug may not be noticed until a student checks their pass — the admin UI shows a success response.

**Prevention:**
- Never send a partial `textModulesData` array in a PATCH to the Google Wallet API. Always rebuild the complete array using `buildTextModulesForPatch(student, themeConfig)` even when only one field changed.
- This invariant is already enforced in `pass.service.ts:updatePass`. When adding a pass field editing path from the admin UI, route the update through `updatePass` — do not add a new code path that constructs its own PATCH body.
- Add a comment at the top of `buildTextModulesForPatch` (and in the phase plan) marking this as a Google API invariant.

**Detection:** Create a pass with three secondary fields. Update one field via the pass editor. Fetch the Google Wallet object directly (`GET walletobjects.googleapis.com/walletobjects/v1/genericObject/:id`) and count the entries in `textModulesData`. If only one entry is present, the array was sent partially.

**Phase relevance:** Phase that builds pass field editing. Must be verified before the push-to-device flow is considered working.

---

### Pitfall 3: APNs Push Is Fire-and-Forget — Admin UI Shows Success Before Device Updates

**What goes wrong:** The existing `updatePass` in `pass.service.ts` fires the APNs push in a `void (async () => {})()` block — intentionally not awaited. The admin API returns a 200 response the moment the database update succeeds. The React admin UI receives the success response and shows a "Pass updated" confirmation. However, the APNs push may have silently failed (bad token, deregistered device, expired APN credential), and the device never receives the update notification. The admin believes the pass is updated on the student's device when it may not be.

**Why it happens:** The fire-and-forget pattern was intentional (blocking on APNs would make the API slow). But the admin UI currently has no way to distinguish "update saved to DB" from "update delivered to device."

**Consequences:** Operators trigger a push-to-device from the admin, see "success," and send a student to a verification gate. The student's device still shows the old pass. Support escalation ensues.

**Prevention:**
- In the admin UI, replace "Pass updated" confirmation with two distinct states: "Pass data saved — push sent to Apple devices. Updates appear within ~30 seconds." Make the APNs push outcome an informational note, not the success criterion.
- Do not redesign the fire-and-forget architecture for this milestone — it is correct for performance. Instead, set expectations in the UI copy.
- For the Google Wallet path, the `walletPatch` call is also fire-and-forget. Same treatment: "Google Wallet object updated — may take up to 5 minutes to reflect on device."
- Optional enhancement (future): add an APNs push log entry in a `push_attempts` table so operators can see push history. Not required for v2.0.

**Detection:** Revoke the APNs credential for a test tenant, trigger a pass update from the admin UI, observe that the API returns 200. Verify that the APNs failure is logged in server logs but does not surface as an error in the admin UI response — and that the UI copy reflects that device delivery is asynchronous.

**Phase relevance:** Phase that builds pass field editing with push-to-device. The UX copy must be correct before the feature is shipped.

---

### Pitfall 4: Monaco Editor Bundle Size Bloats the Admin SPA Initial Load

**What goes wrong:** Monaco Editor (the VS Code editor engine) is approximately 2–5 MB gzipped. If it is imported statically at the top of a theme editor file (`import { Editor } from '@monaco-editor/react'`), Vite bundles it into the main chunk. The admin SPA initial load doubles or triples in size. Every admin page load — including the pass list, which has nothing to do with the code editor — pays this cost.

**Why it happens:** Static imports are the simplest way to add a component. The performance impact is invisible during development (Vite dev server serves modules individually) and only surfaces when profiling the production build.

**Consequences:** Admin SPA initial load time increases from ~200ms to 2+ seconds on a typical connection. Users perceive the admin as slow even on pages that don't use the editor. Embedded-in-Fastify admin is not a CDN-cached app — it is loaded fresh from the server.

**Prevention:**
- Use `React.lazy()` + `<Suspense>` to lazy-load the Monaco editor component. It will only be downloaded when the theme JSON editor route is opened.
- Use `@monaco-editor/react` (not the raw `monaco-editor` package). `@monaco-editor/react` uses the Monaco CDN by default (configurable) and defers worker initialization to a background thread, which avoids the full bundle size penalty entirely.
- Alternative: use CodeMirror 6 instead of Monaco. CodeMirror 6's core is ~300KB and is fully tree-shakeable. For a JSON editor with syntax highlighting and validation, CodeMirror 6 with the `@codemirror/lang-json` extension is the better fit for this use case. Choose CodeMirror 6 for the JSON editor unless VS Code-level features are required.
- If Monaco is chosen: add `vite-plugin-monaco-editor` to the Vite config so workers are bundled separately and not included in the main chunk.

**Detection:** Run `npx vite build` and check `dist/assets/*.js` file sizes. Any chunk over 500KB gzipped is too large for an admin tool. Use the Vite `build.rollupOptions.output.manualChunks` option to split the editor into its own chunk if needed.

**Phase relevance:** Phase that builds the JSON editor. Must be addressed before the first production build of the editor feature.

---

### Pitfall 5: Live Preview Re-renders on Every Keystroke — Blocks the UI

**What goes wrong:** The JSON editor or form editor triggers a re-render of the pass preview component on every character typed. If the preview renders synchronously in the same React render cycle, typing in the editor produces perceptible lag — especially on lower-end hardware. The preview is a CSS mock of two wallet passes (Apple + Google), potentially with image loading, color parsing from hex, and layout calculations.

**Why it happens:** The natural implementation connects the editor's `onChange` callback directly to a state setter that the preview reads. No buffering or deference — every keystroke = one render.

**Consequences:** The editor feels laggy. On slow hardware or with a complex preview, it becomes unusable. Typing in the JSON editor produces 50+ re-renders per second, blocking the main thread.

**Prevention:**
- Debounce the preview update, not the editor itself. The editor must remain responsive (no debounce on the value controlled by Monaco/CodeMirror). Debounce the effect that parses the JSON and updates the preview state: `useEffect(() => { const t = setTimeout(() => updatePreview(value), 300); return () => clearTimeout(t); }, [value])`.
- Use `useMemo` or `React.memo` on the preview component so it only re-renders when the parsed preview data actually changes (not on every debounce tick that produces the same output).
- Keep the preview component pure: it receives a `ThemeConfig` prop and renders deterministically from it. No fetches, no effects inside the preview component.
- For the JSON editor: only attempt to parse and update preview when the JSON is syntactically valid. Invalid JSON mid-keystroke should leave the previous valid preview in place rather than clearing it.

**Detection:** Open the JSON editor on a slow connection. Type rapidly. If the editor input lags or has visible delays, the debounce is missing or too short. Use React DevTools Profiler to count re-renders per keystroke.

**Phase relevance:** Phase that builds the live preview widget and JSON editor. Establish the debounce pattern in the first preview implementation.

---

### Pitfall 6: Apple Generic Pass Field Overflow Is Not Visible in CSS Preview — Real Wallet Silently Truncates

**What goes wrong:** The CSS-based pass preview in the admin UI shows all field values at their full length. The real Apple Wallet app silently truncates field values when they exceed the available width — typically around 20 characters for primary fields, fewer for secondary/auxiliary fields depending on adjacent field count. An operator creates a theme with a `school_name` in the primary field. The preview looks correct. On a real device, the school name reads "Springfield Uni…" truncated.

**Why it happens:** CSS previews use `overflow: hidden; text-overflow: ellipsis` or similar, but they approximate the pixel-level layout Apple Wallet uses internally. Apple Wallet's truncation logic is not documented precisely — it depends on font size, device screen width, and adjacent field count.

**Consequences:** Operators ship a theme that looks correct in the admin but truncates student names, school names, or shortcodes on real devices. The issue is discovered by students, not operators.

**Prevention:**
- Add character count warnings in the preview for primary, secondary, and auxiliary field values. The placeholder values used in the preview (`src/lib/renderers/apple.renderer.ts` uses "Jane", "Smith", "JS2024") are short and do not trigger truncation. Test with realistic long values: "Springfield Unified School District" (36 chars) in a primary field.
- Document recommended maximum lengths in the theme editor: primary ≤ 20 chars, secondary/auxiliary labels ≤ 15 chars, secondary/auxiliary values ≤ 20 chars.
- In the Apple preview component, use a yellow warning indicator when a placeholder value would exceed the recommended length. This is purely informational — do not block saving.
- The preview is inherently approximate for text overflow. Add a disclaimer: "Preview is approximate — test on a real device before deploying to students."

**Detection:** Set `school_name` to "Springfield Unified School District" in a theme, put it in the primary field, and view both the CSS preview and the actual generated pass in Apple Wallet on a device. Compare truncation behavior.

**Phase relevance:** Phase that builds the live preview widget. Address during preview component design.

---

### Pitfall 7: Google Wallet Preview Maps Positions Differently Than Apple — Shared Config, Different Layout Models

**What goes wrong:** The `ThemeConfig.positions` object maps to fundamentally different structures on Apple and Google: Apple uses named field slots (header, primary, secondary, auxiliary, back), while Google maps header→`.header`, primary→`.subheader`, and secondary/auxiliary/back→`.textModulesData[]`. The form editor that exposes position dropdowns must make it clear to the operator that "secondary" in the canonical config maps to a `textModuleData` row in Google, not a labeled field slot like in Apple.

**Why it happens:** The canonical abstraction (`positions.secondary`) hides the platform-specific rendering to simplify the config. But the visual result is very different: Apple lays out secondary fields side-by-side in a two-column row; Google lists them as stacked header+body rows in `textModulesData`. An operator who only looks at the Apple preview and sets positions will be surprised by the Google layout.

**Consequences:** Operators configure a theme that looks correct in the Apple tab of the preview, then discover the Google layout is unexpected (e.g., they put `first_name` + `last_name` in secondary expecting a two-column layout, but Google shows them stacked). They then set positions that work for Google but break Apple.

**Prevention:**
- The live preview widget must have two tabs: "Apple Wallet" and "Google Wallet." Both must update when the config changes. Do not allow operators to see only one platform.
- In the form editor, annotate each position slot with platform-specific rendering notes: "Secondary: appears as 2-column row on Apple / stacked rows in Google."
- Use the existing `renderApplePreview` and `renderGooglePreview` functions from `src/lib/renderers/` as the data source for the preview. These are already correct. Do not re-implement rendering logic in the frontend.
- For Google, `cardTitle` is always "Student ID" (a system constant). Make this clear in the preview — it is not editable from the theme config.

**Detection:** Create a theme with secondary and auxiliary fields. Verify the Apple tab shows the two-column layout and the Google tab shows stacked `textModulesData` rows. If they look the same, the Google renderer is not being used.

**Phase relevance:** Phase that builds the live preview widget. Fundamental design requirement — both previews must be visible from the start.

---

### Pitfall 8: JSON Editor Allows Invalid ThemeConfig — Preview Crashes Instead of Showing Validation Error

**What goes wrong:** A user types in the JSON editor and produces an intermediate state that is syntactically valid JSON but semantically invalid against `ThemeConfig` (e.g., `colors.background: "blue"` instead of `"#1a237e"`). The frontend attempts to call `renderApplePreview(config)` with the invalid config. `hexToRgb` in `apple.renderer.ts` calls `parseInt` on a non-hex string and produces `NaN`, which propagates to `rgb(NaN, NaN, NaN)`. React renders the preview with a broken color. More seriously, if `positions` is malformed, the renderer may throw — crashing the entire editor component via an unhandled exception in render.

**Why it happens:** The renderer functions in `src/lib/renderers/` assume a valid `ThemeConfig`. They do not perform defensive input validation — they trust the config is valid (because the API layer validates before persistence).

**Consequences:** The JSON editor crashes to a blank screen or white-error-boundary on any type of invalid input, even transient states the user will fix in the next keystroke. The editor is unusable during any editing session.

**Prevention:**
- Wrap the preview update in a try/catch. If parsing fails or rendering throws, keep the last valid preview and show a non-blocking validation message: "Fix JSON errors to update preview."
- Validate the JSON against the `ThemeConfig` schema before calling the renderer. Use a lightweight JSON schema validator (e.g., `ajv` — already a Fastify dependency, but check if the server-side AJV bundle is reachable from the frontend; otherwise, use a standalone `ajv` install or Zod).
- Mirror the server-side validation logic on the frontend using the same Zod schema or JSON schema used by `configSchema` in `src/routes/v1/themes.ts`. This enables real-time validation error display without a server round-trip.
- In the renderer functions themselves, add defensive guards for color parsing: `if (!hex || hex.length !== 7) return 'rgb(0, 0, 0)'`.

**Detection:** In the JSON editor, change `colors.background` to `"invalid"`. The preview should show the previous valid color with a warning, not crash or show a blank canvas.

**Phase relevance:** Phase that builds the JSON editor with live preview. Essential defensive measure before the editor is usable.

---

### Pitfall 9: Form Editor `positions` Array — Duplicate Fields Across Positions Are Not Caught

**What goes wrong:** The form editor allows operators to assign student fields to positions (header, primary, secondary, auxiliary, back). There is no UI-level guard preventing the same field (e.g., `first_name`) from being placed in both `secondary` and `back`. The existing `validateThemeConstraints` in `theme.service.ts` checks field count limits per position but does NOT check for duplicate field assignments across positions. A pass rendered with `first_name` in both secondary and back displays the same student data twice.

**Why it happens:** The server-side validator was written to enforce Apple's numeric field-count limits, not semantic uniqueness. Duplicates are not a platform constraint — they are a UX problem.

**Consequences:** Passes look unprofessional with repeated data. For Apple, having the same `key` in multiple field arrays (all using `f.field` as the key) may cause passkit-generator to silently deduplicate, producing a confusing result that differs from the preview.

**Prevention:**
- Add a frontend validation rule in the form editor: each `StudentFieldName` value may appear in at most one position. Show an inline warning if a field is already assigned elsewhere.
- Consider adding this check to `validateThemeConstraints` as well — a duplicate field across positions is always an operator mistake.
- In `apple.signer.ts`, `applyFields` uses `canonicalField.field` as the `key` property. Apple passkit spec requires field keys to be unique within a pass. Duplicate keys will result in undefined behavior.

**Detection:** Assign `first_name` to both `secondary` and `back`. Save the theme. Generate a pass. Inspect `manifest.json` in the `.pkpass` to see what keys were used for the field arrays. If `first_name` appears twice, the duplicate is silently passed to passkit-generator.

**Phase relevance:** Phase that builds the form-based theme editor. Implement as part of field assignment UI.

---

## Moderate Pitfalls

---

### Pitfall 10: TanStack Router — New Theme/Pass Editor Routes Require `vite build` Before `tsc -b`

**What goes wrong:** Adding new file-based routes for the theme editor (`_tenant/themes.tsx`, `_tenant/themes.$themeId.tsx`) requires the Vite plugin (`@tanstack/router-vite-plugin`) to regenerate `routeTree.gen.ts`. If `tsc -b` runs before `vite build`, TypeScript cannot find the new route types and the build fails with "cannot find module" or "property does not exist on routeTree" errors. This is a known CI pitfall confirmed in multiple TanStack Router GitHub issues.

**Why it happens:** `routeTree.gen.ts` is auto-generated by the Vite plugin during `vite build`. TypeScript needs it to resolve route types. Running `tsc` first (before `vite build`) means the generated file either doesn't exist or is stale.

**Consequences:** CI builds fail when new routes are added. Developers on fresh checkouts hit cryptic TypeScript errors that go away after running `vite build` manually.

**Prevention:**
- Build order for the admin SPA must always be: `vite build` first, then `tsc -b`. This is already established in the project (`vite build before tsc -b when adding new routes` in Key Decisions).
- Commit `routeTree.gen.ts` to git. This resolves the "type check before first build" problem in CI environments. The TanStack Router community recommendation (confirmed in discussion #1218) is to commit this file.
- Add `routeTree.gen.ts` to `.eslintignore` and `.prettierignore` to prevent formatting churn on the generated file.
- When adding new routes for theme editor pages, run `npm run dev` or `npm run build` in the `admin/` directory before running `tsc` to confirm the route tree is regenerated.

**Detection:** Add a new route file, then run `npx tsc -b --noEmit` without running `vite build` first. If it errors on routeTree imports, the build order is wrong.

**Phase relevance:** Every phase that adds new admin UI routes. Reminder in the phase plan when adding theme editor and pass editor routes.

---

### Pitfall 11: Unsaved Changes Not Guarded — Navigating Away Loses Theme Edit

**What goes wrong:** A tenant admin opens the theme JSON editor or form editor and makes changes. They accidentally click a navigation link in the sidebar before saving. TanStack Router navigates away immediately. The unsaved changes are lost. No confirmation prompt appears.

**Why it happens:** TanStack Router's `beforeLoad` guard runs at route load time, not during navigation away. Client-side navigation is synchronous unless explicitly blocked. Without a navigation block, the editor component unmounts and all local state is gone.

**Consequences:** Operators lose 10+ minutes of theme configuration work. Because the admin UI is a tenant admin tool (not a casual consumer app), this is a meaningful productivity loss that will generate support tickets.

**Prevention:**
- Use TanStack Router's navigation blocking API (`useBlocker`) to intercept navigation when the editor has unsaved changes. Show a confirmation dialog: "You have unsaved changes. Leave without saving?"
- Track `isDirty` state in the editor — true when the current config differs from the last saved config. Only activate the blocker when `isDirty === true`.
- Also handle browser-level navigation (tab close, browser back button) with `beforeunload` event listener. TanStack Router's `useBlocker` only handles in-app navigation.
- The blocker should be removed (or resolved) on successful save, so it does not fire after the user clicks "Save" and then navigates.

**Detection:** Open the theme editor, make any change, do not save, click a different page link. If you are navigated away without a confirmation dialog, the guard is missing.

**Phase relevance:** Phase that builds the JSON editor and form editor.

---

### Pitfall 12: Theme Config Images — Preview Shows Broken Image Boxes for URLs Not Accessible from Browser

**What goes wrong:** `ThemeConfig.images` stores URLs (e.g., `https://cdn.school.edu/logo.png`). The pass preview component renders `<img src={config.images?.logo}>` directly. If the URL requires authentication, is behind a VPN, or is hosted on a domain with restrictive CORS headers, the image fails to load silently — the preview shows a broken image box. The operator cannot tell if the URL is wrong or if the preview is simply unable to fetch it.

**Why it happens:** The preview renders URLs as direct `<img>` tags without any pre-validation. CORS and auth restrictions are only visible at render time, not at config time.

**Consequences:** Operators think their image URL is broken and start debugging a working URL. Or they assume the preview not showing an image is expected behavior and ship a theme with an actually broken image URL.

**Prevention:**
- When an image fails to load in the preview (`onError` handler on `<img>`), show a distinct indicator: "Image unavailable in preview (check URL)." Do not show a generic broken image icon.
- For the form editor's image URL inputs, add an in-browser validation: after the user enters a URL, attempt to load it in a hidden `<img>` element and report success or failure. This gives immediate feedback before saving.
- Add a note in the UI: "Images are fetched by the server at pass generation time, not by this preview. CORS restrictions in the browser do not affect pass generation."

**Detection:** Enter a URL that requires authentication (`https://internal.school.edu/logo.png`) in the image URL field. Observe whether the preview shows the image correctly, a broken image icon, or a clear error message.

**Phase relevance:** Phase that builds the form editor and preview widget.

---

### Pitfall 13: Pass Field Editor Sends Partial `student` Body — `updatePass` Overwrites with Missing Fields

**What goes wrong:** The existing `updatePass` in `pass.service.ts` receives a full `CreatePassInput['student']` object and does: `updatedStudentData = { ...existingStudentData, ...incomingStudent }`. If the pass field editor only sends the fields the operator changed (e.g., just `{ first_name: "Jane" }`), the spread clobbers all other student fields with `undefined`. The `studentData` JSONB in the database then has `last_name: undefined`, `birthdate: undefined`, etc. The next time a `.pkpass` is regenerated from this pass, the signer receives incomplete student data.

**Why it happens:** Partial update via spread with undefined values is a common JavaScript footgun. The editor form may not include fields the operator did not change, so those keys are simply absent from the submitted object.

**Consequences:** Pass regeneration fails or produces a `.pkpass` with empty fields. On APNs device fetch, Apple Wallet opens a pass with blank student name.

**Prevention:**
- The pass field editor must always submit the complete `student` object, not just the changed fields. Load the current `studentData` when the editor opens and pre-populate all fields. The submit action sends the full populated form, not a diff.
- Add a TypeScript type guard at the API layer: `PATCH /admin/api/passes/:passId` should require all student fields in the body schema, rejecting partial submissions with a 422.
- In `updatePass`, before the spread, validate that all required student fields are present in the incoming object.

**Detection:** Open the pass editor, change only `first_name`, submit. Fetch the stored pass via `GET /admin/api/passes/:passId`. Verify that `last_name`, `birthdate`, and all other student fields are still present in `studentData`. If any are null or missing, the partial update bug is active.

**Phase relevance:** Phase that builds pass field editing.

---

### Pitfall 14: TanStack Query Cache Stale After Theme Save — Preview Shows Old Data

**What goes wrong:** The theme editor saves a theme via `PATCH /v1/themes/:themeId`. TanStack Query's mutation `onSuccess` handler does not invalidate the theme detail query. When the user navigates from the theme editor to another page and back, TanStack Query serves the cached pre-save version of the theme config. The preview renders the old config. The operator believes their save did not take effect and saves again (possibly overwriting a second change).

**Why it happens:** Mutation `onSuccess` cache invalidation is opt-in. Without explicitly calling `queryClient.invalidateQueries({ queryKey: ['themes', themeId] })`, the cache retains the pre-mutation snapshot.

**Consequences:** Apparent "save not working" UX bug. Double-saves. Operator confusion. If the operator edits the cached (old) config and saves again, they overwrite the most recent version.

**Prevention:**
- In every mutation that modifies a theme (`PATCH`, and any future `POST /v1/themes`), add `onSuccess: () => queryClient.invalidateQueries({ queryKey: ['themes'] })`. This invalidates both the list query and any detail queries.
- Use the existing queryKey hierarchy pattern: `['themes']` for list, `['themes', themeId]` for detail. Invalidating `['themes']` with `exact: false` clears both.
- After a successful save, update the editor's "baseline" config (the value compared against current editor state to compute `isDirty`). This prevents the unsaved-changes guard (Pitfall 11) from firing immediately after a save.

**Detection:** Save a theme change. Navigate away and back. Observe whether the editor shows the new value or the old value. If old, TanStack Query cache invalidation is missing.

**Phase relevance:** Phase that builds the theme editor. Establish the mutation + invalidation pattern on the first save operation.

---

### Pitfall 15: Admin API for Theme Edit Uses Tenant API Key Auth — Not Admin Session JWT

**What goes wrong:** The existing `PATCH /v1/themes/:themeId` is protected by `tenantAuth` plugin, which validates an `Authorization: Bearer <tenant_api_key>` header. The admin UI uses a session JWT (not the raw tenant API key) for all its `/admin/api/` requests. If the theme editor calls `PATCH /v1/themes/:themeId` directly (reusing the SIS API endpoint), the admin session JWT is rejected by `tenantAuth` (which validates the Argon2-hashed API key, not the JWT).

**Why it happens:** The existing `/v1/themes` routes predate the admin session system. Reusing them from the admin UI requires either: (a) adding a new admin-authenticated `/admin/api/themes/:themeId` proxy route, or (b) restructuring auth to accept both credential types on `/v1/themes`.

**Consequences:** The theme editor produces 401 errors when calling the theme API, and the developer is confused because the session JWT is valid for other admin routes.

**Prevention:**
- Add a new `/admin/api/themes` route group under `adminSessionPlugin` protection. These routes authenticate with the session JWT and call `theme.service.ts` functions directly (same service layer, different auth middleware).
- Do NOT route admin UI requests through the `/v1/` endpoints — those are for SIS machine-to-machine use, and the authentication model is incompatible.
- The admin themes API should also enforce that the `tenantId` comes from the verified session JWT, not from a URL parameter supplied by the client (re: Pitfall 4 from the v1.5 PITFALLS.md).

**Detection:** Log in to the admin UI as a tenant admin. Open the network tab. Inspect the `Authorization` header on the theme PATCH request. If it contains the raw API key rather than the session JWT, the wrong auth path is being used.

**Phase relevance:** Phase that builds the theme editor. Must be designed before the first API call from the editor is implemented.

---

## Minor Pitfalls

---

### Pitfall 16: JSON Editor Formats User's JSON on Save — Unexpected Key Reordering

**What goes wrong:** The JSON editor (CodeMirror or Monaco) formats or pretty-prints JSON on save. The `positions` object key order changes. Because the existing renderers use explicit `for...of` loops over `positions.secondary`, `positions.auxiliary`, `positions.back` (not `Object.entries`), key reordering does not affect rendering. However, the `google_overrides` and `apple_overrides` objects are shallow-merged and may rely on key insertion order for operator-intended precedence. If the editor reorders keys in overrides, the operator's intended merge order may be lost.

**Prevention:**
- Use the canonical explicit key order defined in `ThemeConfig` when serializing: `positions` first (header, primary, secondary, auxiliary, back in that order), then `colors`, `images`, then `apple_overrides`, `google_overrides` last.
- Do not use `JSON.stringify`'s key ordering as a canonical order — it follows insertion order, which depends on how the editor constructed the object.
- Note in the editor UI that `apple_overrides` and `google_overrides` are shallow-merged (last key wins for scalar conflicts) and key order does not affect functional outcome for non-conflicting keys.

**Phase relevance:** Phase that builds the JSON editor. Minor issue, but worth documenting for operators.

---

### Pitfall 17: Preview Component Loads Theme Images via External Fetch — Adds Latency and Can Fail in Air-Gapped Environments

**What goes wrong:** The live preview widget renders `config.images?.logo` as an `<img>` src. If the admin UI is served from a Docker container in an air-gapped school network (no outbound internet), external image CDN URLs in the theme config fail to load. The preview shows broken images permanently. Operators in these environments may conclude the theme editor is broken.

**Prevention:**
- Show image preview with graceful fallback: if the `<img>` fails to load, show a labeled placeholder box ("Logo — image unavailable in preview").
- Add a tooltip: "Images are fetched by the pass generation server, not this browser. Preview failures do not affect pass generation."
- For the theme editor's image URL inputs, validate the URL format client-side (must be a valid absolute URL) without attempting a live fetch in the preview for validation purposes.

**Phase relevance:** Phase that builds the live preview widget. Low severity but affects usability in constrained environments.

---

## Phase-Specific Warnings (v2.0)

| Phase Topic | Likely Pitfall | Mitigation |
|-------------|---------------|------------|
| Theme PATCH from editor | Partial config wipes existing fields (positions, images, overrides) | Always send full `ThemeConfig` on PATCH; load current theme on editor open; deep merge on save |
| Google Wallet textModulesData | Partial array in PATCH replaces all text modules on device | Always use `buildTextModulesForPatch` to reconstruct full array before PATCH |
| APNs push + admin UX | Fire-and-forget push shows success even when APNs delivery fails | UI copy must distinguish "saved" from "delivered to device"; asynchronous delivery is expected |
| Monaco/CodeMirror bundle size | Static import doubles admin SPA load time | Lazy load with `React.lazy` + `Suspense`; prefer CodeMirror 6 for JSON editing |
| Live preview re-renders | Every keystroke triggers preview re-render + renderer call | Debounce preview update ~300ms; keep editor value and preview state separate |
| Apple text overflow | CSS preview does not show Apple's truncation behavior | Add character count warnings; annotate recommended max lengths; note "preview is approximate" |
| Apple vs Google layout model | Form editor positions look different per platform | Two-tab preview (Apple + Google); annotate each position with per-platform layout note |
| Invalid JSON in editor | Renderer throws on malformed ThemeConfig; crashes editor | Wrap preview update in try/catch; show last valid preview on error |
| Duplicate fields across positions | Same StudentFieldName in secondary and back; Apple key collision | Frontend validation: each field appears in at most one position |
| New theme editor routes | routeTree.gen.ts stale if tsc runs before vite build | Always run `vite build` before `tsc -b`; commit routeTree.gen.ts |
| Unsaved changes navigation | Router navigates away without confirmation | `useBlocker` from TanStack Router + `beforeunload` event |
| Image URL CORS in preview | External images blocked by browser CORS in preview | `onError` fallback with clear message; note server fetches images, not browser |
| Pass field editor partial submit | Only changed fields sent; `updatePass` spreads undefined values | Pre-populate all student fields; submit complete object |
| TanStack Query stale after save | Theme editor shows pre-save data after navigation | `queryClient.invalidateQueries` in mutation `onSuccess` |
| Theme editor uses wrong auth | `/v1/themes` uses `tenantAuth` (API key); admin UI uses session JWT | Add `/admin/api/themes` under `adminSessionPlugin`; do not call `/v1/` from admin UI |

---

## Sources

- Project source code: `src/lib/renderers/apple.renderer.ts` — `hexToRgb` assumes valid hex; no defensive guard — HIGH confidence
- Project source code: `src/lib/renderers/google.renderer.ts` — `buildTextModules` builds complete array; comment warns against `Object.entries` for ordering — HIGH confidence
- Project source code: `src/services/pass.service.ts` — APNs push and Google PATCH are both fire-and-forget `void async IIFE`; `updatePass` uses spread merge — HIGH confidence
- Project source code: `src/services/theme.service.ts` — `updateTheme` replaces full `config` JSONB; `validateThemeConstraints` checks counts but not duplicates — HIGH confidence
- Project source code: `src/routes/v1/themes.ts` — `tenantAuth` plugin on all `/v1/themes` routes; incompatible with admin session JWT — HIGH confidence
- Project source code: `src/lib/signers/apple.signer.ts` — uses `canonicalField.field` as Apple `key`; duplicate keys undefined behavior — HIGH confidence
- Google Wallet developer docs: [Update Passes Classes and Passes Objects](https://developers.google.com/wallet/generic/use-cases/updates) — "When making patch requests to update arrays, the original array is replaced with the one included in the request body" — HIGH confidence (official docs)
- Apple Wallet developer docs: [PassFields](https://developer.apple.com/documentation/walletpasses/passfields) — field count constraints for generic pass with square barcode — HIGH confidence (official docs)
- PassNinja: [Designing Apple Wallet Passes: Text Alignment, Layout, and Behavior](https://www.passninja.com/blogs/design-tips/designing-apple-wallet-passes-text-alignment-layout-and-behavior) — primary field ~20 char limit; truncation behavior — MEDIUM confidence
- TanStack Router GitHub: [Discussion #1218 — Should routeTree.gen.ts be gitignored?](https://github.com/TanStack/router/discussions/1218) — recommendation to commit the file — HIGH confidence (official discussion)
- TanStack Router GitHub: [Issue #4912 — ENOENT in CI when tsc runs before vite build](https://github.com/TanStack/router/issues/4912) — confirmed CI build order issue — HIGH confidence
- TanStack Router docs: [Navigation Blocking](https://tanstack.com/router/v1/docs/framework/react/guide/navigation-blocking) — `useBlocker` API for unsaved changes guard — HIGH confidence (official docs)
- Sourcegraph blog: [Migrating from Monaco Editor to CodeMirror](https://sourcegraph.com/blog/migrating-monaco-codemirror) — Monaco 2.4MB download; CodeMirror 1.26MB gzipped with full feature set — MEDIUM confidence
- npm compare: [codemirror vs monaco-editor](https://npm-compare.com/codemirror,monaco-editor) — CodeMirror 6 ~300KB core vs Monaco ~5-10MB uncompressed — MEDIUM confidence
- TanStack Query docs: [Invalidations from Mutations](https://tanstack.com/query/v4/docs/react/guides/invalidations-from-mutations) — `queryClient.invalidateQueries` on mutation success — HIGH confidence (official docs)
- Apple developer forum: [Wallet Pass Push Notifications](https://developer.apple.com/forums/thread/758991) — silent push behavior and delivery not guaranteed — MEDIUM confidence
