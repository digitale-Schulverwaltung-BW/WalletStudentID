---
phase: 02-theme-system
verified: 2026-03-03T16:30:00Z
status: human_needed
score: 8/8 requirements satisfied
re_verification: true
  previous_status: gaps_found
  previous_score: 7/8
  gaps_closed:
    - "THEME-05 image dimension documentation: types.ts lines 73-88 now contain exact per-platform pixel specs (Apple: logo 160x50@1x, icon 58x58@1x, thumbnail 90x90@1x; Google: logo max 660x660, hero 1032x336)"
  gaps_remaining: []
  regressions: []
human_verification:
  - test: "POST /v1/themes with a valid config and tenant API key"
    expected: "Returns 201 with preview.apple.backgroundColor as 'rgb(...)' format and preview.google.hexBackgroundColor as '#...' hex"
    why_human: "Requires a running server with live tenant API key and database to confirm end-to-end behavior"
  - test: "POST /v1/themes with positions.header containing 2 fields"
    expected: "Returns 422 with code APPLE_FIELD_LIMIT_EXCEEDED citing header max 1"
    why_human: "Requires live server to confirm Ajv + service-layer constraint checks fire correctly in combination"
  - test: "POST /v1/themes/validate with secondary:3 and auxiliary:2 (total=5)"
    expected: "Returns 422 with code APPLE_COMBINED_FIELD_LIMIT_EXCEEDED"
    why_human: "Combined constraint path requires live validation to confirm"
  - test: "DELETE /v1/themes/:id on a default theme"
    expected: "Theme archived and isDefault cleared in same operation; subsequent GET returns 404"
    why_human: "Atomicity of archiveTheme isDefault=false requires database confirmation"
---

# Phase 2: Theme System Verification Report

**Phase Goal:** Platform operators can define and validate theme configurations that map student data fields to both Apple and Google pass layouts
**Verified:** 2026-03-03T16:30:00Z
**Status:** human_needed (all automated checks passed; 4 items need live server)
**Re-verification:** Yes — after gap closure (THEME-05 documentation gap closed by plan 02-04)

---

## Re-Verification Summary

The previous verification (2026-03-03T15:00:00Z) found one gap: THEME-05's requirement that "required dimensions are documented per platform" was unsatisfied. The gap closure plan (02-04) added a detailed TSDoc comment to `src/lib/renderers/types.ts` (lines 67-94) specifying exact pixel dimensions for all four image fields on both Apple Wallet and Google Wallet. The fix is confirmed present and correct.

All 18 previously-passing truths were regression-checked and remain passing.

---

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | renderApplePreview(config) returns correctly structured Apple pass.json with rgb() colors and field arrays populated from canonical positions | VERIFIED | apple.renderer.ts:76-78 hexToRgb() applied to all 3 color fields; generic object built from positions.header/primary/secondary/auxiliary/back with conditional assignment |
| 2 | renderGooglePreview(config) returns correctly structured Google GenericObject with hexBackgroundColor and textModulesData in canonical order | VERIFIED | google.renderer.ts:93-107; explicit secondary→auxiliary→back loops; hexBackgroundColor = config.colors.background directly |
| 3 | Both renderers produce output from the same ThemeConfig input without platform bias | VERIFIED | Both import only from ./types.js; no cross-contamination; independent files apple.renderer.ts and google.renderer.ts |
| 4 | Hex colors converted to rgb() for Apple; passed as hex for Google | VERIFIED | hexToRgb() in apple.renderer.ts:8-13 applied to all 3 fields; google.renderer.ts:106 passes config.colors.background directly |
| 5 | apple_overrides and google_overrides are shallow-merged with protected field stripping | VERIFIED | apple.renderer.ts:90-95 strips barcode/passTypeIdentifier/serialNumber before Object.assign onto result.generic; google.renderer.ts:113-115 Object.assign(result, config.google_overrides) |
| 6 | textModulesData entries appear in canonical order: secondary then auxiliary then back | VERIFIED | google.renderer.ts:56-81: three explicit for-of loops in declared order; comment explicitly warns against Object.entries() |
| 7 | Themes table exists with correct columns, RLS, and partial unique index | VERIFIED | schema.ts:115-136 exports themes table; 0001_theme_system.sql has CREATE TABLE, idx_themes_tenant partial, idx_themes_tenant_default partial unique, RLS with NULLIF(current_setting('app.tenant_id', TRUE), '')::uuid, GRANT |
| 8 | Theme config stored as ThemeConfig-typed jsonb | VERIFIED | schema.ts:124: config: jsonb('config').notNull().$type<ThemeConfig>(); ThemeConfig imported from '../lib/renderers/types.js' |
| 9 | POST /v1/themes creates theme scoped to authenticated tenant with RenderingPreview | VERIFIED | themes.ts route calls createTheme(fastify.db, tenantId, body); service uses withTenant() RLS; returns 201 + preview |
| 10 | POST /v1/themes/validate performs dry-run without persisting | VERIFIED | themes.ts:124-157; calls validateThemeConfig(body.config) — pure function with no db argument; returns 200 + preview or 422 |
| 11 | Theme creation fails with APPLE_FIELD_LIMIT_EXCEEDED if canonical position exceeds Apple limits | VERIFIED | theme.service.ts:42-54; APPLE_LIMITS={header:1,primary:1,secondary:2,auxiliary:3,back:Infinity}; throws ValidationError on overflow |
| 12 | Theme creation fails with APPLE_COMBINED_FIELD_LIMIT_EXCEEDED if secondary+auxiliary > 4 | VERIFIED | theme.service.ts:56-67; explicit combined check; error code 'APPLE_COMBINED_FIELD_LIMIT_EXCEEDED' |
| 13 | GET /v1/themes lists only active themes for authenticated tenant | VERIFIED | listThemes uses withTenant() RLS + explicit eq(themes.status,'active') filter at line 170 |
| 14 | PATCH /v1/themes/:themeId updates theme and returns updated record with fresh preview | VERIFIED | updateTheme validates constraints if config provided, updates DB, calls validateThemeConfig on result.config |
| 15 | DELETE /v1/themes/:themeId soft-archives theme; if default, isDefault cleared atomically | VERIFIED | archiveTheme:303-308 sets {status:'archived', isDefault:false, updatedAt:new Date()} in single .update() call |
| 16 | POST /v1/themes/:themeId/default sets tenant default; DB partial unique index prevents double-defaults | VERIFIED | setDefaultTheme clears existing first, then sets; 23505 caught as ConflictError('THEME_DEFAULT_CONFLICT') |
| 17 | Hex color fields validated against ^#[0-9A-Fa-f]{6}$ at route layer (Ajv) | VERIFIED | themes.ts:19 HEX_COLOR_PATTERN; configSchema:63-65 applies pattern to background/foreground/label |
| 18 | Image dimensions documented per platform | VERIFIED (FIXED) | types.ts:73-88 now contains full dimension specs — Apple logo 160x50@1x, icon 58x58@1x, thumbnail 90x90@1x; Google logo max 660x660, hero 1032x336; all five key dimension values confirmed present |

**Score:** 18/18 truths verified

---

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `src/lib/renderers/types.ts` | 7 type exports: StudentFieldName, CanonicalField, ThemeConfig, ApplePassField, ApplePassPreview, GooglePassPreview, RenderingPreview | VERIFIED | All 7 exports confirmed at lines 10, 24, 35, 109, 115, 153, 193; 197 lines with full type definitions; dimension specs added at lines 67-94 |
| `src/lib/renderers/apple.renderer.ts` | renderApplePreview export | VERIFIED | 99 lines; hexToRgb(), humanize(), PLACEHOLDER map, toFields() helper, renderApplePreview() all present and substantive |
| `src/lib/renderers/google.renderer.ts` | renderGooglePreview export | VERIFIED | 119 lines; humanize(), PLACEHOLDER, lv() helper, renderGooglePreview() all present and substantive |
| `src/db/schema.ts` | themes table exported with ThemeConfig-typed config column | VERIFIED | themes table at line 115; imports ThemeConfig at line 12; config column uses .$type<ThemeConfig>(); Theme/NewTheme types exported at lines 144-145 |
| `src/db/migrations/0001_theme_system.sql` | CREATE TABLE, indexes, RLS, GRANT | VERIFIED | All 5 sections present; CREATE TABLE + idx_themes_tenant partial + idx_themes_tenant_default partial unique + RLS NULLIF pattern + GRANT |
| `src/services/theme.service.ts` | 7+ exported functions | VERIFIED | Exports: validateThemeConstraints, validateThemeConfig, createTheme, listThemes, getTheme, updateTheme, archiveTheme, setDefaultTheme (8 functions; validateThemeConstraints is an additional beneficial export) |
| `src/routes/v1/themes.ts` | 7 REST endpoints with tenantAuth | VERIFIED | POST /validate, POST /, GET /, GET /:themeId, PATCH /:themeId, DELETE /:themeId, POST /:themeId/default — all present; tenantAuth registered via await fastify.register(tenantAuth) at line 119 |
| `src/app.ts` | themes routes registered at /v1/themes with tenantAuth | VERIFIED | Line 11 imports themeRoutesPlugin; line 91 registers at prefix '/v1/themes' |

---

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| `apple.renderer.ts` | `types.ts` | imports ThemeConfig, ApplePassPreview, CanonicalField | WIRED | Line 1: import type { ThemeConfig, ApplePassPreview, ApplePassField, CanonicalField, StudentFieldName } from './types.js' |
| `google.renderer.ts` | `types.ts` | imports ThemeConfig, GooglePassPreview, CanonicalField | WIRED | Line 1: import type { ThemeConfig, GooglePassPreview, StudentFieldName } from './types.js' |
| `apple.renderer.ts` | `hexToRgb` | converts colors.background/foreground/label before output | WIRED | Lines 76-78: hexToRgb applied to all 3 color fields |
| `schema.ts` | `types.ts` | imports ThemeConfig for .$type<ThemeConfig>() | WIRED | Line 12: import type { ThemeConfig } from '../lib/renderers/types.js'; line 124: .notNull().$type<ThemeConfig>() |
| `0001_theme_system.sql` | RLS via app.tenant_id | NULLIF(current_setting('app.tenant_id', TRUE), '')::uuid | WIRED | Line 27: exact same pattern as api_keys and tenant_credentials tables |
| `themes.ts` route | `theme.service.ts` | calls service functions after Ajv validation | WIRED | Lines 4-12: imports all 6 service functions used; each route handler calls corresponding service function |
| `themes.ts` route | `tenantAuth` plugin | registered with scoped onRequest hook | WIRED | Line 119: await fastify.register(tenantAuth) inside themeRoutes function scope |
| `theme.service.ts` | `apple.renderer.ts` + `google.renderer.ts` | renderApplePreview + renderGooglePreview in every create/validate/update | WIRED | Lines 6-7 imports; lines 90-91 both called in validateThemeConfig |
| `theme.service.ts` | `schema.ts themes table` | db.insert/select/update via withTenant | WIRED | Lines 2-3: imports themes + withTenant; createTheme, listThemes, getTheme, updateTheme, archiveTheme, setDefaultTheme all use withTenant |
| `app.ts` | `themes.ts` | registers themeRoutesPlugin at /v1/themes prefix | WIRED | Lines 11, 91: import + register confirmed |
| `admin-auth.ts` | `/v1/themes` exclusion | skips admin key check for tenant routes | WIRED | Lines 9, 15: comment + if (request.url.startsWith('/v1/themes')) return; — theme routes bypass admin auth and use tenantAuth only |

---

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|------------|-------------|--------|----------|
| THEME-01 | 02-01, 02-02 | Themes defined as JSON with field-to-position mapping, image placement, fonts, colors | SATISFIED | ThemeConfig interface covers positions (field mapping), images (image placement), colors (styling); stored as jsonb in themes table |
| THEME-02 | 02-02, 02-03 | Each tenant can have multiple themes | SATISFIED | themes table has tenant_id FK; listThemes returns all active themes per tenant; no per-tenant limit enforced |
| THEME-03 | 02-01, 02-03 | Abstract canonical position model (header, primary, secondary, auxiliary, back) translates to both platforms | SATISFIED | ThemeConfig.positions with 5 canonical keys; apple.renderer.ts maps to headerFields/primaryFields/etc.; google.renderer.ts maps to header/subheader/textModulesData |
| THEME-04 | 02-03 | Theme JSON validated on creation/update — catches config errors before runtime | SATISFIED | Two-layer: Ajv JSON Schema at route layer (structural) + validateThemeConstraints() in service (platform constraints); validate endpoint provides dry-run |
| THEME-05 | 02-01, 02-04 | Images provided by caller in correct dimensions; required dimensions documented per platform | SATISFIED | No server-side image processing confirmed (images are URL strings). Dimension documentation: types.ts:67-94 specifies Apple (logo 160x50@1x, icon 58x58@1x, thumbnail 90x90@1x) and Google (logo max 660x660, hero 1032x336). Gap from initial verification is closed. |
| THEME-06 | 02-01 | Theme controls Apple styling: backgroundColor, foregroundColor, labelColor in rgb() format | SATISFIED | hexToRgb() converts all 3 color fields; ApplePassPreview.backgroundColor/foregroundColor/labelColor carry rgb() strings |
| THEME-07 | 02-01 | Theme controls Google styling: hexBackgroundColor, image references | SATISFIED | hexBackgroundColor set directly from config.colors.background (no conversion); logo/heroImage mapped from images.icon/images.hero |
| THEME-08 | 02-01 | Both renderers built in parallel to avoid single-platform bias | SATISFIED | apple.renderer.ts and google.renderer.ts are independent files; both take ThemeConfig; ThemeConfig.positions defined without Apple-biased naming |

---

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| `src/lib/renderers/types.ts` | 99, 115, 142, 143 | "placeholder" in comments | Info | Intentional design comments describing the preview system, not stub code |
| `src/routes/v1/themes.ts` | 288 | Named export themeRoutesPlugin vs plan frontmatter exports: ["default"] | Info | No functional impact — app.ts imports by name; plan's export list was aspirational |

No blocker anti-patterns found.

---

### Human Verification Required

#### 1. End-to-end POST /v1/themes/validate

**Test:** POST to /v1/themes/validate with a valid tenant API key and config body: `{"config":{"positions":{"header":[{"field":"first_name"}],"primary":[{"field":"student_shortcode"}]},"colors":{"background":"#1a237e","foreground":"#ffffff","label":"#e8eaf6"}}}`
**Expected:** 200 with `{ valid: true, preview: { apple: { generic: { headerFields: [{key:"first_name",label:"First Name",value:"Jane"}] }, backgroundColor: "rgb(26, 35, 126)", ... }, google: { hexBackgroundColor: "#1a237e", header: { defaultValue: { language: "en", value: "Jane" } }, ... } } }`
**Why human:** Requires running server with live DB and valid tenant API key

#### 2. Apple field limit constraint enforcement

**Test:** POST to /v1/themes with 2 fields in the header position: `positions.header: [{"field":"first_name"},{"field":"last_name"}]`
**Expected:** 422 with `{ error: { code: "THEME_CONSTRAINT_VIOLATION", details: [{ code: "APPLE_FIELD_LIMIT_EXCEEDED", field: "positions.header.fields" }] } }`
**Why human:** Requires live server to confirm Ajv (maxItems:1 on header) and service-layer validation interact correctly

#### 3. Combined secondary+auxiliary constraint

**Test:** POST to /v1/themes with secondary: 3 fields and auxiliary: 2 fields (total=5)
**Expected:** 422 with APPLE_COMBINED_FIELD_LIMIT_EXCEEDED
**Why human:** Requires live server to confirm combined check fires at service layer after Ajv passes (Ajv allows maxItems:4 per array, so combined check only fires in service)

#### 4. Archive default theme atomicity

**Test:** Create a default theme, then DELETE it via /v1/themes/:id; verify the DB record has both status='archived' AND is_default=false
**Expected:** 204 on DELETE; GET /v1/themes returns empty list; no orphaned default remains
**Why human:** Atomicity of the single .update() setting both fields requires DB inspection

---

### Gaps Summary

No gaps remain. The single gap from the initial verification (THEME-05 image dimension documentation) was closed by plan 02-04. The `src/lib/renderers/types.ts` images property TSDoc comment now specifies exact per-platform pixel dimensions:

- Apple Wallet: logo 160x50@1x, icon 58x58@1x (required), thumbnail 90x90@1x; hero not used on generic passes
- Google Wallet: logo max 660x660, hero 1032x336; thumbnail ignored; icon maps to logo field

All 8 requirements (THEME-01 through THEME-08) are satisfied. The 4 human verification items carry over from the initial verification and require a live server with a real database to confirm end-to-end behavior. All automated checks are passing.

---

_Verified: 2026-03-03T16:30:00Z_
_Verifier: Claude (gsd-verifier)_
_Re-verification: Yes — gap closure check for THEME-05_
