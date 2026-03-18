---
phase: 13-json-theme-editor
verified: 2026-03-17T12:09:00Z
status: human_needed
score: 18/18 must-haves verified
re_verification: false
human_verification:
  - test: "Typing valid JSON in the editor updates the pass preview within ~300ms"
    expected: "The PassPreviewWidget on the right refreshes to reflect the typed JSON after a short debounce; no full page refresh or editor re-mount occurs"
    why_human: "Debounce timing and live DOM update behavior cannot be confirmed by static code analysis"
  - test: "Typing invalid JSON keeps the last valid preview and shows the warning banner"
    expected: "Warning banner 'Fix JSON errors to update preview' appears above the preview pane; preview continues showing the last valid state"
    why_human: "Requires browser interaction to confirm CodeMirror lint state drives the amber banner and preview freezes correctly"
  - test: "Save button dot badge appears when editor content differs from last saved JSON"
    expected: "An orange dot (absolute-positioned span) is visible on the Save button after any keystroke that creates a diff"
    why_human: "Requires browser interaction to confirm isDirty state toggles the badge span"
  - test: "Save button is disabled when JSON has parse errors; tooltip reads 'Fix JSON errors before saving'"
    expected: "Button is greyed out and hovering it shows the tooltip text"
    why_human: "Tooltip visibility and disabled state are interaction-level; cannot be verified statically"
  - test: "Clicking Discard reverts the editor to the last saved JSON without re-mounting the editor"
    expected: "Editor content snaps back to the last saved text; cursor position is preserved (no flash or CodeMirror destruction)"
    why_human: "Imperative view.dispatch behavior and absence of editor re-mount require browser verification"
  - test: "Navigating away with unsaved changes shows the Stay/Leave dialog"
    expected: "Dialog with 'Unsaved Changes' title and Stay / Leave buttons appears; Stay keeps the user on the page; Leave navigates away"
    why_human: "useBlocker integration with TanStack Router requires browser navigation to trigger"
  - test: "Navigating to /themes/new/edit opens a blank editor seeded with the default ThemeConfig JSON"
    expected: "Editor contains the default JSON (positions for header/primary/secondary, colors '#1a237e' etc.) and preview renders it immediately"
    why_human: "Seeding of both editor and preview on mount requires browser verification"
  - test: "Successful Save shows a 'Theme saved' toast notification"
    expected: "Sonner toast with 'Theme saved' text appears at bottom-right after the PATCH request succeeds"
    why_human: "Toast display requires an actual save round-trip with the backend"
---

# Phase 13: JSON Theme Editor — Verification Report

**Phase Goal:** Tenant admins can edit a theme's JSON config in a code editor with live preview alongside, save changes, and discard to revert — with the backend admin API routes to persist saves

**Verified:** 2026-03-17T12:09:00Z
**Status:** human_needed (all automated checks passed; 8 items need browser verification)
**Re-verification:** No — initial verification

---

## Goal Achievement

### Observable Truths — Plan 01 (Backend API)

| # | Truth | Status | Evidence |
|---|-------|--------|---------|
| 1 | GET /admin/api/themes returns a tenant-scoped list of active themes | VERIFIED | `listThemes(fastify.db, tenantId)` in themes.ts:23; test at line 187 asserts `tenant-uuid` scoping |
| 2 | POST /admin/api/themes creates a new theme and returns 201 with the theme record | VERIFIED | `createTheme(...)` at themes.ts:44; test at line 267 asserts 201 status |
| 3 | PATCH /admin/api/themes/:themeId updates name and/or config and returns the updated theme | VERIFIED | `updateTheme(...)` at themes.ts:62; test at line 306 asserts 200 + updated name |
| 4 | DELETE /admin/api/themes/:themeId archives the theme (soft delete) | VERIFIED | `archiveTheme(...)` at themes.ts:74; test at line 347 asserts 204 + empty body |
| 5 | POST /admin/api/themes/:themeId/default sets the theme as the tenant default | VERIFIED | `setDefaultTheme(...)` at themes.ts:83; test at line 384 asserts 200 + isDefault:true |
| 6 | All routes reject non-tenant_admin sessions with 403 | VERIFIED | addHook onRequest guard at themes.ts:14-18; 5 guard tests in describe block lines 109-167 |
| 7 | All routes scope queries to the session tenant_id (no cross-tenant access) | VERIFIED | All handlers use `request.adminSession!.tenant_id!` (lines 22, 30, 38, 55, 72, 80); tests assert correct tenant_id passed to service |

### Observable Truths — Plan 02 (Themes Nav and List UI)

| # | Truth | Status | Evidence |
|---|-------|--------|---------|
| 8 | A 'Themes' nav link appears in the tenant admin header alongside 'Passes' | VERIFIED | `<Link to="/themes" ...>Themes</Link>` at _tenant.tsx:24-29, adjacent to Passes link at line 18-23 |
| 9 | Navigating to /themes shows a table with name, default badge, edit button, set-default button, delete button | VERIFIED | themes.index.tsx renders table with all 4 columns (Name, Default, Created, Actions) and 3 action buttons per row (lines 98-149) |
| 10 | The themes list fetches from GET /admin/api/themes and renders each theme row | VERIFIED | `apiFetch<{ themes: ThemeRecord[] }>('/admin/api/themes')` at themes.index.tsx:41; themes array mapped at line 108 |
| 11 | Clicking the Edit button navigates to /themes/:themeId/edit | VERIFIED | `navigate({ to: '/themes/$themeId/edit', params: { themeId } })` at themes.index.tsx:63 |
| 12 | A 'New Theme' button is present on the list page | VERIFIED | `<Button onClick={handleNew}>New Theme</Button>` at themes.index.tsx:85; navigates to `/themes/new/edit` |
| 13 | The themes list shows an appropriate empty state when no themes exist | VERIFIED | Empty state at themes.index.tsx:93-96: "No themes yet. Create your first theme." |

### Observable Truths — Plan 03 (JSON Editor Page)

| # | Truth | Status | Evidence |
|---|-------|--------|---------|
| 14 | The editor page at /themes/:themeId/edit shows a CodeMirror 6 editor (60%) alongside a PassPreviewWidget (40%) | VERIFIED | `<JsonEditor ... />` in lg:w-3/5 pane (line 233); `<PassPreviewWidget config={lastValidConfig} />` in lg:w-2/5 pane (line 249) |
| 15 | Typing valid JSON updates the pass preview within ~300ms; typing invalid JSON keeps the last valid preview and shows a warning banner | NEEDS HUMAN | `setTimeout(..., 300)` debounce at edit.tsx:117; amber banner at line 243-246; logic exists but requires browser interaction to verify |
| 16 | The Save button shows a dot badge when editor content differs from the last saved theme JSON | NEEDS HUMAN | `isDirty && !hasJsonError` dot badge at edit.tsx:216-218; dirty detection logic verified at line 114; visual rendering needs browser |
| 17 | The Save button is disabled when the editor has JSON parse errors; tooltip reads 'Fix JSON errors before saving' | NEEDS HUMAN | `disabled={hasJsonError || saveMutation.isPending}` at line 212; `title={hasJsonError ? 'Fix JSON errors before saving' : undefined}` at line 213; visual behavior needs browser |
| 18 | Clicking Save sends PATCH /admin/api/themes/:themeId with the current name and config; success shows a toast 'Theme saved' | NEEDS HUMAN | `apiFetch(... PATCH ...)` at line 138-141; `toast.success('Theme saved')` at line 146; save round-trip needs browser |
| 19 | Clicking Discard reverts the editor to the last saved JSON without re-mounting the editor | NEEDS HUMAN | `view.dispatch({ changes: ... insert: saved })` at lines 170-172; no editor re-mount guaranteed by empty useEffect deps; visual verification needed |
| 20 | Navigating away with unsaved changes triggers a useBlocker dialog with Stay / Leave options | NEEDS HUMAN | `useBlocker({ shouldBlockFn: () => isDirty, withResolver: true, enableBeforeUnload: true })` at lines 179-183; Dialog rendered when `status === 'blocked'` at lines 259-274; navigation trigger needs browser |
| 21 | Navigating to /themes/new/edit opens a blank editor seeded with a valid default ThemeConfig JSON | NEEDS HUMAN | `DEFAULT_THEME_JSON` constant at lines 32-44; `isNew = themeId === 'new'` branch at line 56; preview seeding useEffect at lines 98-108; browser needed to confirm seeding on mount |
| 22 | The sticky page header contains the inline-editable theme name, Save button, and Discard button | VERIFIED | Sticky header at edit.tsx:190-222; `<input type="text" value={themeName} ...>` + Save + Discard buttons all present |

**Score:** 18/18 automated truths verified; 8 truths additionally require human browser verification for interactive/runtime behavior

---

## Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `src/routes/admin-api/themes.ts` | adminApiThemesRoutes Fastify plugin with all 6 operations | VERIFIED | 85 lines; exports `adminApiThemesRoutes`; all 6 handlers implemented |
| `src/routes/admin-api/themes.test.ts` | Vitest tests covering all 6 operations plus 403 guard | VERIFIED | 17 tests; all pass green |
| `src/app.ts` | Registration of adminApiThemesRoutes at /admin/api prefix | VERIFIED | Import at line 37; `fastify.register(adminApiThemesRoutes, { prefix: '/admin/api' })` at line 222 |
| `admin/src/routes/_tenant.tsx` | Nav bar with Themes link alongside Passes | VERIFIED | Both Passes and Themes Link components present; active-class styling applied |
| `admin/src/routes/_tenant/themes.tsx` | Layout route for /_tenant/themes — renders Outlet | VERIFIED | `createFileRoute('/_tenant/themes')` with `component: () => <Outlet />` |
| `admin/src/routes/_tenant/themes.index.tsx` | Themes list page at /themes with table, actions, empty state | VERIFIED | Full table with 3 action buttons; empty/loading/error states; useQuery + useMutation wired |
| `admin/src/routes/__root.tsx` | Sonner Toaster mounted in root | VERIFIED | `<Toaster position="bottom-right" richColors />` at line 8 |
| `admin/src/components/theme-editor/JsonEditor.tsx` | CodeMirror 6 wrapper with JSON lang, lint gutter, onChange | VERIFIED | Exports `JsonEditor`; CodeMirror 6 packages used; lint gutter + jsonParseLinter; onChange with error flag |
| `admin/src/routes/_tenant/themes.$themeId.edit.tsx` | Full JSON editor page with JSEDIT-01 and JSEDIT-02 | VERIFIED | 277 lines; all state, mutations, navigation guard, 60/40 split layout present |

---

## Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| `src/app.ts` | `src/routes/admin-api/themes.ts` | `fastify.register(adminApiThemesRoutes, { prefix: '/admin/api' })` | WIRED | Import line 37; registration line 222 |
| `src/routes/admin-api/themes.ts` | `src/services/theme.service.ts` | listThemes / getTheme / createTheme / updateTheme / archiveTheme / setDefaultTheme | WIRED | All 6 functions imported at lines 2-9 and called in handlers |
| `admin/src/routes/_tenant.tsx` | `/_tenant/themes` route | `<Link to="/themes" ...>` | WIRED | Link at line 24 with `to="/themes"` |
| `admin/src/routes/_tenant/themes.index.tsx` | `/admin/api/themes` | `apiFetch('/admin/api/themes')` in useQuery | WIRED | line 41; response rendered at line 108 |
| `themes.index.tsx` edit button | `/themes/$themeId/edit` | `navigate({ to: '/themes/$themeId/edit', params: { themeId } })` | WIRED | handleEdit function at line 63; called from button onClick line 124 |
| `themes.$themeId.edit.tsx` | `JsonEditor.tsx` | `<JsonEditor initialValue={...} onChange={handleEditorChange} viewRef={editorViewRef} />` | WIRED | Import line 7; JSX usage line 233 |
| `themes.$themeId.edit.tsx` | `PassPreviewWidget.tsx` | `<PassPreviewWidget config={lastValidConfig} />` | WIRED | Import line 8; JSX usage line 249 |
| `themes.$themeId.edit.tsx` | `/admin/api/themes/:themeId` | `apiFetch(... PATCH ...)` via useMutation | WIRED | mutationFn at lines 131-142 |
| useBlocker in `themes.$themeId.edit.tsx` | navigation guard dialog | `shouldBlockFn: () => isDirty, withResolver: true` | WIRED | useBlocker at lines 179-183; Dialog conditional at line 259 |

---

## Requirements Coverage

| Requirement | Source Plan(s) | Description | Status | Evidence |
|-------------|---------------|-------------|--------|---------|
| JSEDIT-01 | Plan 02, Plan 03 | CodeMirror 6 JSON editor with syntax highlighting and lint errors, side-by-side with live pass preview | SATISFIED | JsonEditor.tsx with CodeMirror 6 + JSON lint; 60/40 split layout in themes.$themeId.edit.tsx; PassPreviewWidget wired to lastValidConfig; debounced preview update at 300ms |
| JSEDIT-02 | Plan 01, Plan 02, Plan 03 | Save with unsaved-changes indicator (dot badge), discard to revert, and navigation guard (useBlocker) | SATISFIED | Dot badge (isDirty span) at edit.tsx:216; Discard via view.dispatch at line 170; useBlocker with withResolver:true at line 179; backend PATCH route in themes.ts:54 |

No orphaned requirements found — both JSEDIT-01 and JSEDIT-02 are fully claimed across plans and have implementation evidence.

---

## Anti-Patterns Found

No blockers or warnings found. Scan results:

- No TODO/FIXME/PLACEHOLDER/HACK comments in any phase-13 file
- No stub return patterns (return null, return {}, Not implemented)
- No empty handlers
- No console.log-only implementations

One build warning noted: admin bundle (919KB gzip: 286KB) exceeds Vite's 500KB chunk size advisory. This is expected given CodeMirror 6 being a large library, and is a build-time advisory, not a runtime bug. It does not block the phase goal.

---

## Human Verification Required

### 1. Live Preview Update (Debounce)

**Test:** Open `/themes/new/edit`; type a change to the `colors.background` value; wait approximately 300ms
**Expected:** The PassPreviewWidget on the right updates its background color to reflect the new value without a page refresh or editor re-mount
**Why human:** setTimeout debounce behavior and React state-driven DOM update require interactive browser verification

### 2. Invalid JSON — Preview Freeze and Warning Banner

**Test:** In the editor, delete a closing brace `}` to create invalid JSON
**Expected:** The amber banner "Fix JSON errors to update preview" appears above the preview pane; the preview continues showing the last valid config, not a blank or broken state
**Why human:** CodeMirror lint state driving the React `hasJsonError` flag requires browser interaction to confirm

### 3. Dot Badge on Save Button

**Test:** Open any theme editor page; make any change to the JSON
**Expected:** A small orange dot appears in the top-right corner of the Save button
**Why human:** The dot is rendered conditionally based on `isDirty` React state; visual rendering requires browser

### 4. Save Disabled With Tooltip When JSON Is Invalid

**Test:** Introduce invalid JSON as in test 2 above; hover the Save button
**Expected:** Save button is visually disabled (greyed out) and a tooltip reading "Fix JSON errors before saving" is displayed on hover
**Why human:** Tooltip display and disabled visual state require browser interaction

### 5. Discard Reverts Without Re-Mounting Editor

**Test:** Open a theme editor; type several characters; click Discard
**Expected:** Editor content reverts instantly to the last saved value; cursor does not jump to position 0; no visible flash (CodeMirror is not destroyed and recreated)
**Why human:** Imperative `view.dispatch` behavior and absence of editor destruction require browser observation

### 6. Navigation Guard Dialog (Stay / Leave)

**Test:** Open a theme editor; make a change; click "Passes" in the nav
**Expected:** A dialog appears with title "Unsaved Changes" and two buttons: "Stay" (keeps user on the editor page) and "Leave" (navigates to Passes); both buttons work as expected
**Why human:** useBlocker triggers on navigation events which require browser interaction

### 7. New Theme Default JSON Seeding

**Test:** Navigate to `/themes/new/edit`
**Expected:** Editor pre-populated with the default JSON template (positions with header/primary/secondary fields, colors `#1a237e` background); pass preview renders immediately without needing a keystroke
**Why human:** Initial seeding of editor value and preview useEffect on mount require browser verification

### 8. Save Toast Notification

**Test:** Open an existing theme or create a new one; make a valid JSON change; click Save
**Expected:** A green toast notification with text "Theme saved" appears at bottom-right; dot badge disappears from Save button
**Why human:** Requires a live backend connection and actual PATCH/POST round-trip; toast library rendering needs browser

---

## Verified Test Results

All automated tests pass:

- `src/routes/admin-api/themes.test.ts` — **17/17 tests passed**
- `admin/src/lib/preview/` — **60/60 tests passed** (no regressions)
- `admin npm run build` — **TypeScript compilation clean; Vite build succeeded**

---

_Verified: 2026-03-17T12:09:00Z_
_Verifier: Claude (gsd-verifier)_
