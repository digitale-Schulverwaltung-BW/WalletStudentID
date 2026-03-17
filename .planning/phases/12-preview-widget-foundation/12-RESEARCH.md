# Phase 12: Preview Widget Foundation - Research

**Researched:** 2026-03-17
**Domain:** React component design, Apple Wallet / Google Wallet visual layout, Tailwind CSS, pure client-side rendering
**Confidence:** HIGH

## Summary

Phase 12 builds a purely prop-driven React component that visually mimics an Apple Wallet generic pass and a Google Wallet generic pass. The widget has no API calls — it receives a `ThemeConfig` object, calls the two existing pure-function renderers (ported from `src/lib/renderers/`), and paints the results using Tailwind CSS. A tabbed Apple/Google toggle and an Apple front/back toggle are the only interactive elements.

The full rendering logic already exists in two pure TypeScript files (`apple.renderer.ts`, `google.renderer.ts`) plus a shared `types.ts`. The plan is to copy those three files verbatim into `admin/src/lib/preview/` (with `.js` import extensions dropped), compose `ApplePassCard`, `AppleBackCard`, and `GooglePassCard` child components, and wrap them in a `PassPreviewWidget` parent that owns the toggle state. No additional npm packages are required.

The visual structure follows documented Apple PassKit conventions: header strip at the top, large primary field in the mid-section, two-column secondary/auxiliary row, and QR placeholder at the bottom. Google Wallet follows its GenericObject layout: logo + header strip at top, hero image band below, then stacked text module rows. Both cards are fixed at ~320 px width on a neutral dark surface.

**Primary recommendation:** Port the three renderer files verbatim, build three focused card components with inline Tailwind + `style=` for theme colors, use `useState` for platform and face toggles, and the existing `Tabs` primitive for the platform switcher.

---

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Card visual style**
- Realistic mockups for both Apple and Google — recognizable at a glance as wallet passes
- Apple: rounded corners matching Apple's card radius, subtle shadow, correct field zone proportions (header, primary, secondary, auxiliary, QR area)
- Google: Material Design card shape, header strip band, correct text module row layout
- QR code area: styled placeholder square with QR icon — no generated QR code (no library dependency)
- Apple back face: flipped card with white/light background showing a labeled field list — mimics real Apple back face

**Image handling**
- Show actual images from theme URLs (logo, hero, thumbnail, icon) in the preview
- Broken image URLs (404, CORS block): show a broken-image icon
- Missing/unconfigured images (no URL set): show a dashed empty slot with a label (e.g. "Add Logo", "Hero Image")

**Card sizing & layout**
- Fixed card width ~320px (matches approximate device size)
- Tabs only — one card at a time, switch via Apple/Google tabs (no side-by-side view)
- Card floats on a neutral dark surface background — mimics wallet app, makes the card pop

**Preview data**
- Use built-in placeholder values for theme preview (Jane Smith, JS2024, Example University)
- Widget accepts an optional `studentData` prop from day one — when provided, substitutes real values; when absent, uses placeholders
- Real data toggle UI is deferred to a later milestone; but the prop interface is ready for Phase 14 (pass field editing)

### Claude's Discretion
- Exact CSS for card shadows, border radius values, and spacing
- Apple field zone height proportions
- Google text module row styling details
- Animation approach for Apple front/back toggle (CSS flip, state swap, etc.)
- Empty position handling (positions with no fields configured)

### Deferred Ideas (OUT OF SCOPE)
- Real data toggle UI ("Preview with real student data" picker) — v2.1+ or later milestone
- Side-by-side Apple + Google view — deferred, tabs-only for v2.0
- Generated QR code in preview — deferred, placeholder square sufficient
</user_constraints>

---

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| PREV-01 | Live Apple pass card mockup with correct aspect ratio, header/primary/secondary/auxiliary/back zones, QR placeholder, and colors from ThemeConfig | Apple PassKit layout docs; existing `renderApplePreview()` output maps directly to zones; color props via `style=` |
| PREV-02 | Live Google Wallet card mockup with header strip, hero image band, and textModulesData rows | Google Wallet GenericObject layout; `renderGooglePreview()` output; hero image 1032×336, logo is square circle-masked |
| PREV-03 | Tabbed Apple/Google toggle to switch between platform previews | Existing `Tabs` / `TabsList` / `TabsTrigger` / `TabsContent` from `@radix-ui/react-tabs` already in admin; no new package |
| PREV-04 | Apple front/back toggle to flip between front face and back fields | Simple `useState<'front' | 'back'>` + conditional render or CSS class swap; no animation library needed (deferred to ENHANCE-04) |
</phase_requirements>

---

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| React | 19.0.0 | Component rendering | Already in admin; project baseline |
| Tailwind CSS v4 | 4.2.x | Utility-first styling | Already configured via `@tailwindcss/vite`; all existing components use it |
| `@radix-ui/react-tabs` | 1.1.13 | Platform toggle (Apple/Google tabs) | Already installed; existing `admin/src/components/ui/tabs.tsx` wraps it |
| TypeScript | 5.x | Type safety | Project-wide requirement |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `lucide-react` | 0.577.0 | QR icon, broken-image icon, dashed slot icon | Already installed; use `QrCode`, `ImageOff`, `Image` icons |
| `clsx` + `tailwind-merge` | already installed | Conditional class composition | Use `cn()` from `@/lib/utils` per project convention |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Porting renderer files | Importing from backend via path alias or symlink | Cross-boundary import creates build coupling — porting is the documented architectural decision (STATE.md) |
| `useState` for face toggle | Radix UI Tabs for face toggle too | Unnecessary; front/back is binary state, not a full tab set. `useState` is simpler |
| CSS 3D flip animation | State-swap with no animation | Animation is Claude's discretion (ENHANCE-04 deferred) — simple conditional render is acceptable for v2.0 |

**Installation:** No new packages required. All dependencies are already present in `admin/package.json`.

---

## Architecture Patterns

### Recommended Project Structure

```
admin/src/
├── lib/
│   └── preview/
│       ├── types.ts              # Verbatim copy of src/lib/renderers/types.ts (no .js extensions)
│       ├── apple.renderer.ts     # Verbatim copy of src/lib/renderers/apple.renderer.ts
│       └── google.renderer.ts    # Verbatim copy of src/lib/renderers/google.renderer.ts
└── components/
    └── pass-preview/
        ├── PassPreviewWidget.tsx  # Parent: owns platform/face toggle state, renders Tabs
        ├── ApplePassCard.tsx      # Front face card component
        ├── AppleBackCard.tsx      # Back face card component
        └── GooglePassCard.tsx     # Google Wallet card component
```

The `preview/` lib directory mirrors the backend renderer module. The component directory groups all four card-related components together. Both will be consumed by Phases 13, 14, and 15.

### Pattern 1: Prop Interface

**What:** The widget receives `ThemeConfig` plus an optional `studentData` override map.

**When to use:** Phase 14 (Pass Field Editor) will pass real student data; all other consumers omit it and get placeholders automatically.

```typescript
// admin/src/components/pass-preview/PassPreviewWidget.tsx

import type { ThemeConfig, StudentFieldName } from '@/lib/preview/types';

interface PassPreviewWidgetProps {
  config: ThemeConfig;
  studentData?: Partial<Record<StudentFieldName, string>>;
}
```

The `studentData` prop must be threaded into the renderer calls. Since the existing renderers hard-code `PLACEHOLDER`, the cleanest approach is to extend each renderer to accept an optional `overrides` second argument — or apply the override after the render call by mutating field values. The simplest path: add a second optional parameter `studentData?: Partial<Record<StudentFieldName, string>>` to both renderer functions in the ported copies, and merge it with `PLACEHOLDER` before use.

### Pattern 2: Apple Card Layout Zones

**What:** The Apple generic pass has a documented visual structure (top to bottom):

```
┌─────────────────────────────────┐
│ [logo 160×50]    [header field] │  ← header strip (~48px)
│─────────────────────────────────│
│ [Primary field — large text]    │  ← primary zone (~80px)
│ [thumbnail 90×90] if present    │  (thumbnail floats right)
│─────────────────────────────────│
│ [Sec field 1] [Sec field 2]     │  ← secondary row (~44px)
│─────────────────────────────────│
│ [Aux field 1] [Aux field 2]     │  ← auxiliary row (~44px)
│─────────────────────────────────│
│      [QR placeholder 100×100]   │  ← barcode zone (~120px)
└─────────────────────────────────┘
  Total card ≈ 320×420px (portrait)
```

Card background color comes from `ThemeConfig.colors.background`. Text colors (foreground, label) applied via `style={{ color: ... }}` using the hex values from `ThemeConfig.colors`.

**Note on Apple field limits:** `renderApplePreview()` already enforces position semantics. The card component reads the output arrays and renders only what is present — no need to re-validate counts.

### Pattern 3: Apple Back Card

**What:** The back face is a distinct component — lighter background (white or near-white), showing the `backFields` array as a labeled list. An "i" / flip button triggers the toggle.

```typescript
// AppleBackCard.tsx — simplified structure
function AppleBackCard({ fields, onFlip }: { fields: ApplePassField[]; onFlip: () => void }) {
  return (
    <div className="w-[320px] rounded-[16px] bg-white shadow-xl p-4 overflow-y-auto">
      <button onClick={onFlip} className="...">Show Front</button>
      {fields.map(f => (
        <div key={f.key} className="py-2 border-b last:border-0">
          <p className="text-xs text-gray-500 uppercase">{f.label}</p>
          <p className="text-sm text-gray-900">{f.value}</p>
        </div>
      ))}
    </div>
  );
}
```

### Pattern 4: Google Card Layout Zones

**What:** Google Wallet GenericObject visual structure (top to bottom):

```
┌─────────────────────────────────┐
│ [logo circle 48px] [cardTitle]  │  ← logo + title strip (bg color band) (~56px)
│ [header value]  [subheader val] │  ← header/subheader row (still in colored band)
│─────────────────────────────────│
│ [hero image — full width band]  │  ← hero band (~104px, 3:1 ratio)
│─────────────────────────────────│
│ LABEL          VALUE            │  ← textModulesData rows (each ~40px)
│ LABEL          VALUE            │
│ ...                             │
│─────────────────────────────────│
│ [QR placeholder — bottom area]  │  ← barcode zone (~100px)
└─────────────────────────────────┘
  Total card ≈ 320×variable height
```

### Pattern 5: Image Slot with Error State

**What:** Each image slot uses an `<img>` with an `onError` handler to switch to an error icon, plus a conditional "empty slot" when no URL is provided.

```typescript
// Reusable image slot pattern
function ImageSlot({ url, label, className }: { url?: string; label: string; className?: string }) {
  const [broken, setBroken] = useState(false);

  if (!url) {
    return (
      <div className={cn('border-2 border-dashed border-white/30 flex flex-col items-center justify-center gap-1 text-white/50', className)}>
        <Image className="w-5 h-5" />
        <span className="text-xs">{label}</span>
      </div>
    );
  }

  if (broken) {
    return (
      <div className={cn('flex items-center justify-center bg-white/10', className)}>
        <ImageOff className="w-5 h-5 text-white/40" />
      </div>
    );
  }

  return <img src={url} alt={label} className={className} onError={() => setBroken(true)} />;
}
```

### Pattern 6: Color Application

**What:** Theme colors come as hex strings from `ThemeConfig.colors`. Apply them via inline `style=` attributes — not Tailwind classes — because the values are dynamic at runtime.

```typescript
// Apply background color to the card shell
<div
  className="w-[320px] rounded-[16px] shadow-xl"
  style={{ backgroundColor: config.colors.background }}
>
  {/* Apply foreground color to text */}
  <p style={{ color: config.colors.foreground }}>{field.value}</p>
  {/* Apply label color to labels */}
  <p style={{ color: config.colors.label }}>{field.label}</p>
</div>
```

This is the only legitimate use of inline `style=` in the codebase — Tailwind cannot express runtime hex values.

### Anti-Patterns to Avoid

- **Dynamic Tailwind color classes like `bg-[${hex}]`**: Tailwind v4 parses class names at build time and won't generate classes with arbitrary runtime values injected via template strings. Always use `style={{ backgroundColor: hex }}` for dynamic colors.
- **Importing directly from `src/lib/renderers/`**: The admin frontend is a separate Vite build context. Cross-directory imports break the build boundary and cause path resolution errors. Port the files to `admin/src/lib/preview/`.
- **`.js` import extensions in the ported files**: The backend renderers use `.js` extensions (ESM Node convention). After porting to the Vite frontend (moduleResolution: bundler), drop the `.js` suffixes.
- **Calling `renderApplePreview` / `renderGooglePreview` in a useEffect**: These are pure synchronous functions — call them directly in the render body. No async, no effect needed.
- **Using `Card` from `@/components/ui/card.tsx` as the pass card shell**: The `Card` component applies `bg-card` and theme border. The pass card needs a custom background from `ThemeConfig`. Use a plain `<div>` with inline style for the card shell.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Platform toggle | Custom button group with manual active state | Existing `Tabs` + `TabsList` + `TabsTrigger` | Already wraps `@radix-ui/react-tabs` with correct ARIA, keyboard nav, and active-state styling |
| Field rendering logic | Re-implement canonical field mapping | Port `renderApplePreview()` and `renderGooglePreview()` verbatim | Renderers are tested, handle all edge cases (empty arrays, humanize labels, color conversion) |
| QR code rendering | `qrcode.react` or similar | Styled placeholder `<div>` with `QrCode` lucide icon | Explicitly locked out of scope; no library dependency |
| Class merging | `[...classNames].join(' ')` | `cn()` from `@/lib/utils` | Already used project-wide; handles conditional logic and Tailwind merge conflicts |

**Key insight:** The renderer logic is the hard part — it's already written and tested. The component work is purely about layout and styling.

---

## Common Pitfalls

### Pitfall 1: `.js` extension in ported renderer imports

**What goes wrong:** The backend renderers import with `from './types.js'`. In the Vite bundler context (`moduleResolution: bundler`), `.js` extensions cause "module not found" errors because the file on disk is `.ts`.

**Why it happens:** Node.js ESM requires explicit `.js` extensions; Vite's bundler resolver does not.

**How to avoid:** When copying renderer files to `admin/src/lib/preview/`, change all internal imports from `'./types.js'` to `'./types'`.

**Warning signs:** `Failed to resolve import "./types.js"` in browser console or Vite dev server output.

### Pitfall 2: Dynamic Tailwind classes fail at runtime

**What goes wrong:** Writing `className={`bg-[${config.colors.background}]`}` produces a class Tailwind never generated, so no background appears.

**Why it happens:** Tailwind v4 (used here) still performs static class extraction. It cannot know runtime string interpolations exist at build time.

**How to avoid:** All theme-derived colors must be applied via `style={{ backgroundColor: config.colors.background }}`. Use Tailwind only for static structural classes (spacing, border-radius, flex layout).

**Warning signs:** Card shows white/transparent background instead of the theme color.

### Pitfall 3: Renderer output is the data model, not the display model

**What goes wrong:** Rendering fields from `config.positions` directly instead of from the renderer output, bypassing humanize labels and placeholder substitution.

**Why it happens:** The config positions are closer to the component, so developers sometimes shortcut past the renderer.

**How to avoid:** Always call `renderApplePreview(config)` and `renderGooglePreview(config)` and render the output — never read `config.positions` directly in the card components.

**Warning signs:** Labels showing raw snake_case field names like `first_name` instead of "First Name".

### Pitfall 4: `pass.props` mutation trap (not applicable here but document for awareness)

**What goes wrong:** In the backend signer, `pass.props` returns a clone (documented in MEMORY.md). This trap does not exist in the frontend renderer since we call pure functions directly. No mutation of renderer output is needed.

**How to avoid:** N/A for frontend. Documented here so the planner does not schedule any "apply overrides to pass.props" task.

### Pitfall 5: Apple back card shown when no `backFields` exist

**What goes wrong:** The back face toggle is shown even when `renderApplePreview()` returns no `backFields`. Clicking it shows an empty white card.

**Why it happens:** Toggle button renders unconditionally.

**How to avoid:** Only render the front/back toggle button when `preview.generic.backFields` exists and has at least one entry. When no back fields are configured, the toggle is hidden.

**Warning signs:** Empty white card with no fields after clicking the back toggle.

### Pitfall 6: Broken image `onError` infinite loop

**What goes wrong:** If `onError` sets state that causes a re-render that re-evaluates the `<img>` src, and the broken image fires `onError` again, it can loop.

**Why it happens:** React re-renders when state changes; if `url` is the same broken URL, `onError` fires again.

**How to avoid:** The `ImageSlot` pattern above uses a local `broken` boolean state. Once `true`, the component renders the fallback `<div>` (no `<img>`), so `onError` cannot fire again.

---

## Code Examples

Verified patterns from existing codebase and official sources:

### PassPreviewWidget top-level structure

```typescript
// admin/src/components/pass-preview/PassPreviewWidget.tsx
import { useState } from 'react';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import type { ThemeConfig, StudentFieldName } from '@/lib/preview/types';
import { renderApplePreview } from '@/lib/preview/apple.renderer';
import { renderGooglePreview } from '@/lib/preview/google.renderer';
import { ApplePassCard } from './ApplePassCard';
import { AppleBackCard } from './AppleBackCard';
import { GooglePassCard } from './GooglePassCard';

interface PassPreviewWidgetProps {
  config: ThemeConfig;
  studentData?: Partial<Record<StudentFieldName, string>>;
}

export function PassPreviewWidget({ config, studentData }: PassPreviewWidgetProps) {
  const [face, setFace] = useState<'front' | 'back'>('front');

  const applePreview  = renderApplePreview(config, studentData);
  const googlePreview = renderGooglePreview(config, studentData);

  return (
    <div className="flex flex-col items-center gap-4 p-6 bg-neutral-800 rounded-xl min-h-[500px]">
      <Tabs defaultValue="apple" className="w-full flex flex-col items-center gap-4">
        <TabsList>
          <TabsTrigger value="apple">Apple Wallet</TabsTrigger>
          <TabsTrigger value="google" onClick={() => setFace('front')}>Google Wallet</TabsTrigger>
        </TabsList>
        <TabsContent value="apple">
          {face === 'front' ? (
            <ApplePassCard
              preview={applePreview}
              images={config.images}
              onFlipToBack={() => setFace('back')}
              hasBackFields={(applePreview.generic.backFields?.length ?? 0) > 0}
            />
          ) : (
            <AppleBackCard
              fields={applePreview.generic.backFields ?? []}
              onFlipToFront={() => setFace('front')}
            />
          )}
        </TabsContent>
        <TabsContent value="google">
          <GooglePassCard preview={googlePreview} images={config.images} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
```

### Renderer call with optional studentData override

The ported renderer files need a small extension to accept the override parameter:

```typescript
// In admin/src/lib/preview/apple.renderer.ts — extend PLACEHOLDER usage:
export function renderApplePreview(
  config: ThemeConfig,
  studentData?: Partial<Record<StudentFieldName, string>>,
): ApplePassPreview {
  const data = { ...PLACEHOLDER, ...studentData };  // merge overrides
  // use `data[f.field]` instead of `PLACEHOLDER[f.field]` everywhere
}
```

This satisfies the CONTEXT.md requirement for the `studentData` prop interface being ready for Phase 14 without a UI toggle.

### Apple field zone row (secondary / auxiliary)

```typescript
// Two-column field row — max 2 fields side by side
function FieldRow({ fields }: { fields: ApplePassField[] }) {
  return (
    <div className="flex gap-2 px-3">
      {fields.map(f => (
        <div key={f.key} className="flex-1 min-w-0">
          <p className="text-[10px] uppercase font-medium truncate" style={{ color: labelColor }}>{f.label}</p>
          <p className="text-sm truncate" style={{ color: foregroundColor }}>{f.value}</p>
        </div>
      ))}
    </div>
  );
}
```

### Switching tabs without page navigation (existing Tabs pattern)

```typescript
// Source: admin/src/components/ui/tabs.tsx — already wraps @radix-ui/react-tabs
// Radix Tabs are client-side only; switching TabsContent does NOT navigate the router.
// The existing TabsList / TabsTrigger / TabsContent components are ready to use as-is.
<Tabs defaultValue="apple">
  <TabsList>
    <TabsTrigger value="apple">Apple Wallet</TabsTrigger>
    <TabsTrigger value="google">Google Wallet</TabsTrigger>
  </TabsList>
  <TabsContent value="apple">...</TabsContent>
  <TabsContent value="google">...</TabsContent>
</Tabs>
```

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Tailwind v3 `tailwind.config.js` | Tailwind v4 `@theme {}` in CSS, no config file | v4 (in use) | No `tailwind.config.js` in admin — CSS-first config only |
| `@tanstack/react-router` `createBrowserRouter` | File-based routing with `TanStackRouterVite` plugin | v1.x+ | Routes auto-generated into `routeTree.gen.ts`; new route files require `vite build` before `tsc -b` |

**Deprecated/outdated:**
- `tailwind.config.js`: Not present in this project. All Tailwind theme tokens live in `admin/src/index.css` under `@theme {}`.
- `React.forwardRef` (React 18 pattern): React 19 can forward refs without it, but existing shadcn components still use it. New components in this phase do not need `forwardRef` — they are leaf components.

---

## Open Questions

1. **studentData prop threading through renderer**
   - What we know: Both renderers use a local `PLACEHOLDER` constant. The `studentData` prop must override individual field values.
   - What's unclear: Whether to extend the renderer function signatures or apply overrides as a post-processing step on the rendered output.
   - Recommendation: Extend the renderer signatures with an optional second parameter (see Code Examples above). This is the cleanest approach and keeps the renderers as the single source of truth for field mapping. The planner should schedule this as part of the renderer porting task.

2. **Whether to create a `themes` route for Phase 12's demo**
   - What we know: Phase 12 creates a shared widget component only — no new route is required. Phase 13 will create the JSON theme editor route.
   - What's unclear: Whether a standalone demo/test route is useful during development.
   - Recommendation: No new route. The widget is prop-driven; hardcoded test data can be passed from wherever the planner places the integration test. A standalone route would require `routeTree.gen.ts` regeneration (CI build order concern documented in STATE.md).

---

## Validation Architecture

### Test Framework

| Property | Value |
|----------|-------|
| Framework | Vitest (used in `src/lib/renderers/*.test.ts`) |
| Config file | No `vitest.config.*` found in `admin/` — Wave 0 gap |
| Quick run command | `cd /path/to/admin && npx vitest run --reporter=verbose` |
| Full suite command | `cd /path/to/admin && npx vitest run` |

**Note:** The backend (`src/`) has Vitest configured and working. The admin frontend (`admin/`) has no test infrastructure yet. There are no existing `.test.ts` files in `admin/src/`. All Phase 12 unit tests are Wave 0 gaps.

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| PREV-01 | `renderApplePreview()` (ported) produces correct field arrays and hex colors when given a ThemeConfig | unit | `npx vitest run admin/src/lib/preview/apple.renderer.test.ts` | Wave 0 |
| PREV-02 | `renderGooglePreview()` (ported) produces correct textModulesData order and hex background | unit | `npx vitest run admin/src/lib/preview/google.renderer.test.ts` | Wave 0 |
| PREV-03 | Tab switching between Apple and Google renders correct card content | manual-only | n/a — requires DOM + visual verification | n/a |
| PREV-04 | Front/back toggle shows front fields vs back fields list | manual-only | n/a — requires DOM + visual verification | n/a |

**Justification for manual-only (PREV-03, PREV-04):** These requirements are purely visual and interactive. The correctness of the toggle state itself is a trivial `useState` assignment — the meaningful requirement is that the correct card renders. Automating this would require `@testing-library/react` plus JSDOM setup in the admin frontend, which is not present. The renderer unit tests (PREV-01, PREV-02) provide the logic coverage; the UI is verified by loading the widget in the browser with hardcoded test data.

### Sampling Rate

- **Per task commit:** `npx vitest run admin/src/lib/preview/`
- **Per wave merge:** Full renderer test suite
- **Phase gate:** Renderer tests green + visual browser verification before `/gsd:verify-work`

### Wave 0 Gaps

- [ ] `admin/src/lib/preview/apple.renderer.test.ts` — covers PREV-01 (port/adapt existing `src/lib/renderers/apple.renderer.test.ts`)
- [ ] `admin/src/lib/preview/google.renderer.test.ts` — covers PREV-02 (port/adapt existing `src/lib/renderers/google.renderer.test.ts`)
- [ ] `admin/vitest.config.ts` — Vitest configuration for admin frontend
- [ ] Framework install (if needed): `cd admin && npm install -D vitest @vitejs/plugin-react` — check if already present; `vitest` is not in `admin/package.json` devDependencies currently

---

## Sources

### Primary (HIGH confidence)

- Existing codebase — `src/lib/renderers/types.ts`, `apple.renderer.ts`, `google.renderer.ts`, all three read directly
- Existing codebase — `admin/package.json`, `admin/vite.config.ts`, `admin/tsconfig.json`, `admin/src/index.css` read directly
- Existing codebase — `admin/src/components/ui/tabs.tsx`, `card.tsx` read directly
- `.planning/phases/12-preview-widget-foundation/12-CONTEXT.md` — locked decisions and deferred items
- `.planning/STATE.md` — architectural decision: renderer files duplicated into `admin/src/lib/preview/`
- Apple PassKit documentation (official archive) — https://developer.apple.com/library/archive/documentation/UserExperience/Conceptual/PassKit_PG/Creating.html — field zone structure

### Secondary (MEDIUM confidence)

- Google Wallet brand guidelines (official) — https://developers.google.com/wallet/generic/resources/brand-guidelines — logo 660×660 circle-masked, hero 1032×336, wide logo 1280×400

### Tertiary (LOW confidence)

- None

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — all packages verified from `admin/package.json`; no new dependencies needed
- Architecture: HIGH — renderer files exist and are read; component structure is straightforward; integration points documented in CONTEXT.md
- Pitfalls: HIGH — `.js` extension trap verified from tsconfig + vite config; dynamic Tailwind color trap verified from Tailwind v4 behavior; others derived from codebase knowledge

**Research date:** 2026-03-17
**Valid until:** 2026-04-17 (stable stack — Tailwind v4 and React 19 APIs are settled)
