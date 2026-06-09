/**
 * Canonical type definitions for the theme system.
 * Single source of truth for types used by both renderers, the service, and the routes.
 */

// ---------------------------------------------------------------------------
// Student field names — the fixed set of available data fields
// ---------------------------------------------------------------------------

export type StudentFieldName =
  | 'first_name'
  | 'last_name'
  | 'student_shortcode'
  | 'short_id'
  | 'birthdate'
  | 'birthdate_de'
  | 'valid_from'
  | 'valid_until'
  | 'valid_from_short'
  | 'valid_until_short'
  | 'school_name'
  | 'school_url';

// ---------------------------------------------------------------------------
// Apple pass styles
// ---------------------------------------------------------------------------

export type ApplePassStyle = 'generic' | 'storeCard';

// ---------------------------------------------------------------------------
// Canonical field — a reference to one or more student data fields
// ---------------------------------------------------------------------------

/**
 * A single-field slot: { field: 'first_name', label?: 'Given Name' }
 * A composite slot:    { fields: ['first_name', 'last_name'], separator?: ' ', label?: 'Full Name' }
 *
 * Composite fields are joined by `separator` (default: ' ') and rendered as one
 * pass field. The `label` falls back to humanized field names joined with ' & '.
 */
export type CanonicalField =
  | { field: StudentFieldName; fields?: never; separator?: never; text?: never; label?: string }
  | { fields: StudentFieldName[]; field?: never; separator?: string; text?: never; label?: string }
  | { text: string; field?: never; fields?: never; separator?: never; label?: string };

// ---------------------------------------------------------------------------
// Shared resolution helpers — used by renderers and pass.service
// ---------------------------------------------------------------------------

function humanizeFieldName(field: StudentFieldName): string {
  return field
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/** Returns the stable key/id for a pass field slot (used as Apple key and Google id). */
export function resolveFieldKey(f: CanonicalField, index = 0, section?: string): string {
  if ('text' in f && f.text !== undefined) return section ? `${section}_static_${index}` : `static_${index}`;
  if (f.fields) return f.fields.join('_');
  if (typeof f.field !== 'string') {
    throw new TypeError(
      'Invalid CanonicalField: "field" must be a string. ' +
      'To combine multiple fields use "fields" (plural array), e.g. { fields: ["first_name", "last_name"] }',
    );
  }
  return f.field;
}

/** Returns the display label for a pass field slot. */
export function resolveFieldLabel(f: CanonicalField): string {
  if (f.label) return f.label;
  if ('text' in f && f.text !== undefined) return '';
  if (f.fields) return f.fields.map(humanizeFieldName).join(' & ');
  return humanizeFieldName(f.field!);
}

/** Returns the resolved value for a pass field slot given a student data record. */
export function resolveFieldValue(
  f: CanonicalField,
  data: Record<StudentFieldName, string>,
): string {
  if ('text' in f && f.text !== undefined) return f.text;
  if (f.fields) return f.fields.map((fn) => data[fn]).join(f.separator ?? ' ');
  return data[f.field!];
}

/**
 * Interpolate {{variable}} template placeholders in a string using student data.
 * Unknown variables are left as-is. Returns the original string if no template is provided.
 */
export function interpolateTemplate(
  template: string,
  data: Record<StudentFieldName, string>,
): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => {
    if (key in data) return data[key as StudentFieldName];
    return `{{${key}}}`;
  });
}

// ---------------------------------------------------------------------------
// ThemeConfig — the central type; both renderers accept this as input
// ---------------------------------------------------------------------------

export interface ThemeConfig {
  /**
   * Apple pass style — determines field limits and image layout.
   * Defaults to 'generic' when absent (backward compatible).
   * Google Wallet always uses GenericObject regardless of this setting.
   */
  apple_pass_style?: ApplePassStyle;

  /**
   * Canonical positions — omitting a position hides it entirely on both platforms.
   * Field counts per position are validated against platform constraints at theme creation.
   *
   * Apple field limits vary by pass style (see APPLE_LIMITS_BY_STYLE):
   *   generic:   header 1, primary 1, secondary 2, auxiliary 2, sec+aux ≤ 4
   *   storeCard: header 3, primary 1, secondary 4, auxiliary 4
   *
   * Google Wallet GenericObject mapping (when google_positions absent — fallback):
   *   header[0] → .header (LocalizedString), header[1] → .subheader (LocalizedString),
   *   secondary/auxiliary/back → .textModulesData[] (details section)
   *
   * When google_positions is present, positions is Apple-only.
   */
  positions: {
    header?:    CanonicalField[];  // Apple: style-dependent; Google fallback: maps to .header/.subheader
    primary?:   CanonicalField[];  // Apple: max 1; Google: unused
    secondary?: CanonicalField[];  // Apple: style-dependent; Google fallback: textModulesData
    auxiliary?: CanonicalField[];  // Apple: style-dependent; Google fallback: textModulesData
    back?:      CanonicalField[];  // Apple: unlimited; Google fallback: textModulesData
  };

  /**
   * Colors stored as hex; renderers auto-convert for each platform:
   * - Apple receives rgb() format
   * - Google receives hex directly
   */
  colors: {
    background: string;  // hex e.g. "#1a237e"
    foreground: string;  // hex — body text color (Apple: foregroundColor; Google: hexFontColor)
    label: string;       // hex — label text color (Apple: labelColor; Google: N/A, ignored)
  };

  /**
   * Images referenced as URLs. Supply the highest-resolution source; @1x and @2x
   * are generated automatically by the Apple signer using sharp.
   *
   * Apple Wallet source dimensions (supply @3x, lower resolutions auto-generated):
   *   logo:      480×150 px  — top-left logo strip (@1x: 160×50, @2x: 320×100)
   *   icon:      174×174 px  — app icon / notification icon; falls back to logo (@1x: 58×58, @2x: 116×116)
   *   thumbnail: 270×270 px  — generic-style thumbnail (@1x: 90×90, @2x: 180×180)
   *   strip:    1125×432 px  — storeCard strip image (@1x: 375×144, @2x: 750×288, @3x: original)
   *
   * Google Wallet:
   *   logo:      max 660×660 px  — upper-left of the pass (square)
   *   hero:      1032×336 px     — wide banner below the card header
   *   icon:      same as logo URL — Google renderer maps images.icon → logo field
   *   thumbnail: not used on Google Wallet passes
   *
   */
  images?: {
    logo?:      string;  // @3x source URL — Apple logo + Google logo
    hero?:      string;  // Google heroImage (1032×336); not used by Apple
    thumbnail?: string;  // @3x source URL — Apple generic thumbnail; not used by Google
    strip?:     string;  // @3x source URL — Apple storeCard strip (1125×432); not used by Google
    icon?:      string;  // @3x source URL — Apple icon; falls back to logo; Google: logo
  };

  /**
   * Platform-specific escape hatches.
   * Shallow-merged over renderer output at the end.
   * Protected fields (barcode, passTypeIdentifier, serialNumber for Apple) are stripped before merge.
   */
  /**
   * Pass title — displayed as Google cardTitle and in Apple description.
   * Defaults to "Student ID" when absent.
   */
  card_title?: string;

  /** Field + optional label displayed to the right of the logo image in the Apple pass header. Apple only — ignored by Google. */
  apple_logo_text?: { field: StudentFieldName; label?: string };

  /**
   * Human-readable text displayed below the QR code barcode.
   * Supports template variables: {{first_name}}, {{last_name}}, {{student_shortcode}},
   * {{short_id}}, {{birthdate}}, {{valid_from}}, {{valid_until}}, {{valid_from_short}},
   * {{valid_until_short}}, {{school_name}}, {{school_url}}.
   *
   * Apple Wallet: rendered as barcode `altText` (native text below QR code).
   * Google Wallet: rendered via `cardBarcodeSectionDetails.firstBottomDetail` on the class,
   *   referencing a `barcode_label` textModulesData entry on the object.
   */
  barcode_alt_text?: string;

  /**
   * Google Wallet layout — when present, used exclusively by the Google signer/renderer.
   * When absent, the Google signer falls back to deriving layout from positions (see above).
   *
   * Mapping:
   *   header    → GenericObject.header (large card-face text)
   *   subheader → GenericObject.subheader (small label above header)
   *   rows      → classTemplateInfo.cardTemplateOverride.cardRowTemplateInfos (card-face rows)
   *               max 3 rows × 1–3 fields each; IDs: gw_r{row}_{col}
   *   details   → textModulesData (shown in Details section only); IDs: gw_d_{idx}
   */
  google_positions?: GooglePositions;

  apple_overrides?:  Record<string, unknown>;
  google_overrides?: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Google positions — explicit Google Wallet layout (separate from Apple positions)
// ---------------------------------------------------------------------------

export interface GooglePositions {
  header?:    CanonicalField;     // → GenericObject.header
  subheader?: CanonicalField;     // → GenericObject.subheader
  rows?:      CanonicalField[][]; // max 3 rows × 1–3 fields → cardRowTemplateInfos
  details?:   CanonicalField[];   // unlimited → textModulesData (details section only)
}

// ---------------------------------------------------------------------------
// Apple pass output types
// ---------------------------------------------------------------------------

export interface ApplePassField {
  key:   string;
  label: string;
  value: string;  // placeholder in preview; real value substituted at pass generation time
}

/** Field arrays shared by all Apple pass styles. */
export interface AppleFieldArrays {
  headerFields?:    ApplePassField[];
  primaryFields?:   ApplePassField[];
  secondaryFields?: ApplePassField[];
  auxiliaryFields?: ApplePassField[];
  backFields?:      ApplePassField[];
}

/**
 * NOTE: The frontend copy of this type (admin/src/lib/preview/types.ts) extends
 * ApplePassPreview with two preview-only fields: `logoText?` and `logoLabel?`.
 * Those fields are intentionally absent here — the backend renderer outputs pass
 * data structures, not rendered preview values. Keep the two copies in sync on
 * all other fields.
 *
 * The field arrays live under a style-keyed property (`generic` or `storeCard`)
 * to mirror Apple's actual pass.json structure.
 */
interface ApplePassPreviewBase {
  passStyle:          ApplePassStyle;
  backgroundColor:    string;  // "rgb(r, g, b)"
  foregroundColor:    string;  // "rgb(r, g, b)"
  labelColor:         string;  // "rgb(r, g, b)"
  passTypeIdentifier: string;  // system constant from tenant credentials
  serialNumber:       string;  // placeholder
  barcode: {
    format:          'PKBarcodeFormatQR';
    message:         string;
    messageEncoding: string;
  };
  stripUrl?:          string;  // present when storeCard
  thumbnailUrl?:      string;  // present when generic
}

export type ApplePassPreview = ApplePassPreviewBase & (
  | { generic: AppleFieldArrays; storeCard?: never }
  | { storeCard: AppleFieldArrays; generic?: never }
);

// ---------------------------------------------------------------------------
// Apple field limits by pass style
// ---------------------------------------------------------------------------

export const APPLE_LIMITS_BY_STYLE: Record<ApplePassStyle, Record<string, number>> = {
  generic: {
    header: 1, primary: 1, secondary: 2, auxiliary: 2, back: Infinity,
  },
  storeCard: {
    header: 3, primary: 1, secondary: 4, auxiliary: 4, back: Infinity,
  },
};

/** Combined secondary+auxiliary limit per style. null = no combined limit. */
export const APPLE_SEC_AUX_COMBINED: Record<ApplePassStyle, number | null> = {
  generic:   4,
  storeCard: null,
};

// ---------------------------------------------------------------------------
// Google pass output types
// ---------------------------------------------------------------------------

/** Google Wallet LocalizedString pattern */
type LocalizedString = {
  defaultValue: {
    language: string;
    value:    string;
  };
};

/** Google Wallet image object pattern */
type WalletImage = {
  sourceUri:           { uri: string };
  contentDescription:  LocalizedString;
};

export interface GooglePassPreview {
  id:       string;  // placeholder: "{{ISSUER_ID}}.{{TENANT_ID}}_00000000"
  classId:  string;  // placeholder: "{{ISSUER_ID}}.{{TENANT_ID}}.{{THEME_ID}}"
  state:    'ACTIVE';

  /** From theme card_title; defaults to "Student ID" when absent */
  cardTitle:  LocalizedString;
  /** Maps to positions.header[0] */
  header?:    LocalizedString;
  /** Maps to positions.header[1] */
  subheader?: LocalizedString;

  /**
   * Card-face rows from google_positions.rows. Present only when google_positions is configured.
   * Each inner array is one row (1–3 fields shown side-by-side on the card face).
   */
  rows?: Array<Array<{ header: string; body: string }>>;

  /**
   * Built in explicit canonical order: secondary → auxiliary → back (fallback path),
   * or details fields (google_positions path).
   * Undefined (omitted) when no fields are mapped.
   */
  textModulesData?: Array<{
    id:     string;
    header: string;  // label
    body:   string;  // value
  }>;

  barcode: {
    type:  'QR_CODE';
    value: string;
  };

  /** Hex color directly from theme config.colors.background — no conversion */
  hexBackgroundColor: string;

  /** Maps from images.icon */
  logo?: WalletImage;
  /** Maps from images.hero */
  heroImage?: WalletImage;
}

// ---------------------------------------------------------------------------
// Combined preview type
// ---------------------------------------------------------------------------

export interface RenderingPreview {
  apple:  ApplePassPreview;
  google: GooglePassPreview;
}
