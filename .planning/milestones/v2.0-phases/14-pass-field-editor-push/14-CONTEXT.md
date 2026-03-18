# Phase 14: Pass Field Editor + Push - Context

**Gathered:** 2026-03-17
**Status:** Ready for planning

<domain>
## Phase Boundary

Editable student data fields on the pass detail page, with a live pass preview alongside, and a Save + Push action that persists changes to the database and triggers APNs push + Google Wallet update to the student's installed pass. Phase 14 requires a new backend admin API PATCH endpoint (session-JWT gated). Form-based theme editing (Phase 15) is a separate phase.

</domain>

<decisions>
## Implementation Decisions

### Page Layout
- **60/40 split** — full rework of the pass detail page to accommodate the preview widget
- Form + sections (student fields, platform status, timestamps) in the **left 60%** column
- `PassPreviewWidget` in the **right 40%** column, sticky so it stays visible while scrolling
- Narrow viewports (<1024px): stack vertically — form on top, preview below (same responsive behavior as Phase 13)
- **Sticky page header** containing "Save + Push" (dot badge when any field is dirty) + "Discard" buttons — always accessible while scrolling (matches Phase 13 pattern)
- Discard reverts all field inputs to their originally loaded values

### Edit UX
- **Always editable** — student field inputs are shown immediately when the page loads (no read/edit mode toggle)
- Field-level change indicators: **highlighted input border** (amber/yellow ring) on modified inputs
- **Dot badge on "Save + Push" button** when any field differs from the loaded value (same dot badge pattern as Phase 13 Save button)
- **`useBlocker` navigation guard** when fields are dirty — prevents accidental loss of unsaved edits on navigation away
- Save + Push opens a **confirmation dialog** before submitting — text: "Update will be sent to the student's installed pass. Device refresh may take ~30 seconds."
- Successful save: toast notification, dot badge clears, page stays on the pass detail
- Save failure: toast error with failure detail

### Preview Theme
- Fetch the **pass's actual theme** via its `themeId` (backend GET /passes/:id already returns `themeId` via full row select; expose in PassDetail type)
- Fetch theme config via `GET /admin/api/themes/:themeId` (Phase 13 endpoint) — load alongside the pass detail
- **Live update as fields change** — pass current edited field values as `studentData` prop to PassPreviewWidget as user types; no debounce needed (renderers are synchronous pure functions)

### Editable Fields
- **authToken remains always hidden** — internal Apple signing token; editing it would break pass authentication
- **Image URL fields are now editable** — `logo_url`, `logo_2x_url`, `thumbnail_url`, `thumbnail_2x_url`, `icon_url`, `hero_url` are included in the editable form (removed from HIDDEN_STUDENT_KEYS, keeping only `authToken` hidden)
- Image URL fields use the **same text input** as all other student fields — no special image picker UI
- All editable fields use the same `<Input>` component and follow the same change-indicator behavior

### Claude's Discretion
- Exact amber/yellow color value for dirty-field highlight
- Order of fields in the form (whether to alphabetize or preserve original object key order)
- Loading/skeleton state while pass detail + theme are being fetched in parallel
- Error state if the theme fetch fails (fall back to no preview, or show error indicator)
- Exact wording of the confirmation dialog title and button labels

</decisions>

<specifics>
## Specific Ideas

- The sticky header + dot badge pattern from Phase 13 should be reused exactly — the admin UI should feel consistent across all editor pages
- The ~30 second delivery caveat in the confirmation dialog is intentional — be honest about push not being instant delivery

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets
- `admin/src/components/pass-preview/PassPreviewWidget.tsx`: accepts `ThemeConfig` prop + optional `studentData: Record<StudentFieldName, string>` — plug directly into the 40% preview pane; designed for this phase from Phase 12
- `admin/src/components/ui/input.tsx`: existing Input component for editable student fields
- `admin/src/components/ui/dialog.tsx`: existing Dialog for Save + Push confirmation dialog
- `admin/src/components/ui/button.tsx`: existing Button for Save + Push, Discard, and dialog actions
- `admin/src/lib/api-client.ts`: `apiFetch` utility — use for all admin API calls
- `src/routes/admin-api/passes.ts`: existing admin passes routes — add PATCH /:id here alongside the existing GET/DELETE/POST reissue-links routes
- `src/services/pass.service.ts`: `updatePass(db, passId, tenantId, config, student)` — already handles DB update + APNs push + Google Wallet patch; Phase 14 just needs a thin admin API wrapper
- `src/routes/admin-api/themes.ts` (Phase 13): `GET /admin/api/themes/:themeId` — use to fetch the pass's theme config

### Established Patterns
- TanStack Query `useQuery` + `useMutation` for data fetching and mutations (existing passes pattern)
- `apiFetch` for all admin API calls in the frontend
- 60/40 responsive split layout established in Phase 13 JSON editor (`admin/src/routes/_tenant/themes.$themeId.edit.tsx`)
- Sticky page header with action buttons: Phase 13 pattern
- All dynamic colors in preview use inline `style={}` — Tailwind v4 cannot generate runtime utility classes (Phase 12 decision)
- Sonner toast for success/failure (Phase 13 — already set up)
- `useBlocker` from TanStack Router for navigation guard (Phase 13 pattern)
- Admin API auth: `onRequest` hook checking `request.adminSession?.role === 'tenant_admin'`
- Parallel `useQuery` calls with `Promise.all` or separate query keys — pass detail and theme can load in parallel

### Integration Points
- **New backend endpoint needed**: `PATCH /admin/api/passes/:id` — thin wrapper over `updatePass`, tenant_admin guard, accepts `{ student: Record<string, string> }` body
- `PassDetail` type in frontend needs `themeId: string` added (backend already returns it via `select()`)
- `PassPreviewWidget` receives `ThemeConfig` (from fetched theme) + `studentData` (from form state) — both fed as props; no API calls inside the widget
- Phase 13 themes admin routes already exist — no new backend work needed for theme fetch

</code_context>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope.

</deferred>

---

*Phase: 14-pass-field-editor-push*
*Context gathered: 2026-03-17*
