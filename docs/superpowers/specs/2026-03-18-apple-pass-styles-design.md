# Apple Pass Styles: Generic + Store Card Support

## Context

The system currently hardcodes all Apple passes as `generic` style (`apple.signer.ts:280`). A new use case requires **store card** layout, which has different field limits (up to 3 header fields, 4 secondary, 4 auxiliary) and uses a **strip image** instead of a thumbnail.

This design adds store card support alongside generic, scoped to Apple only — Google Wallet continues to use `GenericObject` regardless of the Apple pass style.

## Decision Summary

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Supported styles | Generic + Store Card only | Covers current use cases; others can be added later |
| Google impact | None — stays GenericObject | Pass style is an Apple-only concept |
| Style scope | Per-theme (not per-pass) | One theme = one Apple pass style. Simpler UI and validation |
| DB migration | None needed | `apple_pass_style` is a new optional key in existing JSONB `config` |
| Editor layout | Sectioned form with style in Apple section | Clean separation of shared vs platform-specific config |

## Data Model

### ThemeConfig Changes

```typescript
type ApplePassStyle = 'generic' | 'storeCard';

interface ThemeConfig {
  apple_pass_style?: ApplePassStyle;  // defaults to 'generic'
  positions: {
    header?:    CanonicalField[];
    primary?:   CanonicalField[];
    secondary?: CanonicalField[];
    auxiliary?: CanonicalField[];
    back?:      CanonicalField[];
  };
  colors: {
    background: string;
    foreground: string;
    label:      string;
  };
  images?: {
    logo?:      string;
    hero?:      string;
    thumbnail?: string;   // generic style
    strip?:     string;   // storeCard style (NEW)
    icon?:      string;
  };
  apple_logo_text?: { field: StudentFieldName; label?: string };
  apple_overrides?:  Record<string, unknown>;
  google_overrides?: Record<string, unknown>;
}
```

### Field Limits by Style

| Position | Generic | Store Card |
|----------|---------|------------|
| header | 1 | 3 |
| primary | 1 | 1 |
| secondary | 2 | 4 |
| auxiliary | 2 | 4 |
| sec + aux combined | 4 | no limit |
| back | unlimited | unlimited |

### Image Mapping by Style

| Style | Images Used |
|-------|------------|
| Generic | logo, icon, thumbnail |
| Store Card | logo, icon, strip |

`hero` is Google-only and unaffected by Apple pass style.

## Backend Changes

### 1. Types (`src/lib/renderers/types.ts`)
- Add `ApplePassStyle` type
- Add `apple_pass_style` optional field to `ThemeConfig`
- Add `strip?: string` to `images`
- Add `APPLE_LIMITS_BY_STYLE` record replacing flat `APPLE_LIMITS`

### 2. Theme Validation (`src/services/theme.service.ts`)
- `validateThemeConstraints()` reads `config.apple_pass_style ?? 'generic'` and selects limits from `APPLE_LIMITS_BY_STYLE`
- Validate strip URL with same pattern as thumbnail
- If both `thumbnail` and `strip` are present: allow (ignored field for inactive style)

### 3. Apple Signer (`src/lib/signers/apple.signer.ts`)
- `pass.type = config.apple_pass_style ?? 'generic'` (was hardcoded `'generic'`)
- Add `strip_url?: string` and `strip_2x_url?: string` to the `AppleSignerInput.images` interface
- Image download: when storeCard, download `strip.png` / `strip@2x.png` from `images.strip_url`; otherwise `thumbnail.png` from `images.thumbnail_url` (existing logic)
- Field mapping: unchanged — both styles use headerFields, primaryFields, secondaryFields, auxiliaryFields, backFields

### 4. Apple Renderer (`src/lib/renderers/apple.renderer.ts`)
- The `ApplePassPreview` interface currently has a hardcoded `generic` property holding all field arrays. Change this to a **style-keyed** property: `generic` when style is generic, `storeCard` when style is storeCard. Both the backend (`types.ts`) and frontend (`admin/src/lib/preview/types.ts`) preview interfaces must be updated to use a union:
  ```typescript
  type ApplePassPreview = ApplePassPreviewBase & (
    | { generic: AppleFieldArrays; storeCard?: never }
    | { storeCard: AppleFieldArrays; generic?: never }
  );
  ```
  This ensures the preview structure mirrors Apple's actual pass.json format.
- Add `passStyle: ApplePassStyle` to preview output so the frontend preview card can branch on style
- Include `stripUrl` in preview output when style is storeCard

### 5. Route Schemas (`src/routes/v1/themes.ts`)
- Add `apple_pass_style` to Ajv JSON schema as optional enum `['generic', 'storeCard']`
- Add `strip` to images schema
- **Relax Ajv `maxItems` to the maximum across all styles** — currently `header: { maxItems: 1 }` which would reject valid store card configs at the HTTP layer before style-aware validation runs. Change to: `header: { maxItems: 3 }` (max of generic=1, storeCard=3). The service-layer `validateThemeConstraints()` enforces the style-specific limits.
- Also add `apple_logo_text` to `configSchema.properties` — currently missing from the Ajv schema (pre-existing bug; configs with `apple_logo_text` are silently stripped by `additionalProperties: false`)

### 6. Pass Service (`src/services/pass.service.ts`)
- Add `strip_url` and `strip_2x_url` to the `resolvedImageUrls` object, resolved from `input.strip_url ?? theme.config.images?.strip`
- Pass these through to `AppleSignerInput.images`
- Also add `strip_url` and `strip_2x_url` to the `CreatePassInput` interface for API callers who want to override the strip image per-pass

### 7. Pass Download Route (`src/routes/v1/passes-download.ts`)
- The `resolveImagesFromSnapshot` helper (line ~52-70) needs to include `strip_url` and `strip_2x_url` when reading from the stored student data snapshot. The snapshot will contain these fields once `pass.service.ts` persists them.

### 8. No Changes Required
- **Google signer** (`src/lib/signers/google.signer.ts`) — unaffected
- **Google renderer** (`src/lib/renderers/google.renderer.ts`) — unaffected

## Frontend Changes

### 1. Types (`admin/src/lib/preview/types.ts`)
- Mirror backend: `ApplePassStyle`, `apple_pass_style`, `strip` in images

### 2. Form Editor (`admin/src/components/theme-editor/ThemeFormEditor.tsx`)
- Reorganize form into sections: **Layout** (shared), **Colors** (shared bg, Apple fg/label), **Apple** (pass style, logo text, thumbnail/strip, icon), **Google** (hero)
- Pass style dropdown inside Apple section, defaults to `'generic'`
- Field limit badges dynamically computed from `LIMITS[style]`
- Image field: Thumbnail (generic) or Strip (storeCard) — swaps on style change

### 3. Form Utils (`admin/src/components/theme-editor/theme-form-utils.ts`)
- `FormValues` gains `applePassStyle: ApplePassStyle` and `stripUrl: string`
- Serialization functions handle the new fields
- Capacity computation becomes style-aware

### 4. Position Section (`admin/src/components/theme-editor/PositionSection.tsx`)
- Already receives `maxCount` from parent — no changes needed beyond parent passing style-aware limits

### 5. Apple Preview Card (`admin/src/components/pass-preview/ApplePassCard.tsx`)
- New prop: `passStyle: ApplePassStyle`
- Store card layout: strip image across full width, up to 3 header fields, adjusted proportions
- Generic: existing behavior

### 6. Apple Renderer (`admin/src/lib/preview/apple.renderer.ts`)
- Read `apple_pass_style` from config, apply style-specific limits, include strip in preview

## Backward Compatibility

- **No database migration** — `apple_pass_style` is optional in JSONB; missing = `'generic'`
- **Existing API consumers** — sending configs without `apple_pass_style` see zero behavior change
- **Existing themes** — load in editor with pass style defaulting to Generic
- **Existing passes** — download endpoint works unchanged (theme.config flows through)

## Style Switch Behavior (UI)

When changing pass style in the editor:
1. Field limits update immediately in the capacity badges
2. If current fields exceed new limits: **warning toast**, save blocked until user removes excess fields
3. Image field swaps (thumbnail ↔ strip); the hidden field's URL is preserved in config (not deleted)
4. Apple preview re-renders with new layout; Google preview unchanged

## Verification

### Automated Tests
- `apple.renderer.test.ts`: add store card config cases (field limits, strip image, preview output)
- `theme.service.ts`: add store card validation test cases (limits, strip URL)
- Apple signer: verify `pass.type` matches `apple_pass_style` for both styles

### Manual / E2E
1. Create a store card theme in admin UI
2. Generate pass via API
3. Verify pkpass structure:
   - `unzip -p file.pkpass pass.json | jq .storeCard` — fields under `storeCard` key
   - Strip image present in archive (`unzip -l file.pkpass | grep strip`)
   - `pass.json` has no `generic` key
4. Open in iOS Simulator or real device — verify store card layout renders correctly
5. Verify existing generic themes still produce valid passes (regression)

## Pre-existing Bug Fix (Bundled)

**Auxiliary field limit discrepancy:** `theme.service.ts` line 26 has `auxiliary: 3`, but `types.ts` comments (line 84) and the frontend both say max 2. The Apple generic pass spec allows 2 auxiliary fields (with square barcode layout). Fix to `auxiliary: 2` for generic as part of this work, since we're already rewriting `APPLE_LIMITS` into `APPLE_LIMITS_BY_STYLE`.

## Files Changed (Summary)

| Layer | File | Change |
|-------|------|--------|
| Backend types | `src/lib/renderers/types.ts` | Add ApplePassStyle, AppleFieldArrays, strip, limits lookup, update ApplePassPreview union |
| Backend validation | `src/services/theme.service.ts` | Style-aware constraint checking, fix auxiliary limit |
| Backend signer | `src/lib/signers/apple.signer.ts` | Dynamic pass type + strip image + strip_url in input interface |
| Backend renderer | `src/lib/renderers/apple.renderer.ts` | Style-keyed preview output + passStyle field |
| Backend service | `src/services/pass.service.ts` | Resolve strip_url/strip_2x_url, add to CreatePassInput |
| Backend routes | `src/routes/v1/themes.ts` | Schema: apple_pass_style + strip + relax maxItems + add apple_logo_text |
| Backend download | `src/routes/v1/passes-download.ts` | resolveImagesFromSnapshot: add strip_url/strip_2x_url |
| Frontend types | `admin/src/lib/preview/types.ts` | Mirror backend types (ApplePassStyle, strip, preview union) |
| Frontend editor | `admin/src/components/theme-editor/ThemeFormEditor.tsx` | Section layout + style dropdown |
| Frontend utils | `admin/src/components/theme-editor/theme-form-utils.ts` | Serialization for new fields |
| Frontend preview | `admin/src/components/pass-preview/ApplePassCard.tsx` | Store card layout rendering |
| Frontend renderer | `admin/src/lib/preview/apple.renderer.ts` | Style-aware preview data |
