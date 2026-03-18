---
phase: 15-form-based-theme-editor
verified: 2026-03-18T08:18:00Z
status: human_needed
score: 7/7 automated must-haves verified
re_verification: false
human_verification:
  - test: "Form tab is shown by default on page load"
    expected: "The Form tab is active (not JSON tab) when navigating to /themes/:themeId/edit"
    why_human: "Default tab state (activeTab: 'form') is code-verified but requires browser to confirm the initial render shows Form content"
  - test: "Field dropdowns, count badges, and add/remove buttons render correctly for all five positions"
    expected: "Five section headers visible (Header, Primary, Secondary, Auxiliary, Back), each with a 'X / max' count badge and an '+ Add field' button; clicking adds a row; at cap the button greys out and badge turns yellow"
    why_human: "Component logic is wired but visual rendering and interactive behavior require browser"
  - test: "Secondary + Auxiliary combined note and cap enforcement"
    expected: "Note 'Secondary + Auxiliary combined: X / 4 (Apple limit)' visible between Secondary and Auxiliary sections; adding fields across both until total reaches 4 disables both add buttons"
    why_human: "Runtime combined-cap logic (disableAddSecondary / disableAddAuxiliary) requires interactive testing"
  - test: "Color pickers update the live preview immediately"
    expected: "Changing the native color swatch or typing a valid hex in Background/Foreground/Label inputs updates the PassPreviewWidget in real time; invalid hex shows red border on the text input and does not update the preview"
    why_human: "Live preview update and red-border visual require browser; no debounce delay to verify"
  - test: "Image URL input shows thumbnail on success and error message on failure"
    expected: "Entering a reachable image URL shows an inline thumbnail below the input; entering an unreachable URL shows 'Image could not be loaded'"
    why_human: "Depends on network probe via hidden img element — requires live browser environment"
  - test: "Tab switch Form to JSON serializes form state into CodeMirror"
    expected: "Clicking the JSON tab after making form edits shows JSON that reflects current positions, colors, and images in CodeMirror"
    why_human: "Requires interactive tab-switch coordination across two imperative refs"
  - test: "Tab switch JSON to Form resets form; invalid JSON shows banner and blocks switch"
    expected: "Clicking Form tab after editing JSON resets all form sections; editing JSON to be syntactically invalid then clicking Form tab shows 'JSON has errors — fix them in the JSON tab first' banner and the active tab stays on JSON"
    why_human: "Abort-on-invalid-JSON behavior (handleTabChange early return) requires live browser interaction"
  - test: "Save reads from active tab; Discard resets both editors"
    expected: "Clicking Save while on Form tab calls formEditorRef.getConfig() and persists; Discard from either tab resets both JSON editor and form to lastSavedRef content"
    why_human: "Cross-editor coordination and mutation outcome require browser + API"
  - test: "isDirty dot badge and useBlocker guard apply from both tabs"
    expected: "Making any change on either tab shows the orange dot badge on Save; navigating away shows 'Unsaved Changes' dialog"
    why_human: "Dirty-tracking comparison (JSON.stringify vs lastSavedRef) and navigation guard require browser interaction"
  - test: "Combined-field slots rendered as read-only rows in form tab"
    expected: "After adding a combined field in JSON tab (e.g. secondary: [{fields:['first_name','last_name']}]) and switching to Form, a read-only row shows 'Combined field — edit via JSON tab: first_name, last_name' without an editable slot row"
    why_human: "Round-trip combined-field handling across tab switch requires browser interaction with specific JSON input"
---

# Phase 15: Form-Based Theme Editor Verification Report

**Phase Goal:** Tenant admins can edit a theme's field positions, colors, and image URLs through a form UI — with live preview — without touching JSON
**Verified:** 2026-03-18T08:18:00Z
**Status:** human_needed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths (from ROADMAP.md Success Criteria)

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | Dropdowns allow assigning student data fields to canonical positions with per-position count limits shown inline | VERIFIED | `PositionSection.tsx` renders a `Badge` with `{fields.length} / {cap}`, turns `variant="yellow"` at cap; `disableAdd` prop disables the "+ Add field" button at cap |
| 2 | Color picker inputs accept hex values and update the live pass preview immediately | VERIFIED | `ColorRow.tsx` has bidirectional swatch + text input; calls `onChange` directly (no debounce); `handleBgColorChange` / `handleFgColorChange` / `handleLabelColorChange` call `onConfigChange` immediately; invalid hex: `className={isValidHex(textValue) ? '' : 'border-red-500'}` |
| 3 | Image URL inputs show inline error fallback when URL cannot be loaded | VERIFIED | `ImageUrlRow.tsx` renders hidden probe `<img>` with `onError={() => setStatus('error')}` and `<p className="text-xs text-red-500 mt-1">Image could not be loaded</p>` |
| 4 | Saving from the form sends complete ThemeConfig (deep merge with existing data) | VERIFIED | `formToThemeConfig` spreads `existingConfig` — preserves `apple_overrides`, `google_overrides`; test case in `ThemeFormEditor.test.ts` line 76 explicitly verifies this |
| 5 | Form tab is default on page load | VERIFIED | `useState<'form' | 'json'>('form')` at line 89 of `themes.$themeId.edit.tsx` |
| 6 | Tab switch coordination (form↔JSON, abort on invalid JSON) | VERIFIED | `handleTabChange` at lines 146-171; dispatches CodeMirror on form→JSON; calls `formEditorRef.current.resetFromConfig` on JSON→form; early return (no `setActiveTab`) when JSON is invalid |
| 7 | Combined-field slots preserved through round-trip | VERIFIED | `CombinedSlots` side-channel with `originalIndex`; re-inserted at correct positions in `formToThemeConfig`; TDD test at line 89 verifies combined slot at `secondary[0]`, editable at `secondary[1]` |

**Score:** 7/7 truths have verifiable code backing — all automated checks pass

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `admin/src/components/theme-editor/theme-form-utils.ts` | Pure serialization utils + types | VERIFIED | 271 lines; exports: `formToThemeConfig`, `themeConfigToForm`, `isCombinedField`, `isValidHex`, `POSITION_CAPS`, `SEC_AUX_COMBINED_MAX`, `DEFAULT_SLOT`, `STUDENT_FIELD_OPTIONS`, all types |
| `admin/src/components/theme-editor/ThemeFormEditor.test.ts` | Unit tests for utils | VERIFIED | 14 tests across 3 describe blocks; all pass (`npx vitest run` confirmed: 14/14 green) |
| `admin/src/components/theme-editor/ThemeFormEditor.tsx` | Main form component (forwardRef) | VERIFIED | 312 lines; `forwardRef` component; exports `ThemeFormEditor` + `ThemeFormEditorHandle`; 5 `useFieldArray` hooks; `useImperativeHandle` with `getConfig`/`resetFromConfig` |
| `admin/src/components/theme-editor/PositionSection.tsx` | Position group with count badge | VERIFIED | 69 lines; renders `Badge`, combined-field read-only rows, `FieldSlotRow` list, "+ Add field" button; `disableAdd` prop wired |
| `admin/src/components/theme-editor/FieldSlotRow.tsx` | Single slot row: select + input + remove | VERIFIED | 56 lines; `useController` for both `field` and `label`; native `<select>` with `STUDENT_FIELD_OPTIONS`; `Input` for label; remove button |
| `admin/src/components/theme-editor/ColorRow.tsx` | Bidirectional color swatch + hex text | VERIFIED | 46 lines; `useState` buffer for text; `useEffect` syncs on prop change; `isValidHex` guard; `border-red-500` static class on invalid |
| `admin/src/components/theme-editor/ImageUrlRow.tsx` | URL input with probe + feedback | VERIFIED | 50 lines; `'idle' | 'ok' | 'error'` status state; hidden probe `<img>`; thumbnail on `ok`; error `<p>` on `error` |
| `admin/src/routes/_tenant/themes.$themeId.edit.tsx` | Wired theme editor page with tab toggle | VERIFIED | Imports `ThemeFormEditor`, `ThemeFormEditorHandle`, `Tabs`; `activeTab` defaults to `'form'`; `handleTabChange`, `handleFormConfigChange`, updated `handleSave`/`handleDiscard` present |

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| `themes.$themeId.edit.tsx` | `ThemeFormEditor.tsx` | `import { ThemeFormEditor, type ThemeFormEditorHandle }` | WIRED | Line 8 of edit page; `formEditorRef` assigned and passed as `ref={formEditorRef}` to component |
| `ThemeFormEditor.tsx` | `theme-form-utils.ts` | `import { formToThemeConfig, themeConfigToForm, POSITION_CAPS, ... } from './theme-form-utils'` | WIRED | Lines 8-16 of ThemeFormEditor; all imported names used in component body |
| `handleTabChange` (form→JSON) | `editorViewRef.current.dispatch` | Imperative CodeMirror dispatch | WIRED | Lines 151-155; dispatches full document replacement with JSON.stringify of form config |
| `handleTabChange` (JSON→form) | `formEditorRef.current.resetFromConfig` | Imperative ThemeFormEditorHandle call | WIRED | Line 163; called after successful JSON.parse; catch block sets `formTabJsonError` and returns early |
| `handleDiscard` | both `editorViewRef.current.dispatch` + `formEditorRef.current.resetFromConfig` | Atomic reset of both editors | WIRED | Lines 213-226; dispatches JSON to CodeMirror and calls resetFromConfig from `lastSavedRef.current` |
| `handleSave` (form tab) | `formEditorRef.current.getConfig()` | Reads from active tab | WIRED | Lines 201-203; calls `getConfig()` when `activeTab === 'form'` |

### Requirements Coverage

| Requirement | Source Plans | Description | Status | Evidence |
|-------------|-------------|-------------|--------|----------|
| FRMEDIT-01 | 15-01, 15-02, 15-03 | Field position dropdowns to assign fields to canonical positions with per-position count limits displayed inline | SATISFIED | `PositionSection` renders Badge with count, `disableAdd` enforces cap; `FieldSlotRow` provides native select dropdown; all five positions rendered in `ThemeFormEditor` |
| FRMEDIT-02 | 15-01, 15-02, 15-03 | Color pickers (background, foreground, label) with hex input and image URL inputs with error fallback | SATISFIED | `ColorRow` provides native swatch + hex text with red border on invalid hex; `ImageUrlRow` provides URL input with probe image and error message |

No orphaned requirements — REQUIREMENTS.md traceability table lists only FRMEDIT-01 and FRMEDIT-02 for Phase 15, both covered.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| — | — | None found | — | No stubs, placeholders, empty return bodies, or dynamic Tailwind class construction detected |

The three `placeholder=` strings in FieldSlotRow, ColorRow, and ImageUrlRow are HTML `placeholder` attributes on inputs — not anti-patterns.

### Human Verification Required

All 10 items below require a running browser with the dev server (`cd admin && npm run dev`).

#### 1. Form Tab Default on Load
**Test:** Navigate to `/themes/:themeId/edit`. Observe which tab is active before any interaction.
**Expected:** The Form tab content is shown; the Form tab trigger is active/selected.
**Why human:** Initial render visual state cannot be verified by static analysis alone.

#### 2. Five Position Sections with Count Badges and Add/Remove
**Test:** On the Form tab, observe the five position sections. Click "+ Add field" on Header once, then again.
**Expected:** Header section shows count badge "0 / 1" initially, then "1 / 1" after adding; badge turns yellow at cap; button is disabled after adding 1 field.
**Why human:** Interactive add/remove button behavior and badge color change require browser.

#### 3. Secondary + Auxiliary Combined Cap
**Test:** Add two fields to Secondary, then try to add more to Auxiliary until combined = 4.
**Expected:** Note "Secondary + Auxiliary combined: X / 4 (Apple limit)" updates as fields are added; once total = 4, both "+ Add field" buttons become disabled.
**Why human:** Runtime secAuxTotal computation and bidirectional cap enforcement require interactive testing.

#### 4. Color Picker Live Preview Updates
**Test:** Change the Background color swatch. Also type an invalid hex like "#gg0000" in the text input.
**Expected:** PassPreviewWidget updates background color immediately; invalid hex shows red border on text input; swatch does not update on invalid hex.
**Why human:** Real-time preview update (via `onConfigChange`) and visual red border require browser.

#### 5. Image URL Thumbnail and Error Fallback
**Test:** Enter `https://picsum.photos/200` in Logo field; then enter `https://invalid.invalid/img.png`.
**Expected:** Reachable URL shows a small thumbnail (`h-12 w-auto`); unreachable URL shows "Image could not be loaded".
**Why human:** Hidden probe image load/error callbacks depend on network requests in a live browser.

#### 6. Tab Switch Form to JSON Serializes Form State
**Test:** Add a field to Secondary, change background color, then click the JSON tab.
**Expected:** CodeMirror editor shows JSON with `secondary` populated and `colors.background` reflecting the chosen color.
**Why human:** Cross-editor state copy via imperative ref requires browser interaction.

#### 7. Tab Switch JSON to Form — Valid JSON Resets Form
**Test:** Switch to JSON tab, manually add `{"fields":["first_name","last_name"],"separator":" "}` to secondary array, then switch back to Form.
**Expected:** Secondary section shows a read-only "Combined field — edit via JSON tab: first_name, last_name" row instead of an editable slot.
**Why human:** Combined-field round-trip through tab switch requires browser interaction.

#### 8. Tab Switch JSON to Form — Invalid JSON Shows Banner and Blocks Switch
**Test:** Switch to JSON tab, delete a closing brace to make JSON invalid, then click the Form tab trigger.
**Expected:** The banner "JSON has errors — fix them in the JSON tab first before switching to Form" appears; the active tab remains on JSON.
**Why human:** Early-return abort on parse failure and banner visibility require browser interaction.

#### 9. Save and Discard Behavior from Both Tabs
**Test:** Make a form change (observe orange dot badge on Save). Click Save. Then make another change and click Discard.
**Expected:** Save persists data (success toast, dot badge disappears, `lastSavedRef` updated); Discard reverts both editors to last saved state and clears dirty.
**Why human:** API mutation outcome, toast display, and cross-editor reset require browser + API.

#### 10. useBlocker Navigation Guard
**Test:** Make any form change (dot badge appears), then attempt to navigate to a different page.
**Expected:** "Unsaved Changes" dialog appears with "Stay" and "Leave" buttons; clicking "Stay" keeps the page; clicking "Leave" navigates away.
**Why human:** Navigation-level router interception requires browser navigation behavior.

### Gaps Summary

No automated gaps found. The codebase fully implements the expected logic:

- All 8 artifacts exist, are substantive (not stubs), and are wired into the page.
- All 6 key links verified by import and usage analysis.
- Both requirements (FRMEDIT-01, FRMEDIT-02) have clear implementation evidence.
- 14 TDD tests all pass; full 74-test suite green; TypeScript compiles with zero errors.
- No TODO/FIXME/placeholder anti-patterns in any new file.

The 10 human-verification items cover visual rendering, real-time interaction, and browser-level navigation behavior that cannot be verified by static analysis or unit tests. These are expected for a UI phase of this nature.

---
_Verified: 2026-03-18T08:18:00Z_
_Verifier: Claude (gsd-verifier)_
