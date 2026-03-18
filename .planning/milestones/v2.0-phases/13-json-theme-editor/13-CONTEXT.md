# Phase 13: JSON Theme Editor - Context

**Gathered:** 2026-03-17
**Status:** Ready for planning

<domain>
## Phase Boundary

Build the JSON theme editor in the tenant admin UI: a themes list page, a CodeMirror 6 editor with live pass preview alongside, save/discard/navigation-guard UX, and the backend admin API routes (session-JWT-gated) to persist theme changes. The editor replaces the current JSON-only workflow where themes can only be updated via the v1 tenant API key. Form-based editing (Phase 15) and pass field editing (Phase 14) are separate phases.

</domain>

<decisions>
## Implementation Decisions

### Themes navigation
- New top-level nav item "Themes" alongside Passes in the tenant admin sidebar/header
- `/themes` list page: table of themes with name, default badge, edit action, set-default action, delete/archive action
- `/themes/:themeId/edit` route: the JSON editor page
- "New Theme" button on the list page opens a blank editor for creating a new theme
- Route pattern follows the existing passes pattern (`_tenant/themes.index.tsx`, `_tenant/themes.$themeId.edit.tsx`)

### Editor/preview layout
- Side-by-side split: **60% editor / 40% preview**
- On narrow viewports (below ~1024px): stack vertically — editor full-width on top, preview below
- Sticky page header containing: theme name (editable inline) + Save button (dot badge when dirty) + Discard button
- Theme name is editable inline on the editor page — rename saves together with config on Save

### Live preview sync
- Preview updates in real time as the admin types valid JSON (debounce ~300ms)
- When JSON has parse errors: preview retains last valid state, small warning banner shown **above the preview card**: "Fix JSON errors to update preview" — disappears when JSON is valid again
- Save button is **disabled** when the editor has JSON parse errors, with a tooltip: "Fix JSON errors before saving"

### Save & error feedback
- Successful save: toast notification ("Theme saved"), dot badge clears, editor stays on the page
- PATCH failure (network error or backend validation error): toast error message with failure detail
- Discard: reverts editor content to last saved theme JSON (no toast needed)
- Navigation guard: `useBlocker` when editor content differs from last saved state — standard browser-style confirmation before leaving

### Backend admin API routes
- New routes at `/admin/api/themes` (session-JWT-gated, tenant_admin role, thin layer over theme.service.ts)
- Operations needed: GET / (list), GET /:themeId (single), POST / (create), PATCH /:themeId (update name + config), DELETE /:themeId (archive), POST /:themeId/default (set default)
- Auth pattern mirrors `adminApiPassesRoutes` — `onRequest` hook checking `request.adminSession?.role === 'tenant_admin'`
- Must be registered in the admin-api plugin alongside the existing passes/tenants routes

### Claude's Discretion
- CodeMirror 6 extension configuration (JSON lang, linting, basic setup)
- Debounce implementation details (useDeferredValue vs setTimeout)
- Blank editor initial JSON for "New Theme" creation (reasonable default config structure)
- Exact toast library/component (Sonner or shadcn toast — whichever is already set up)
- Loading state on Save button during the PATCH mutation
- Empty state for the themes list (no themes created yet)

</decisions>

<specifics>
## Specific Ideas

- The editor page header is sticky so Save/Discard are always accessible while scrolling through long JSON
- Theme name editing and config editing are unified — a single Save persists both

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets
- `admin/src/components/pass-preview/PassPreviewWidget.tsx`: Phase 12 output — accepts `ThemeConfig` prop, renders Apple/Google tabbed preview. Plug directly into the 40% preview pane.
- `admin/src/lib/preview/types.ts`: `ThemeConfig` type — parse editor JSON to this type before passing to widget.
- `admin/src/components/ui/tabs.tsx`: Existing Tabs for Apple/Google toggle inside PassPreviewWidget (already embedded).
- `admin/src/components/ui/badge.tsx`: Default badge for themes list (existing).
- `admin/src/components/ui/button.tsx`, `dialog.tsx`: Existing — for discard confirmation dialog and delete confirmation.
- `admin/src/lib/api-client.ts`: `apiFetch` utility — use for all admin API calls.
- `src/routes/admin-api/passes.ts`: Pattern for admin API route with `tenant_admin` role guard.
- `src/services/theme.service.ts`: All theme operations already implemented — admin API routes are thin wrappers.

### Established Patterns
- TanStack Router file-based routing: new route files require `vite build` before `tsc -b` (CI build order concern from STATE.md)
- TanStack Query for data fetching: `useQuery` / `useMutation` pattern used in passes routes
- URL-synced search params via `validateSearch` (passes list pattern) — themes list likely needs page/sort params too
- `apiFetch` for API calls in admin frontend — returns typed JSON, throws on non-2xx
- All dynamic colors in preview use inline `style={}` (Phase 12 decision — Tailwind v4 can't generate runtime utility classes)
- `useBlocker` from TanStack Router for navigation guards (JSEDIT-02 requirement)
- Admin API auth: `onRequest` hook checking `request.adminSession?.role === 'tenant_admin'`

### Integration Points
- New admin API plugin registered in the same place as `adminApiPassesRoutes` — check `src/app.ts` for registration point
- `PassPreviewWidget` receives parsed `ThemeConfig` as prop — the editor feeds it JSON.parse() of valid editor content
- Phase 15 (Form Editor) will reuse the same `/admin/api/themes` backend routes and the same `PassPreviewWidget`
- Phase 14 (Pass Field Editor) reuses `PassPreviewWidget` independently — no dependency on Phase 13

</code_context>

<deferred>
## Deferred Ideas

- Resizable split panes (shadcn Resizable) — explicitly deferred to v2.1+ in REQUIREMENTS.md (ENHANCE-01)
- Schema-aware JSON autocompletion (CodeMirror JSON schema plugin) — deferred to v2.1+ (ENHANCE-05)
- Bidirectional JSON↔form sync — deferred to v2.1+ (ENHANCE-03)

</deferred>

---

*Phase: 13-json-theme-editor*
*Context gathered: 2026-03-17*
