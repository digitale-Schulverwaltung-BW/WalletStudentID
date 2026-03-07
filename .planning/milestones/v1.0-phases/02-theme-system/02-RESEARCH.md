# Phase 2: Theme System - Research

**Researched:** 2026-03-03
**Domain:** Dual-platform pass theme abstraction (Apple Wallet pass.json / Google Wallet GenericObject)
**Confidence:** HIGH

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Theme schema structure:**
- Colors stored as hex in the theme definition; renderers auto-convert (Apple receives `rgb()` format, Google receives hex)
- Images referenced as stored URL or asset key — image upload is a separate operation; themes stay lightweight
- Typography: full text styling exposed — foreground color, label color, and per-field label text overrides
- Theme controls BOTH which student fields appear AND how they appear; omitting a canonical position hides that field entirely
- QR code is a fixed system field — always present, always the barcode slot; renderers handle it automatically, not part of theme field mapping
- Optional `apple_overrides` and `google_overrides` blocks allowed for edge cases; abstract layer covers standard cases
- Apple pass type is always "generic" — a system-level constant, not a theme option
- Theme has a human-readable `name` field and optional `description`; these are stored alongside the config for management UI use

**Canonical position abstraction:**
- Five fixed canonical positions: `header`, `primary`, `secondary`, `auxiliary`, `back`
- Overflow is rejected at theme creation time — if a position has more fields than the platform allows (e.g., Apple generic: 1 header, 1 primary, 2 secondary, 3 auxiliary), validation fails with a clear error citing the platform constraint
- Google mapping is best-effort and documented per position (e.g., header → title, primary → hero text area, secondary/auxiliary → text modules); structural mismatches are handled by the renderer with documented behavior
- Available student data fields are the fixed set defined by Phase 3: `first_name`, `last_name`, `student_shortcode`, `birthdate`, `valid_from`, `valid_until`, `school_name`, `school_url`; theme mappings reference these field names

**Validation behavior:**
- Validation errors are field-level with platform context — error identifies the specific field, the constraint violated, and which platform (e.g., `primary.fields: Apple generic allows max 1 field, got 2`)
- Separate `POST /themes/validate` endpoint for dry-run validation — runs all checks and returns result without persisting anything
- Both the validate endpoint and the creation endpoint return a rendering preview in the response: the resulting Apple pass.json structure and Google PassObject structure with placeholder values substituted for student fields
- Validation is binary — valid or rejected; no warnings or partial-success states

**Theme mutability:**
- Themes are mutable; updates apply to future passes only — existing passes keep the field values from when they were generated
- Each tenant can mark one theme as the default; pass generation without an explicit `theme_id` uses the tenant default
- Theme deletion is soft — archived themes are not removed from the database; existing pass records retain valid theme references; archived themes cannot be used for new passes
- No draft/active states — themes are active immediately on creation; the validate endpoint serves the pre-creation testing need

### Claude's Discretion
- Exact database schema for theme storage and the archived status flag
- How the optional override blocks are structured and merged with abstract output in renderers
- Exact documented mapping table for canonical positions → Google Wallet slots

### Deferred Ideas (OUT OF SCOPE)
None — discussion stayed within phase scope.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| THEME-01 | Themes are defined as JSON files specifying field-to-pass-position mapping, image placement, fonts, and colors | Theme config schema design with jsonb storage in PostgreSQL |
| THEME-02 | Each tenant can have multiple themes (e.g., student passes, teacher passes, different school branches) | themes table with tenant_id FK, RLS policy, CRUD endpoints |
| THEME-03 | Theme field mapping uses an abstract canonical position model (header, primary, secondary, auxiliary, back) that translates to both Apple and Google formats | Canonical position constraints documented; Apple field limits verified, Google textModulesData mapping documented |
| THEME-04 | Theme JSON is validated against a schema on creation/update — catches configuration errors before runtime | Ajv (project-standard) validates structural shape; service-layer validates platform constraints with field-level errors |
| THEME-05 | Images are provided by the caller in correct per-platform dimensions (no server-side image processing) — required dimensions are documented per platform | Image fields are URLs/asset keys only; dimension docs included in schema comments |
| THEME-06 | Theme controls Apple-specific styling: backgroundColor, foregroundColor, labelColor in rgb() format | Hex → rgb() conversion in Apple renderer; pattern verified from Apple docs |
| THEME-07 | Theme controls Google-specific styling: hexBackgroundColor, image references | Hex stored in theme, passed directly to Google GenericObject |
| THEME-08 | Both Apple and Google renderers are built in parallel to avoid single-platform bias in the abstraction | Renderer interface pattern with AppleRenderer + GoogleRenderer implementing same interface |
</phase_requirements>

---

## Summary

Phase 2 builds the theme abstraction layer that sits between raw student data and platform-specific pass structures. The core challenge is designing a canonical position model that maps cleanly to Apple's fixed positional fields (`headerFields`, `primaryFields`, `secondaryFields`, `auxiliaryFields`, `backFields`) while also mapping to Google Wallet's module-based layout (`cardTitle`, `header`, `subheader`, `textModulesData`). The two platforms have fundamentally different structural models — Apple uses named field arrays with strict positional semantics, while Google uses named display properties plus an unlimited text module array.

The phase produces four deliverables: a theme database table (jsonb storage for the config, with standard Drizzle schema following existing patterns), a theme validation service (Ajv structural checks + service-layer platform constraint checks), CRUD endpoints scoped via tenant auth hook (following existing route patterns), and two renderer functions that each take a validated theme + placeholder student data and produce the platform-specific JSON structure. The validate endpoint and create endpoint both return rendering previews, making the preview output part of the core design.

No new major libraries are needed. The project already has Fastify 5, Drizzle ORM, Ajv (Fastify built-in), postgres.js, and TypeScript. Zod is explicitly absent from the project — the codebase uses Fastify's built-in Ajv for route validation and TypeScript interfaces for service-layer types. All new code must follow these existing patterns exactly.

**Primary recommendation:** Store theme config as jsonb with a TypeScript-typed interface; validate structure via Fastify/Ajv JSON Schema at the route layer and platform constraints in the service layer; implement AppleRenderer and GoogleRenderer as pure functions sharing a common ThemeRenderer interface.

---

## Standard Stack

### Core (already in project — no new installs)

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| fastify | ^5.7.4 | HTTP framework, route-level JSON Schema validation via Ajv | Already in use; Fastify 5 built-in Ajv handles theme request body validation |
| drizzle-orm | ^0.45.1 | Type-safe ORM for theme table CRUD | Already in use; jsonb column with `.$type<ThemeConfig>()` provides compile-time safety |
| postgres | ^3.4.8 | PostgreSQL driver | Already in use |
| typescript | ^5.9.3 | Type inference for theme config shape | Already in use |

### No New Dependencies Required

The theme system requires zero new npm packages. Specifically:
- **No Zod** — project uses Fastify's built-in Ajv for validation; Zod is not in the project
- **No additional validation library** — Ajv handles JSON Schema; service layer handles platform-constraint logic
- **No image processing** — THEME-05 explicitly out-of-scope; images are URLs only

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Ajv (built-in) | Zod | Zod not in project; adding it would create two validation paradigms |
| jsonb with typed interface | Separate relational columns per field | jsonb is correct for a flexible schema that evolves; relational columns would require schema migrations per theme field change |
| Pure renderer functions | Class-based renderers | Functions are simpler, easier to test, no instance state needed for stateless rendering |

**Installation:**
```bash
# No new packages needed
```

---

## Architecture Patterns

### Recommended Project Structure

```
src/
├── db/
│   └── schema.ts          # Add themes table (existing file)
├── services/
│   └── theme.service.ts   # Theme CRUD + validation logic (new)
├── lib/
│   └── renderers/
│       ├── types.ts        # ThemeConfig, CanonicalField, RenderedPreview interfaces (new)
│       ├── apple.renderer.ts   # Apple pass.json structure producer (new)
│       └── google.renderer.ts  # Google GenericObject structure producer (new)
└── routes/
    └── v1/
        └── themes.ts       # CRUD + validate endpoints (new)
```

### Pattern 1: Drizzle Schema with Typed jsonb

The existing `tenantCredentials` table uses `jsonb('metadata').notNull().default({})` as a pattern. Themes follow the same approach but add `.$type<ThemeConfig>()` for the config column, which provides compile-time type checking on insert/select.

```typescript
// src/db/schema.ts — add alongside existing tables

import {
  pgTable, uuid, text, timestamp, jsonb, boolean, index, uniqueIndex
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import type { ThemeConfig } from '../lib/renderers/types.js';

export const themes = pgTable(
  'themes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description'),
    config: jsonb('config').notNull().$type<ThemeConfig>(),
    isDefault: boolean('is_default').notNull().default(false),
    status: text('status')
      .notNull()
      .default('active')
      .$type<'active' | 'archived'>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_themes_tenant').on(table.tenantId).where(sql`status = 'active'`),
    // Enforce one default per tenant at the DB level (partial unique index)
    uniqueIndex('idx_themes_tenant_default')
      .on(table.tenantId)
      .where(sql`is_default = true AND status = 'active'`),
  ],
);
```

**RLS note:** The themes table must have RLS enabled with the same `tenant_id = NULLIF(current_setting('app.tenant_id', TRUE), '')::uuid` policy as `api_keys` and `tenant_credentials`. This is added in the migration SQL, not in Drizzle schema.

### Pattern 2: ThemeConfig Interface (Canonical Model)

The theme config is the central type. Both renderers accept it as input and produce platform output.

```typescript
// src/lib/renderers/types.ts

export type StudentFieldName =
  | 'first_name'
  | 'last_name'
  | 'student_shortcode'
  | 'birthdate'
  | 'valid_from'
  | 'valid_until'
  | 'school_name'
  | 'school_url';

export interface CanonicalField {
  field: StudentFieldName;   // which student data field
  label?: string;            // optional label override (default: field name humanized)
}

export interface ThemeConfig {
  // Identity (management use)
  // name and description stored as top-level DB columns, not in config

  // Canonical positions — omitting a position hides it entirely
  positions: {
    header?:    CanonicalField[];  // Apple: max 1; Google: maps to header property
    primary?:   CanonicalField[];  // Apple: max 1; Google: maps to subheader property
    secondary?: CanonicalField[];  // Apple: max 2 (combined sec+aux <= 4); Google: textModulesData[0..1]
    auxiliary?: CanonicalField[];  // Apple: max 2 (combined sec+aux <= 4); Google: textModulesData[2..3]
    back?:      CanonicalField[];  // Apple: unlimited; Google: additional textModulesData
  };

  // Styling
  colors: {
    background: string;   // hex e.g. "#1a237e" — renderers convert for platform
    foreground: string;   // hex — text/foreground color
    label: string;        // hex — label text color (Apple: labelColor; Google: N/A, ignored)
  };

  // Images — URLs or asset keys; no server-side processing
  images: {
    logo?: string;        // URL/key for logo image
    hero?: string;        // URL/key for hero/banner image (Google: heroImage; Apple: strip)
    thumbnail?: string;   // URL/key for thumbnail (Apple: thumbnail; Google: logo fallback)
    icon?: string;        // URL/key for icon (Apple required; Google: logo)
  };

  // Platform-specific escape hatches (merged over abstract output)
  apple_overrides?: Record<string, unknown>;
  google_overrides?: Record<string, unknown>;
}

// What renderers produce
export interface ApplePassPreview {
  generic: {
    headerFields?:    ApplePassField[];
    primaryFields?:   ApplePassField[];
    secondaryFields?: ApplePassField[];
    auxiliaryFields?: ApplePassField[];
    backFields?:      ApplePassField[];
  };
  backgroundColor: string;   // "rgb(r, g, b)"
  foregroundColor: string;   // "rgb(r, g, b)"
  labelColor: string;        // "rgb(r, g, b)"
  passTypeIdentifier: string; // system constant from tenant credentials
  serialNumber: string;       // placeholder
  barcode: { format: 'PKBarcodeFormatQR'; message: string; messageEncoding: string };
}

export interface ApplePassField {
  key: string;
  label: string;
  value: string;   // placeholder in preview; real value at pass generation time
}

export interface GooglePassPreview {
  id: string;              // placeholder
  classId: string;         // placeholder
  state: 'ACTIVE';
  cardTitle: { defaultValue: { language: string; value: string } };
  header?: { defaultValue: { language: string; value: string } };
  subheader?: { defaultValue: { language: string; value: string } };
  textModulesData?: Array<{ id: string; header: string; body: string }>;
  barcode: { type: 'QR_CODE'; value: string };
  hexBackgroundColor: string;  // "#rrggbb"
  logo?: { sourceUri: { uri: string }; contentDescription: { defaultValue: { language: string; value: string } } };
  heroImage?: { sourceUri: { uri: string }; contentDescription: { defaultValue: { language: string; value: string } } };
}

export interface RenderingPreview {
  apple: ApplePassPreview;
  google: GooglePassPreview;
}
```

### Pattern 3: Renderer Interface (Pure Functions)

Renderers are pure functions — no class state, no side effects. They take a validated config + placeholder student data and return the platform structure.

```typescript
// src/lib/renderers/apple.renderer.ts

import type { ThemeConfig, ApplePassPreview } from './types.js';

/** Convert hex "#rrggbb" to Apple rgb() format */
function hexToRgb(hex: string): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgb(${r}, ${g}, ${b})`;
}

const PLACEHOLDER: Record<string, string> = {
  first_name: 'Jane',
  last_name: 'Smith',
  student_shortcode: 'JS2024',
  birthdate: '2000-01-15',
  valid_from: '2024-09-01',
  valid_until: '2025-08-31',
  school_name: 'Example University',
  school_url: 'https://example.edu',
};

export function renderApplePreview(config: ThemeConfig): ApplePassPreview {
  const toFields = (fields?: CanonicalField[]) =>
    fields?.map((f) => ({
      key: f.field,
      label: f.label ?? humanize(f.field),
      value: PLACEHOLDER[f.field],
    }));

  const result: ApplePassPreview = {
    generic: {
      headerFields:    toFields(config.positions.header),
      primaryFields:   toFields(config.positions.primary),
      secondaryFields: toFields(config.positions.secondary),
      auxiliaryFields: toFields(config.positions.auxiliary),
      backFields:      toFields(config.positions.back),
    },
    backgroundColor: hexToRgb(config.colors.background),
    foregroundColor: hexToRgb(config.colors.foreground),
    labelColor:      hexToRgb(config.colors.label),
    passTypeIdentifier: '{{TENANT_PASS_TYPE_IDENTIFIER}}',
    serialNumber: '00000000-0000-0000-0000-000000000000',
    barcode: {
      format: 'PKBarcodeFormatQR',
      message: 'https://example.edu/verify/{{SERIAL}}',
      messageEncoding: 'iso-8859-1',
    },
  };

  // Merge apple_overrides last (shallow merge at top level of generic)
  if (config.apple_overrides) {
    Object.assign(result.generic, config.apple_overrides);
  }

  return result;
}
```

```typescript
// src/lib/renderers/google.renderer.ts

import type { ThemeConfig, GooglePassPreview } from './types.js';

export function renderGooglePreview(config: ThemeConfig): GooglePassPreview {
  const lang = 'en';
  const lv = (value: string) => ({ defaultValue: { language: lang, value } });

  const textModules: GooglePassPreview['textModulesData'] = [];

  // secondary → textModulesData[0], textModulesData[1]
  for (const f of config.positions.secondary ?? []) {
    textModules.push({ id: f.field, header: f.label ?? humanize(f.field), body: PLACEHOLDER[f.field] });
  }
  // auxiliary → textModulesData[next slots]
  for (const f of config.positions.auxiliary ?? []) {
    textModules.push({ id: f.field, header: f.label ?? humanize(f.field), body: PLACEHOLDER[f.field] });
  }
  // back → additional textModulesData
  for (const f of config.positions.back ?? []) {
    textModules.push({ id: `back_${f.field}`, header: f.label ?? humanize(f.field), body: PLACEHOLDER[f.field] });
  }

  const result: GooglePassPreview = {
    id: '{{ISSUER_ID}}.{{TENANT_ID}}_00000000',
    classId: '{{ISSUER_ID}}.{{TENANT_ID}}.{{THEME_ID}}',
    state: 'ACTIVE',
    cardTitle: lv('Student ID'),  // system constant; school name added at pass gen time
    header: config.positions.header?.[0]
      ? lv(PLACEHOLDER[config.positions.header[0].field])
      : undefined,
    subheader: config.positions.primary?.[0]
      ? lv(PLACEHOLDER[config.positions.primary[0].field])
      : undefined,
    textModulesData: textModules.length > 0 ? textModules : undefined,
    barcode: { type: 'QR_CODE', value: 'https://example.edu/verify/{{SERIAL}}' },
    hexBackgroundColor: config.colors.background,
    logo: config.images.icon
      ? { sourceUri: { uri: config.images.icon }, contentDescription: lv('Logo') }
      : undefined,
    heroImage: config.images.hero
      ? { sourceUri: { uri: config.images.hero }, contentDescription: lv('Card Image') }
      : undefined,
  };

  // Merge google_overrides last
  if (config.google_overrides) {
    Object.assign(result, config.google_overrides);
  }

  return result;
}
```

### Pattern 4: Theme Validation Service

Validation has two layers:
1. **Fastify/Ajv** — structural validation (required fields, types, enum values) at route layer
2. **Service layer** — platform constraint validation (field count per position) with field-level errors

```typescript
// src/services/theme.service.ts (validation portion)

import { ValidationError } from '../lib/errors.js';
import type { ThemeConfig } from '../lib/renderers/types.js';

// Apple generic pass constraints (verified from Apple docs)
const APPLE_LIMITS = {
  header:    1,
  primary:   1,
  secondary: 2,   // secondary + auxiliary combined <= 4; cap each at 2 to be conservative
  auxiliary: 2,   // (actual Apple rule: secondary + auxiliary combined max 4 for square barcode)
  back:      Infinity,
} as const;

const GOOGLE_LIMITS = {
  header:    1,   // maps to .header property (single string)
  primary:   1,   // maps to .subheader property (single string)
  secondary: 10,  // textModulesData slots (up to 10 from object)
  auxiliary: 10,
  back:      10,
} as const;

export function validateThemeConstraints(config: ThemeConfig): void {
  const errors: Array<{ field: string; code: string; message: string }> = [];

  for (const [position, fields] of Object.entries(config.positions)) {
    const pos = position as keyof typeof APPLE_LIMITS;
    if (!fields) continue;

    // Check Apple limits
    if (fields.length > APPLE_LIMITS[pos]) {
      errors.push({
        field: `positions.${position}.fields`,
        code: 'APPLE_FIELD_LIMIT_EXCEEDED',
        message: `Apple generic pass allows max ${APPLE_LIMITS[pos]} field(s) in ${position}, got ${fields.length}`,
      });
    }

    // Check Google limits (informational; Google is less strict but document it)
    if (fields.length > GOOGLE_LIMITS[pos]) {
      errors.push({
        field: `positions.${position}.fields`,
        code: 'GOOGLE_FIELD_LIMIT_EXCEEDED',
        message: `Google Generic Pass supports max ${GOOGLE_LIMITS[pos]} field(s) in ${position}, got ${fields.length}`,
      });
    }
  }

  // Combined secondary + auxiliary constraint for Apple (max 4 combined for square barcode)
  const secCount = config.positions.secondary?.length ?? 0;
  const auxCount = config.positions.auxiliary?.length ?? 0;
  if (secCount + auxCount > 4) {
    errors.push({
      field: 'positions.secondary+auxiliary',
      code: 'APPLE_COMBINED_FIELD_LIMIT_EXCEEDED',
      message: `Apple generic pass with square barcode: secondary + auxiliary fields combined max 4, got ${secCount + auxCount}`,
    });
  }

  if (errors.length > 0) {
    throw new ValidationError('THEME_CONSTRAINT_VIOLATION', 'Theme configuration violates platform constraints', errors);
  }
}
```

### Pattern 5: Route Structure

Theme routes follow the existing pattern (Fastify JSON Schema on body, service layer for logic). Two endpoint groups:
- Platform admin routes: full CRUD (same auth as tenant admin routes)
- Tenant-scoped routes: accessed by SIS via tenant API key (uses `tenantAuth` hook)

**Decision needed during planning:** Who manages themes — the platform admin or the tenant SIS? Given that themes are per-tenant and multi-tenant SIS access is the use case, theme CRUD likely lives under tenant-scoped endpoints (behind `tenantAuth` hook), not platform admin.

```typescript
// Theme route skeleton (tenant-scoped)
// POST   /v1/themes          — create theme (tenantAuth)
// POST   /v1/themes/validate — dry-run validate (tenantAuth)
// GET    /v1/themes          — list themes for tenant (tenantAuth)
// GET    /v1/themes/:themeId — get single theme (tenantAuth)
// PATCH  /v1/themes/:themeId — update theme (tenantAuth)
// DELETE /v1/themes/:themeId — soft delete / archive (tenantAuth)
// POST   /v1/themes/:themeId/default — set as tenant default (tenantAuth)
```

### Anti-Patterns to Avoid

- **Biasing the abstraction toward Apple:** Apple's 5-position model maps more naturally to a named-position API. Resist the temptation to model the internal structure as 5 Apple field arrays — the canonical model must remain position-agnostic.
- **Doing color conversion in the theme service:** Color conversion (hex → rgb) belongs in the renderer, not in the theme service or storage layer. Store hex; convert at render time.
- **Allowing null vs. missing positions to mean different things:** Use undefined/missing to mean "position not used." Do not use null or empty array — both create ambiguity.
- **Returning renderer output in different shapes for validate vs. create:** Both endpoints must return identical `RenderingPreview` structure. Inconsistency breaks caller expectations.
- **Deep merging platform overrides:** Use `Object.assign` (shallow merge) for override blocks, not deep merge. Deep merge of unknown override structures creates unpredictable behavior.

---

## Platform Field Mapping Reference

### Apple Wallet Generic Pass

**Source:** Apple Developer Documentation (archive), verified 2026-03-03

| Position Key | Apple Field Array | Max Fields | Notes |
|--------------|-------------------|------------|-------|
| `header` | `headerFields` | 1 | Shown top of pass under logo |
| `primary` | `primaryFields` | 1 | Shown prominently in center |
| `secondary` | `secondaryFields` | 2* | Below primary |
| `auxiliary` | `auxiliaryFields` | 2* | Below secondary |
| `back` | `backFields` | Unlimited | Back of pass only |

*Apple rule: for a generic pass with square barcode, `secondaryFields + auxiliaryFields` combined max = 4. Use 2+2 as the per-position cap.

**Apple color format:** `rgb(r, g, b)` — e.g., `rgb(26, 35, 126)`. Must use `rgb()` function, not hex.

**Hex → rgb conversion:**
```typescript
function hexToRgb(hex: string): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgb(${r}, ${g}, ${b})`;
}
```

### Google Wallet Generic Pass

**Source:** Google Wallet developers.google.com, GenericObject REST reference, verified 2026-03-03

| Canonical Position | Google Field | Notes |
|-------------------|--------------|-------|
| `header` | `header` (LocalizedString) | Single value, shown as title row |
| `primary` | `subheader` (LocalizedString) | Shown above header in visual hierarchy |
| `secondary` | `textModulesData[0..1]` | Each entry has `header` (label) + `body` (value) |
| `auxiliary` | `textModulesData[2..3]` | Continuation of text modules |
| `back` | `textModulesData[4+]` | Additional text modules |

**Important Google structure notes:**
- `cardTitle` — the pass type name ("Student ID"), set as system constant, NOT from theme canonical positions
- `header` — maps to `positions.header[0].field` value (single string)
- `subheader` — maps to `positions.primary[0].field` value (single string)
- `textModulesData` entries: `{ id: string, header: string, body: string }` — `header` = label, `body` = value
- `hexBackgroundColor` — use hex directly from theme `colors.background`
- `logo` — maps to `images.icon`; Google shows this in upper left
- `heroImage` — maps to `images.hero`; shown as banner across top

**Google LocalizedString pattern:**
```typescript
{ defaultValue: { language: 'en', value: 'Field Value' } }
```

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| JSON Schema validation for theme body | Custom validation function | Fastify built-in Ajv (already configured) | Fastify handles format, type, required, additionalProperties automatically; error messages are already normalized |
| Color format detection | Regex parser for hex/rgb/hsl | Store hex only; convert in renderer | Platform contract is clear; conversion is 3 lines, not a library; format detection adds complexity for no benefit |
| Database-level theme config validation | PostgreSQL check constraints on jsonb | Service-layer validation | PG check constraints on jsonb are verbose and not human-readable; service layer produces better error messages with field context |
| Unique default theme constraint | Application-level check | PostgreSQL partial unique index on `(tenant_id) WHERE is_default = true AND status = 'active'` | DB enforces atomicity; concurrent requests cannot create two defaults; mimics the existing `idx_active_credential` pattern |
| Template rendering engine | Mustache/Handlebars for previews | Plain TypeScript object construction | The "template" is just substituting placeholders into typed objects — no text templating engine needed |

**Key insight:** This phase is fundamentally a data transformation problem (theme config → platform-specific JSON structures), not a UI or template rendering problem. Custom logic in TypeScript is the correct tool.

---

## Common Pitfalls

### Pitfall 1: Apple Secondary + Auxiliary Combined Limit

**What goes wrong:** Validation allows 4 secondary fields AND 4 auxiliary fields separately, but Apple's actual constraint for generic passes with square barcodes is `secondary + auxiliary combined <= 4`.

**Why it happens:** Reading the limit as per-array rather than combined.

**How to avoid:** Validate both per-position limits AND the combined constraint. Error message must cite the combined constraint explicitly.

**Warning signs:** Theme passes individual position validation but renders incorrectly on a real Apple device.

### Pitfall 2: Google textModulesData Order Dependency

**What goes wrong:** Renderer produces textModulesData entries in an undefined order, causing fields to appear in different positions on successive renders.

**Why it happens:** Using `Object.entries()` on positions object whose key order is not guaranteed.

**How to avoid:** Iterate positions in explicit canonical order: `secondary` then `auxiliary` then `back`. Use explicit array ordering, not object key enumeration.

### Pitfall 3: Override Block Breaks Type Safety

**What goes wrong:** `apple_overrides` or `google_overrides` contains keys that conflict with renderer-set values (e.g., setting `barcode` in `apple_overrides` to override the system QR code).

**Why it happens:** Unrestricted merge allows any key override.

**How to avoid:** Document which keys are protected (barcode is a system field). Consider stripping `barcode`, `passTypeIdentifier`, `serialNumber` from override blocks during validation with a warning in the error response. The theme config decision says QR code is a fixed system field — enforce this at the override merge point.

### Pitfall 4: Hex Color Validation Too Permissive

**What goes wrong:** Theme stores `colors.background: "not-a-color"` because validation only checks `type: string`.

**Why it happens:** Forgetting to add a pattern constraint to the JSON Schema for hex color strings.

**How to avoid:** Add pattern `^#[0-9A-Fa-f]{6}$` to color fields in the Fastify JSON Schema body validator.

**Warning signs:** Apple renderer's `parseInt(hex.slice(1,3), 16)` returns `NaN`; pass.json has `rgb(NaN, NaN, NaN)`.

### Pitfall 5: Default Theme Race Condition

**What goes wrong:** Two concurrent POST requests both try to set `is_default: true` for a tenant; both pass the application-level check (no default yet) and both write to the database.

**Why it happens:** Application-level check + separate insert is not atomic.

**How to avoid:** Use the partial unique index `(tenant_id) WHERE is_default = true AND status = 'active'` in the database. On constraint violation (pg error `23505`), return `ConflictError('THEME_DEFAULT_CONFLICT', ...)`. Same pattern as slug uniqueness in `tenant.service.ts`.

### Pitfall 6: Google cardTitle vs. header Confusion

**What goes wrong:** Developer maps `positions.header` to `cardTitle` instead of `header`, producing the wrong visual output. `cardTitle` is always the pass type label ("Student ID"), not a student data field.

**Why it happens:** Both `cardTitle` and `header` exist in Google GenericObject and sound similar.

**How to avoid:** `cardTitle` is a system constant. It is NOT populated from theme `positions.header`. The mapping: `positions.header[0]` → `header` field; `positions.primary[0]` → `subheader` field.

### Pitfall 7: Archived Theme Still Accessible as Default

**What goes wrong:** Theme is set as default, then archived. Tenant has no valid default. Pass generation in Phase 3 fails trying to use an archived default.

**Why it happens:** Archive operation doesn't clear the `is_default` flag.

**How to avoid:** When archiving a theme, if `is_default = true`, set `is_default = false` in the same transaction. Service layer handles this atomically. The partial unique index only fires if both `is_default = true AND status = 'active'`, so it won't block — the logic must be explicit in the service.

---

## Code Examples

### Fastify JSON Schema for Theme Body

```typescript
// Source: Fastify built-in Ajv pattern, consistent with routes/v1/tenants.ts
const HEX_COLOR_PATTERN = '^#[0-9A-Fa-f]{6}$';
const FIELD_NAMES = [
  'first_name', 'last_name', 'student_shortcode', 'birthdate',
  'valid_from', 'valid_until', 'school_name', 'school_url'
];

const canonicalFieldSchema = {
  type: 'object',
  required: ['field'],
  additionalProperties: false,
  properties: {
    field: { type: 'string', enum: FIELD_NAMES },
    label: { type: 'string', minLength: 1, maxLength: 50 },
  },
};

const createThemeBodySchema = {
  type: 'object',
  required: ['name', 'config'],
  additionalProperties: false,
  properties: {
    name: { type: 'string', minLength: 1, maxLength: 200 },
    description: { type: 'string', maxLength: 500 },
    config: {
      type: 'object',
      required: ['positions', 'colors'],
      additionalProperties: false,
      properties: {
        positions: {
          type: 'object',
          additionalProperties: false,
          properties: {
            header:    { type: 'array', items: canonicalFieldSchema, maxItems: 1 },
            primary:   { type: 'array', items: canonicalFieldSchema, maxItems: 1 },
            secondary: { type: 'array', items: canonicalFieldSchema, maxItems: 4 },
            auxiliary: { type: 'array', items: canonicalFieldSchema, maxItems: 4 },
            back:      { type: 'array', items: canonicalFieldSchema },
          },
        },
        colors: {
          type: 'object',
          required: ['background', 'foreground', 'label'],
          additionalProperties: false,
          properties: {
            background: { type: 'string', pattern: HEX_COLOR_PATTERN },
            foreground: { type: 'string', pattern: HEX_COLOR_PATTERN },
            label:      { type: 'string', pattern: HEX_COLOR_PATTERN },
          },
        },
        images: {
          type: 'object',
          additionalProperties: false,
          properties: {
            logo:      { type: 'string', format: 'uri' },
            hero:      { type: 'string', format: 'uri' },
            thumbnail: { type: 'string', format: 'uri' },
            icon:      { type: 'string', format: 'uri' },
          },
        },
        apple_overrides: { type: 'object' },
        google_overrides: { type: 'object' },
      },
    },
  },
};
```

### Validate + Create Response Shape

```typescript
// Both POST /themes/validate and POST /themes return this preview
interface ThemeResponse {
  id?: string;          // undefined on validate response
  tenantId?: string;    // undefined on validate response
  name?: string;        // undefined on validate response
  config: ThemeConfig;
  preview: {
    apple: ApplePassPreview;
    google: GooglePassPreview;
  };
  // on validate: validation result
  valid?: boolean;
  // on create: full theme record
  status?: 'active';
  isDefault?: boolean;
  createdAt?: string;
}
```

### Database Migration Pattern (SQL addition)

```sql
-- New migration file: 0001_theme_system.sql
CREATE TABLE "themes" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE cascade,
  "name" text NOT NULL,
  "description" text,
  "config" jsonb NOT NULL,
  "is_default" boolean NOT NULL DEFAULT false,
  "status" text NOT NULL DEFAULT 'active',
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX "idx_themes_tenant" ON "themes" USING btree ("tenant_id") WHERE status = 'active';

CREATE UNIQUE INDEX "idx_themes_tenant_default"
  ON "themes" ("tenant_id")
  WHERE is_default = true AND status = 'active';

-- RLS: same pattern as api_keys and tenant_credentials
ALTER TABLE themes ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON themes
  FOR ALL USING (tenant_id = NULLIF(current_setting('app.tenant_id', TRUE), '')::uuid);

GRANT SELECT, INSERT, UPDATE, DELETE ON themes TO app_user;
```

---

## State of the Art

| Old Approach | Current Approach | Impact |
|--------------|------------------|--------|
| Apple uses `foregroundColor` for all text | Separate `foregroundColor` (body text) and `labelColor` (field labels) | Both must be set; labelColor was added after initial PassKit; omitting it falls back to foregroundColor but design control is lost |
| Google Wallet Generic Pass beta had different field names | Current stable API uses `cardTitle` + `header` + `subheader` + `textModulesData` | Older tutorials may reference different field names; always use the current REST reference at developers.google.com |
| Google Generic Pass required Private Pass approval | Current Generic Pass type is publicly available (no special approval) | No gating; issuer account + service account is sufficient |

**Deprecated/outdated:**
- Apple Passbook is now Apple Wallet — Passbook naming in docs refers to the same system
- Google Pay Passes (legacy) replaced by Google Wallet API — older Node.js samples using `google-pay` package are obsolete; use `google-auth-library` + HTTP calls (already in project)

---

## Open Questions

1. **Who manages themes — tenant SIS or platform admin?**
   - What we know: Themes are per-tenant; tenant SIS is authenticated via API key; platform admin manages tenants themselves
   - What's unclear: The CONTEXT.md doesn't specify which auth layer owns theme CRUD — it could be either
   - Recommendation: Tenant-scoped routes (behind `tenantAuth` hook) are the right default. Operators use the SIS API key to manage their own themes. Platform admin can bypass RLS to manage any tenant's themes if needed.

2. **How are image URLs validated?**
   - What we know: Images are URLs or asset keys; THEME-05 says no server-side processing
   - What's unclear: Should image URLs be fetched/validated at theme creation, or accepted as-is?
   - Recommendation: Accept as-is with `format: 'uri'` in Ajv schema. Do not fetch/validate URLs at theme creation — that creates external dependencies and latency. Document that URLs must be publicly accessible at pass generation time.

3. **Apple `secondaryFields + auxiliaryFields` exact combined limit**
   - What we know: Apple docs state "generic passes with a square barcode can have a combined total of up to 4 secondary and auxiliary fields"
   - What's unclear: Does "square barcode" always apply to QR code? Generic passes without a barcode have higher limits.
   - Recommendation: Since QR code is always present (system field), always apply the combined-4 limit. Use the conservative constraint.

---

## Sources

### Primary (HIGH confidence)
- Apple Developer Library Archive — "Wallet Developer Guide: Pass Design and Creation" — https://developer.apple.com/library/archive/documentation/UserExperience/Conceptual/PassKit_PG/Creating.html — field limits for generic passes verified (headerFields: max 1 for generic, primaryFields: max 1, secondary+auxiliary combined max 4)
- Google Wallet REST Reference — genericobject — https://developers.google.com/wallet/reference/rest/v1/genericobject — GenericObject field structure (cardTitle, header, subheader, textModulesData), hexBackgroundColor confirmed
- Google Wallet Codelab — https://codelabs.developers.google.com/add-to-wallet-web — complete GenericObject example with visual hierarchy
- Existing codebase patterns (verified by reading source): Drizzle jsonb with `.$type<>()`, Ajv JSON Schema on Fastify routes, ValidationError/AppError error hierarchy, RLS migration SQL pattern

### Secondary (MEDIUM confidence)
- Apple Developer Docs — PassFields — https://developer.apple.com/documentation/walletpasses/passfields — field array names confirmed (headerFields, primaryFields, secondaryFields, auxiliaryFields, backFields)
- Drizzle ORM docs — PostgreSQL column types — https://orm.drizzle.team/docs/column-types/pg — jsonb `.$type<>()` pattern confirmed

### Tertiary (LOW confidence)
- Multiple blog posts and GitHub examples for Apple pass.json color format — cross-verified: rgb() format requirement consistent across sources

---

## Metadata

**Confidence breakdown:**
- Apple field positions/limits: HIGH — verified against Apple archive docs
- Google GenericObject structure: HIGH — verified against Google REST reference + codelab
- Standard stack (no new deps): HIGH — verified against existing package.json
- Architecture patterns: HIGH — based on reading existing codebase
- Database schema: MEDIUM — Claude's discretion per CONTEXT.md; pattern follows existing schema
- Google canonical position mapping: MEDIUM — documented as "best-effort" in CONTEXT.md; mapping decisions are reasonable but may need tuning

**Research date:** 2026-03-03
**Valid until:** 2026-06-01 (Apple/Google Wallet APIs are stable; 90-day validity reasonable)
