# Phase 15: Form-Based Theme Editor - Context

**Gathered:** 2026-03-18
**Status:** Ready for planning

<domain>
## Phase Boundary

Build a form-based editor tab on the existing theme editor page — dropdowns and inputs for field positions, colors, and image URLs — with live preview. No JSON required for tenant admins who use the form tab. The JSON editor (Phase 13) remains available on the same page via a tab toggle. Backend theme API routes already exist from Phase 13; Phase 15 is frontend-only.

</domain>

<decisions>
## Implementation Decisions

### Access point
- The existing `/themes/$themeId/edit` page gains a **JSON | Form** tab toggle within the editor pane
- **Form tab is the default** — form is the primary mode; JSON is the advanced alternative
- Both tabs share the same in-memory ThemeConfig state — switching tabs does not lose unsaved work
- **Form → JSON transition**: switching to the JSON tab serializes the current form state into pretty-printed JSON
- **JSON → Form transition**: switching to the Form tab parses the current JSON and populates the form from it
- One Save button persists regardless of which tab is active; dot badge and useBlocker apply to both modes

### Position slot management
- Each position section (header, primary, secondary, auxiliary, back) uses **add/remove buttons**:
  - `+ Add field` button per position — disabled (greyed) when the position is at its platform max
  - `[x]` remove button per slot
- Each slot contains: a **field dropdown** (StudentFieldName) + an **optional custom label text input** (placeholder: "Auto (e.g. First Name)")
- **Inline count badge** on each position section header: `X / max` — turns amber when at the position's max
- Combined sec+aux Apple limit (max 4 total) shown as a note between the secondary and auxiliary sections: e.g. "Secondary + Auxiliary combined: 2 / 4 (Apple limit)"
- `back` position has no cap — add button always active

### Combined-field support
- Form only supports `{ field: StudentFieldName }` single-field slots — `{ fields: [...], separator }` combined fields are NOT editable via the form
- If an existing theme has combined-field slots, they render as **read-only rows** in the form: label "Combined field — edit via JSON tab" with the field names listed (no dropdown, no remove button)
- Combined-field slots are preserved as-is in the ThemeConfig when saving from the form

### Color inputs
- Each color (background, foreground, label): **native `<input type="color">` swatch + hex text input** side by side
- **Bidirectional sync**: changing the swatch updates the hex input; typing a valid hex in the text input updates the swatch
- Invalid hex input (e.g. `#ggxxxx`) shows a red border on the hex input; swatch stays at the last valid color
- Live preview updates immediately on any valid color change (no debounce needed — synchronous pure renderers)

### Image URL inputs
- Logo, hero, thumbnail, icon — each is a plain text input for a URL
- After the input: attempt to load the URL in a hidden `<img>` tag
  - **On success**: show a small inline thumbnail preview below the input
  - **On error**: show broken-image icon + "Image could not be loaded" message
- Live preview updates as URL inputs change (only when image loads successfully)

### Claude's Discretion
- Exact form layout / section ordering (suggested: Positions first, then Colors, then Images)
- react-hook-form + useFieldArray implementation details for the position slots repeater
- Whether a `<select>` or shadcn Select component is used for field dropdowns
- Exact amber color value for count badge when at max
- Order of StudentFieldName options in the field dropdowns
- Loading/error state if form tries to parse invalid JSON when switching from JSON tab

</decisions>

<specifics>
## Specific Ideas

- Phase 13 sticky header + dot badge pattern should be reused exactly — the form tab is just another mode of the same page, so the header UX is identical
- Combined-field read-only rows are a graceful degradation — don't silently drop them, don't crash, just show them as non-editable with a clear pointer to JSON tab

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets
- `admin/src/routes/_tenant/themes.$themeId.edit.tsx`: The existing JSON editor page — Phase 15 adds a tab toggle inside the editor pane (60% left column); the sticky header and save/discard logic remain unchanged
- `admin/src/components/pass-preview/PassPreviewWidget.tsx`: Already in use on this page — no changes needed; form state feeds it via the shared `lastValidConfig` state
- `admin/src/components/ui/tabs.tsx`: Existing Tabs component (Radix primitive) — use for JSON | Form toggle
- `admin/src/components/ui/input.tsx`: Existing Input component — use for label text inputs and image URL inputs
- `admin/src/components/ui/button.tsx`: Existing Button — use for + Add field / [x] remove buttons
- `admin/src/lib/preview/types.ts`: `ThemeConfig`, `CanonicalField`, `StudentFieldName` types — form state maps directly to ThemeConfig

### Established Patterns
- TanStack Router file-based routing: this phase modifies an existing route file (`themes.$themeId.edit.tsx`) — no new route files needed, so no `vite build` before `tsc -b` ordering concern
- All dynamic colors via inline `style={}` — Tailwind v4 can't generate runtime utility classes (Phase 12 decision)
- Seed-once pattern with `useEffect` + length guard — established in Phase 14; applies to form initialization
- `isDirty` computed inline — Phase 14 decision; form dirty state follows same approach
- Sonner toast already installed; useBlocker pattern already in this file

### Integration Points
- `admin/src/routes/_tenant/themes.$themeId.edit.tsx`: Phase 15 adds the tab toggle and a new `ThemeFormEditor` component into the existing 60% left pane; `lastValidConfig` / `setLastValidConfig` already drive the preview — form state feeds this same state setter
- `admin/src/lib/preview/types.ts` — `ThemeConfig` is the canonical output type; form serializes to ThemeConfig on save and on tab switch
- `STATE.md` blocker: "react-hook-form useFieldArray behavior with position-constrained repeaters needs verification during Phase 15 planning" — researcher should investigate this

</code_context>

<deferred>
## Deferred Ideas

- Drag-to-reorder fields within a position — explicitly deferred to v2.1+ (ENHANCE-02 in REQUIREMENTS.md)
- Bidirectional real-time JSON↔form sync — deferred to v2.1+ (ENHANCE-03); Phase 15 uses one-way sync at tab-switch time only

</deferred>

---

*Phase: 15-form-based-theme-editor*
*Context gathered: 2026-03-18*
