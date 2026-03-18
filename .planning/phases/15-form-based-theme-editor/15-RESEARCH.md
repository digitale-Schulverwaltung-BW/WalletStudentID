# Phase 15: Form-Based Theme Editor - Research

**Researched:** 2026-03-18
**Domain:** React form UI — dynamic field arrays, color inputs, image URL validation, tab state management
**Confidence:** HIGH

---

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

- The existing `/themes/$themeId/edit` page gains a **JSON | Form** tab toggle within the editor pane
- **Form tab is the default** — form is the primary mode; JSON is the advanced alternative
- Both tabs share the same in-memory ThemeConfig state — switching tabs does not lose unsaved work
- **Form → JSON transition**: switching to the JSON tab serializes the current form state into pretty-printed JSON
- **JSON → Form transition**: switching to the Form tab parses the current JSON and populates the form from it
- One Save button persists regardless of which tab is active; dot badge and useBlocker apply to both modes
- Each position section uses **add/remove buttons**; `+ Add field` disabled when at platform max
- Each slot: **field dropdown** (StudentFieldName) + **optional custom label text input**
- **Inline count badge** `X / max` on each position section header — turns amber at max
- Combined sec+aux Apple limit (max 4 total) shown as a note between secondary and auxiliary sections
- `back` position has no cap — add button always active
- Form only supports `{ field: StudentFieldName }` single-field slots — combined fields (`{ fields: [...] }`) render as **read-only rows**
- Combined-field slots are preserved as-is in ThemeConfig when saving from the form
- Each color: **native `<input type="color">` swatch + hex text input** side by side, bidirectional sync
- Invalid hex input shows a red border; swatch stays at last valid color
- Image URL inputs (logo, hero, thumbnail, icon) show inline thumbnail on success or broken-image error on failure
- Live preview updates immediately on any valid change (no debounce)

### Claude's Discretion

- Exact form layout / section ordering (suggested: Positions first, then Colors, then Images)
- react-hook-form + useFieldArray implementation details for the position slots repeater
- Whether a `<select>` or shadcn Select component is used for field dropdowns
- Exact amber color value for count badge when at max
- Order of StudentFieldName options in the field dropdowns
- Loading/error state if form tries to parse invalid JSON when switching from JSON tab

### Deferred Ideas (OUT OF SCOPE)

- Drag-to-reorder fields within a position — deferred to v2.1+ (ENHANCE-02)
- Bidirectional real-time JSON/form sync — deferred to v2.1+ (ENHANCE-03); Phase 15 uses one-way sync at tab-switch time only
</user_constraints>

---

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| FRMEDIT-01 | Field position dropdowns to assign fields to canonical positions with per-position count limits displayed inline | useFieldArray with rules.maxLength; per-position cap constants; combined-field read-only row pattern |
| FRMEDIT-02 | Color pickers (background, foreground, label) with hex input and image URL inputs with error fallback | Native `<input type="color">` + controlled hex text state; `<img onLoad/onError>` pattern |
</phase_requirements>

---

## Summary

Phase 15 is a pure-frontend addition to the existing theme editor page (`themes.$themeId.edit.tsx`). It adds a Form tab alongside the existing JSON tab, sharing one in-memory `ThemeConfig` state. The main engineering questions are: (1) how to manage the multi-position dynamic field arrays efficiently, (2) how to wire native color inputs with hex text fields bidirectionally, and (3) how to handle the combined-field graceful degradation.

The key dependency finding is that `react-hook-form` is NOT currently installed in `admin/package.json`. The CONTEXT.md designates its use as Claude's discretion. Research confirms `useFieldArray` from react-hook-form v7 is the right tool: it handles append/remove with correct React 19 compatibility, supports `rules.maxLength` for per-position caps, and its field-array pattern is the standard approach for this class of problem. The alternative — managing five separate `useState` arrays — produces more code and more bug surface.

The color input pattern requires no new library. A single `useState<string>` per color holds the canonical hex value. The native `<input type="color">` and a plain text `<input>` both read/write from the same state. Image URL validation uses a React `<img>` with `onLoad`/`onError` handlers — no library needed.

**Primary recommendation:** Install react-hook-form v7 (`npm install react-hook-form`). Use `useFieldArray` for each of the five position sections within one parent `useForm`. Manage color and image inputs with plain controlled React state outside of RHF (they are simple scalars, not arrays). Extract a `ThemeFormEditor` component for the form tab content.

---

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| react-hook-form | ^7.x (current: 7.69.0) | Dynamic field arrays + form state | Built-in useFieldArray, maxLength rules, React 19 compatible, minimal re-renders |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| (none new) | — | Color + image inputs use native HTML + React state | Single-value scalars need no form library |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| react-hook-form useFieldArray | Five useState arrays | More code, manual ID generation, no built-in key management — worse DX with no benefit |
| Native `<input type="color">` | react-colorful or similar | Extra bundle weight; native input fully sufficient for hex-only color picking |
| `<img onLoad/onError>` | Dedicated image validation library | Overkill; HTML image loading events cover the requirement exactly |

**Installation:**
```bash
cd admin && npm install react-hook-form
```

---

## Architecture Patterns

### Recommended Component Structure

```
admin/src/
├── components/
│   └── theme-editor/
│       ├── JsonEditor.tsx              # existing — unchanged
│       ├── ThemeFormEditor.tsx         # NEW — form tab content
│       ├── PositionSection.tsx         # NEW — one position group (header/primary/etc.)
│       ├── FieldSlotRow.tsx            # NEW — single slot row (dropdown + label input + remove)
│       ├── ColorRow.tsx                # NEW — swatch + hex text pair
│       └── ImageUrlRow.tsx             # NEW — URL input + inline preview/error
└── routes/
    └── _tenant/
        └── themes.$themeId.edit.tsx    # modified — add tab toggle, wire ThemeFormEditor
```

### Pattern 1: useFieldArray per Position Section

**What:** Each canonical position (header, primary, secondary, auxiliary, back) gets one `useFieldArray` call, all sharing the same `control` from one `useForm`. The form schema mirrors `ThemeConfig.positions`.

**When to use:** Any time a form has a variable-length list of structured rows with add/remove.

**Key behavior of useFieldArray:**
- `fields` array contains current rows, each with an auto-generated `.id` (UUID-like string) — use as React key
- `append({ field: '' as StudentFieldName, label: '' })` adds a new slot; requires a complete object
- `remove(index)` deletes the row at that index
- `rules.maxLength` enforces the per-position cap declaratively — `append` still fires, but the rules error surfaces on `formState.errors.header?.root`
- The max check for the add-button disable should be done imperatively (`fields.length >= MAX`) not via rules alone, because rules are for validation messages, not UI disabling

**Example:**
```typescript
// Source: https://react-hook-form.com/docs/usefieldarray
const { control, getValues, setValue } = useForm<FormValues>({
  defaultValues: { header: [], primary: [], secondary: [], auxiliary: [], back: [] },
});

const { fields: headerFields, append: appendHeader, remove: removeHeader } =
  useFieldArray({ control, name: 'header', rules: { maxLength: 1 } });

// key MUST be field.id, not index
headerFields.map((field, index) => (
  <FieldSlotRow key={field.id} index={index} control={control} name="header" onRemove={() => removeHeader(index)} />
));

// Disable add button when at cap
<button disabled={headerFields.length >= POSITION_CAPS.header} onClick={() => appendHeader({ field: 'first_name', label: '' })}>
  + Add field
</button>
```

### Pattern 2: Position Cap Constants

**What:** Define platform maximums as a constant object so they are used consistently in cap badge logic, disable logic, and the combined sec+aux note.

```typescript
// Source: ThemeConfig JSDoc in admin/src/lib/preview/types.ts
const POSITION_CAPS = {
  header:    1,
  primary:   1,
  secondary: 2,
  auxiliary: 2,
  back:      Infinity,
} as const;

const SEC_AUX_COMBINED_MAX = 4; // Apple limit
```

**The combined sec+aux constraint** requires a separate check in the add-button disable for secondary and auxiliary:
```typescript
const secAuxTotal = secondaryFields.length + auxiliaryFields.length;
// Disable secondary add if: at individual max OR combined >= 4
const disableAddSecondary =
  secondaryFields.length >= POSITION_CAPS.secondary || secAuxTotal >= SEC_AUX_COMBINED_MAX;
```

### Pattern 3: Combined-Field Read-Only Row Detection

**What:** When a `CanonicalField` item has the `fields` property (an array) rather than `field` (a string), the form tab cannot edit it. Render it as a read-only information row.

```typescript
// Source: admin/src/lib/preview/types.ts — CanonicalField union type
function isCombinedField(f: CanonicalField): f is { fields: StudentFieldName[]; separator?: string; label?: string } {
  return Array.isArray((f as { fields?: unknown }).fields);
}
```

The form initialization must separate combined-field slots out before populating `useFieldArray`:
- Editable slots → populate into RHF field array
- Combined slots → store in separate `useState<CombinedFieldSlot[]>` per position, rendered as non-interactive rows
- On save / tab-switch to JSON, merge them back in their original positions

### Pattern 4: Form ↔ ThemeConfig Serialization

**What:** Two-way conversion between the RHF form state and `ThemeConfig`.

**formToThemeConfig (on save and on switch to JSON tab):**
```typescript
function formToThemeConfig(
  formValues: FormValues,
  combinedSlots: Record<PositionName, CombinedFieldSlot[]>,
  existingConfig: ThemeConfig,
): ThemeConfig {
  return {
    ...existingConfig,           // preserves apple_overrides, google_overrides
    positions: {
      header:    mergeWithCombined(formValues.header, combinedSlots.header),
      primary:   mergeWithCombined(formValues.primary, combinedSlots.primary),
      // etc.
    },
    colors: { background: formValues.bgColor, foreground: formValues.fgColor, label: formValues.labelColor },
    images: { logo: formValues.logoUrl, hero: formValues.heroUrl, thumbnail: formValues.thumbUrl, icon: formValues.iconUrl },
  };
}
```

**themeConfigToForm (on mount and on switch to Form tab from JSON tab):**
```typescript
function themeConfigToForm(config: ThemeConfig): { formValues: FormValues; combinedSlots: ... } {
  // For each position: filter CanonicalField[] into editable (single-field) and combined groups
}
```

**When switching JSON → Form:** parse the current JSON editor text first; if JSON is invalid, show an inline error in the form tab header (do not crash). This covers the "loading/error state when switching" discretion item.

### Pattern 5: Bidirectional Color Sync

**What:** Controlled state approach — no library needed.

```typescript
const [bgColor, setBgColor] = useState(config.colors.background); // e.g. "#1a237e"

// Swatch drives state directly
<input type="color" value={bgColor} onChange={(e) => setBgColor(e.target.value)} />

// Text input validates hex before committing to state
<input
  type="text"
  value={bgColor}
  onChange={(e) => {
    const val = e.target.value;
    if (/^#[0-9a-fA-F]{6}$/.test(val)) {
      setBgColor(val);
    }
    // Show red border while invalid — derive from regex test, not state
  }}
  className={isValidHex(textVal) ? '' : 'border-red-500'}
/>
```

The live preview updates: color state feeds into `formToThemeConfig()` and the result is passed to `setLastValidConfig` in the parent — same flow as the JSON editor's `handleEditorChange`.

### Pattern 6: Image URL Validation with Inline Preview

**What:** Pure HTML image loading event — React's `onLoad`/`onError` on a hidden `<img>`.

```typescript
const [status, setStatus] = useState<'idle' | 'ok' | 'error'>('idle');

<input type="text" value={url} onChange={(e) => { setUrl(e.target.value); setStatus('idle'); }} />
{url && (
  <img
    src={url}
    className="hidden"
    onLoad={() => setStatus('ok')}
    onError={() => setStatus('error')}
  />
)}
{status === 'ok' && <img src={url} alt="" className="mt-1 h-12 w-auto border rounded" />}
{status === 'error' && <p className="text-xs text-red-500 mt-1">Image could not be loaded</p>}
```

Each URL input (logo, hero, thumbnail, icon) gets its own status state. The hidden probe image and the visible thumbnail can share the same `src` — the browser caches the load.

### Pattern 7: Tab Toggle and Shared State Integration

**What:** The existing `themes.$themeId.edit.tsx` currently renders `<JsonEditor>` directly in the editor pane. Phase 15 wraps this in a `<Tabs>` with `value` controlled by a `useState<'json' | 'form'>`.

The shared `lastValidConfig` + `setLastValidConfig` already drives the preview. The Form tab calls `setLastValidConfig` directly on any valid change. The JSON tab continues using its debounced `handleEditorChange`.

**On tab switch to JSON:** call `editorViewRef.current.dispatch(...)` to update the CodeMirror content with `JSON.stringify(formToThemeConfig(...), null, 2)`.

**On tab switch to Form:** call `themeConfigToForm(JSON.parse(editorText))` to populate the RHF reset.

**isDirty across both tabs:** A single `isDirty` boolean at the page level. Both editors report upward. The form computes dirty by comparing `JSON.stringify(formToThemeConfig(values))` to `JSON.stringify(lastSavedRef.current)` — or use RHF's `formState.isDirty` with a synced `defaultValues` reset.

### Anti-Patterns to Avoid

- **Using index as key for useFieldArray:** Always use `field.id`. Index keys cause input value confusion when rows are removed mid-list.
- **Calling `append` + `remove` in the same event handler:** RHF batches state updates inconsistently with sequential mutations. Use `useEffect` for reactive follow-on actions.
- **Appending an empty object `{}`:** RHF requires fully populated default values for type correctness and to avoid controlled/uncontrolled switching. Always append `{ field: 'first_name' as StudentFieldName, label: '' }`.
- **Trying to edit combined-field slots:** They must be stored outside RHF state and merged back on save. Putting them into useFieldArray while marking them "read-only" creates confusing form state.
- **Dynamic Tailwind classes for the amber badge:** The project has an established rule (STATE.md): "Tailwind v4 cannot generate dynamic utility classes at runtime." Use the existing `<Badge variant="yellow">` component for the "at max" count display, or inline `style={{ color: '#d97706' }}`.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Unique keys for dynamic field rows | Manual UUID generation | useFieldArray auto-generates `field.id` | Stable identity across re-renders; React key requirement handled automatically |
| Per-position max enforcement UI | Custom counter state + side effects | `fields.length >= CAP` inline check for disable + Badge for display | Simpler; RHF fields array is the source of truth |
| Tab state sync on switch | Custom event bus or context | Controlled `<Tabs value>` + imperative editorView.dispatch + RHF reset | Standard imperative bridge between two controlled editors |
| Hex color format validation | Regex library | `/^#[0-9a-fA-F]{6}$/` inline — one line | The spec is simple and stable |

**Key insight:** This phase is almost entirely UI composition — existing building blocks (Tabs, Input, Button, Badge, PassPreviewWidget) and one new library (react-hook-form) cover all the complexity. The hardest part is the combined-field separation/merge logic, which is pure TypeScript data transformation.

---

## Common Pitfalls

### Pitfall 1: Combined-Field Slot Disappears on Save

**What goes wrong:** A theme that already has `{ fields: ['first_name', 'last_name'], separator: ' ' }` in secondary loses that combined slot when saved from the form because the form only tracks single-field slots.

**Why it happens:** `useFieldArray` is initialized only with editable slots. If combined slots are not stored separately and merged on save, they are silently dropped.

**How to avoid:** On form initialization, partition each `CanonicalField[]` into `editableSlots` (single-field) and `combinedSlots`. Store `combinedSlots` in `useState` per position. On `formToThemeConfig`, call a `mergeWithCombined` function that reinserts combined slots at their original indices.

**Warning signs:** Test by loading a theme with combined fields, making any change, saving, then inspecting the saved config. If combined slots are missing, this bug is present.

### Pitfall 2: Color Swatch + Hex Input Get Out of Sync

**What goes wrong:** Typing a partial hex string (`#1a2`) updates the swatch to `#1a2000` (browser pads) while the text input shows `#1a2` — they appear mismatched.

**Why it happens:** `<input type="color">` always holds a valid 7-char hex. If you attempt to keep the text input as a "display buffer" with a second state, you need two independent states.

**How to avoid:** Keep ONE hex state (`#1a237e` valid hex). The text input uses a separate uncontrolled `textValue` local state as a buffer, only committing to the shared color state when the value passes `/^#[0-9a-fA-F]{6}$/`. The swatch always reads from the committed color state.

**Warning signs:** User types `#ff` in the text input — the swatch jumps to `#ff0000`. This means the text input is directly updating color state without validation gating.

### Pitfall 3: JSON → Form Switch Crashes on Invalid JSON

**What goes wrong:** If the user has typed invalid JSON in the JSON tab and switches to Form tab, `JSON.parse` throws and the form fails to populate.

**Why it happens:** No guard before parsing editor text on tab switch.

**How to avoid:** Wrap the parse in try/catch. If JSON is invalid on switch to Form, show an inline banner in the form tab: "JSON has errors — fix them in the JSON tab first" and leave form fields at their last valid state (do not reset). This is the "loading/error state" discretion item from CONTEXT.md.

**Warning signs:** Switching to Form tab when JSON is broken causes a blank form or a React error boundary.

### Pitfall 4: isDirty False Positive After Tab Switch

**What goes wrong:** Switching JSON → Form (which calls `reset()` on the RHF form) marks the form as dirty even when no user edits have been made, because RHF's `formState.isDirty` compares to the last `defaultValues`.

**Why it happens:** `reset(themeConfigToForm(config))` updates `defaultValues`, but if done incorrectly (e.g., async), RHF may compute dirty against stale defaults.

**How to avoid:** Call `reset(values, { keepDirty: false })` after populating from JSON. The simpler alternative used in Phase 14: track `isDirty` by comparing `JSON.stringify(formToThemeConfig(getValues()))` against `JSON.stringify(existingConfig)` at save time, bypassing RHF's internal dirty tracking entirely.

### Pitfall 5: Append with Partial Object

**What goes wrong:** `appendHeader({})` causes TypeScript errors and potentially RHF state issues where the input briefly renders as uncontrolled.

**Why it happens:** RHF requires complete objects when appending to field arrays. An empty object means `field.field` is `undefined`, and a `<select>` bound to it will behave as uncontrolled.

**How to avoid:** Always define a `DEFAULT_SLOT` constant and use it: `appendHeader({ ...DEFAULT_SLOT })`.

---

## Code Examples

Verified patterns from official sources and the existing codebase:

### useFieldArray Setup (one form, five arrays)

```typescript
// Source: https://react-hook-form.com/docs/usefieldarray
import { useForm, useFieldArray } from 'react-hook-form';

interface SlotValue { field: StudentFieldName; label: string; }
interface FormValues {
  header: SlotValue[];
  primary: SlotValue[];
  secondary: SlotValue[];
  auxiliary: SlotValue[];
  back: SlotValue[];
  bgColor: string;
  fgColor: string;
  labelColor: string;
  logoUrl: string;
  heroUrl: string;
  thumbUrl: string;
  iconUrl: string;
}

const { control, getValues, reset, formState } = useForm<FormValues>({
  defaultValues: { header: [], primary: [], secondary: [], auxiliary: [], back: [],
    bgColor: '#1a237e', fgColor: '#ffffff', labelColor: '#bbdefb',
    logoUrl: '', heroUrl: '', thumbUrl: '', iconUrl: '' },
});

const { fields: headerFields, append: appendHeader, remove: removeHeader } =
  useFieldArray({ control, name: 'header' });
```

### FieldSlotRow — Native `<select>` for StudentFieldName

```typescript
// Using plain <select> (Claude's discretion: native select preferred over Radix
// to avoid adding @radix-ui/react-select dependency)
import { useController } from 'react-hook-form';

const STUDENT_FIELD_OPTIONS: { value: StudentFieldName; label: string }[] = [
  { value: 'first_name', label: 'First Name' },
  { value: 'last_name', label: 'Last Name' },
  { value: 'student_shortcode', label: 'Student Shortcode' },
  { value: 'birthdate', label: 'Birthdate' },
  { value: 'valid_from', label: 'Valid From' },
  { value: 'valid_until', label: 'Valid Until' },
  { value: 'school_name', label: 'School Name' },
  { value: 'school_url', label: 'School URL' },
];
```

### Seed-Once Pattern (matches Phase 14 established pattern)

```typescript
// Source: STATE.md — Phase 14 seed-once pattern
// "useEffect with Object.keys(formValues).length === 0 guard"
// For ThemeFormEditor, seed from lastValidConfig on first render when data arrives:
useEffect(() => {
  if (!lastValidConfig) return;
  const { formValues, combinedSlots } = themeConfigToForm(lastValidConfig);
  reset(formValues);
  setCombinedSlots(combinedSlots);
}, []); // intentionally empty — seed once at mount only
```

### Count Badge — Amber at Max

```typescript
// Source: admin/src/components/ui/badge.tsx — existing Badge component
// yellow variant: 'bg-yellow-100 text-yellow-800'
<Badge
  label={`${fields.length} / ${cap}`}
  variant={fields.length >= cap ? 'yellow' : 'neutral'}
/>
```

### Tab Switch: Form → JSON Update

```typescript
function handleTabChange(tab: 'json' | 'form') {
  if (tab === 'json' && activeTab === 'form') {
    // Serialize form state into the CodeMirror editor
    const config = formToThemeConfig(getValues(), combinedSlots, lastValidConfig ?? DEFAULT_CONFIG);
    const json = JSON.stringify(config, null, 2);
    editorViewRef.current?.dispatch({
      changes: { from: 0, to: editorViewRef.current.state.doc.length, insert: json },
    });
  }
  if (tab === 'form' && activeTab === 'json') {
    // Parse current editor text into form state
    const text = editorViewRef.current?.state.doc.toString() ?? '{}';
    try {
      const config = JSON.parse(text) as ThemeConfig;
      const { formValues, combinedSlots: cs } = themeConfigToForm(config);
      reset(formValues, { keepDirty: false });
      setCombinedSlots(cs);
    } catch {
      setFormTabJsonError(true); // surface banner in form tab
      return; // do not switch tabs
    }
  }
  setActiveTab(tab);
}
```

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Multiple `useState` arrays for form lists | `useFieldArray` from react-hook-form | RHF v7 (2021, maintained to 2025) | Stable keys, append/remove methods, built-in validation rules |
| `react-color` (heavy, unmaintained) | Native `<input type="color">` or react-colorful | 2022+ | No dependency needed for hex-only color picking |
| `<img>` onError for URL validation | Same — still current | Stable | No library needed |

**Deprecated/outdated:**
- `react-color` (casesandberg): last release 2020, unmaintained — do not use
- RHF v6 `register`-based approach: v7 uses `useController` / `Controller` for complex inputs — use v7 patterns only

---

## Open Questions

1. **RHF `formState.isDirty` vs manual comparison for the page-level `isDirty` flag**
   - What we know: Phase 14 uses manual `Object.keys(formValues).some()` approach. RHF has built-in `formState.isDirty` but it depends on defaultValues staying accurate.
   - What's unclear: Whether calling `reset()` on tab switch reliably resets RHF's baseline without spurious dirty state.
   - Recommendation: Use manual comparison (same as Phase 14 pattern) — `JSON.stringify(formToThemeConfig(getValues())) !== JSON.stringify(lastSavedRef.current)` — to avoid RHF dirty tracking edge cases. Keep it consistent with established project pattern.

2. **combined-field index preservation**
   - What we know: Combined slots need to be merged back at their original positions.
   - What's unclear: Whether the original index matters in practice (Apple and Google renderers iterate positions in order, and combined fields from a live theme should be preserved verbatim).
   - Recommendation: Store `{ index: number; field: CombinedFieldSlot }[]` per position so merge can reinsert at the correct indices. If complexity is high, document that combined slots are appended at the end of their position array (simpler, low real-world impact since combined slots are rare).

---

## Validation Architecture

### Test Framework

| Property | Value |
|----------|-------|
| Framework | vitest 4.x |
| Config file | `admin/vitest.config.ts` |
| Quick run command | `cd admin && npx vitest run src/lib/preview/` |
| Full suite command | `cd admin && npx vitest run` |

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| FRMEDIT-01 | `formToThemeConfig` serializes positions correctly (single-field slots) | unit | `cd admin && npx vitest run src/components/theme-editor/ThemeFormEditor.test.ts -t "formToThemeConfig"` | Wave 0 |
| FRMEDIT-01 | `formToThemeConfig` preserves combined-field slots untouched | unit | `cd admin && npx vitest run src/components/theme-editor/ThemeFormEditor.test.ts -t "combined"` | Wave 0 |
| FRMEDIT-01 | `themeConfigToForm` correctly partitions single-field vs combined-field slots | unit | `cd admin && npx vitest run src/components/theme-editor/ThemeFormEditor.test.ts -t "themeConfigToForm"` | Wave 0 |
| FRMEDIT-02 | Color hex validation regex accepts `#1a237e`, rejects `#ggxxxx` | unit | `cd admin && npx vitest run src/components/theme-editor/ThemeFormEditor.test.ts -t "hex"` | Wave 0 |
| FRMEDIT-01/02 | UI: form renders, tab toggle, add/remove buttons, color inputs | manual | Visual inspection in dev server | N/A — no jsdom |

> Note: `admin/vitest.config.ts` sets `environment: 'node'` — no DOM. UI component rendering tests require `environment: 'jsdom'` (add `@vitest/browser` or jsdom). For this phase, unit tests should target the pure utility functions (`formToThemeConfig`, `themeConfigToForm`, hex validator) that contain the core logic. UI behavior is verified manually.

### Sampling Rate

- **Per task commit:** `cd admin && npx vitest run src/components/theme-editor/`
- **Per wave merge:** `cd admin && npx vitest run`
- **Phase gate:** Full suite green before `/gsd:verify-work`

### Wave 0 Gaps

- [ ] `admin/src/components/theme-editor/ThemeFormEditor.test.ts` — covers FRMEDIT-01 (serialization, combined-field preservation, partitioning) and FRMEDIT-02 (hex validation)
- [ ] No jsdom environment configured — UI tests are manual only (acceptable; pure functions are testable without DOM)

---

## Sources

### Primary (HIGH confidence)

- `admin/src/lib/preview/types.ts` — `ThemeConfig`, `CanonicalField`, `StudentFieldName` — canonical types this phase maps against
- `admin/src/routes/_tenant/themes.$themeId.edit.tsx` — existing editor page — confirmed state structure, ref patterns, tab integration point
- `admin/package.json` — confirmed react-hook-form is NOT installed; vitest IS installed
- `admin/vitest.config.ts` — confirmed `environment: 'node'` (no DOM)
- `admin/src/components/ui/badge.tsx` — confirmed `yellow` variant available
- `admin/src/components/ui/tabs.tsx` — confirmed Radix Tabs available
- https://react-hook-form.com/docs/usefieldarray — `useFieldArray` API: fields, append, remove, id key, rules.maxLength

### Secondary (MEDIUM confidence)

- https://blog.logrocket.com/react-hook-form-vs-react-19/ — RHF v7 React 19 compatibility confirmed; useFieldArray recommended for dynamic lists in React 19
- https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/input/color — native color input behavior (always 7-char lowercase hex)

### Tertiary (LOW confidence)

- None

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — react-hook-form v7 verified against official docs and React 19 compatibility article; existing deps confirmed from package.json
- Architecture: HIGH — patterns derived directly from existing codebase (State.md decisions, existing route file) and official RHF docs
- Pitfalls: HIGH — combined-field preservation and isDirty tracking issues derived from codebase analysis; swatch/text sync issue from MDN color input spec

**Research date:** 2026-03-18
**Valid until:** 2026-04-18 (react-hook-form stable; native HTML patterns do not change)
