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
  | 'birthdate'
  | 'valid_from'
  | 'valid_until'
  | 'school_name'
  | 'school_url';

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
  | { field: StudentFieldName; fields?: never; separator?: never; label?: string }
  | { fields: StudentFieldName[]; field?: never; separator?: string; label?: string };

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
export function resolveFieldKey(f: CanonicalField): string {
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
  if (f.fields) return f.fields.map(humanizeFieldName).join(' & ');
  return humanizeFieldName(f.field);
}

/** Returns the resolved value for a pass field slot given a student data record. */
export function resolveFieldValue(
  f: CanonicalField,
  data: Record<StudentFieldName, string>,
): string {
  if (f.fields) return f.fields.map((fn) => data[fn]).join(f.separator ?? ' ');
  return data[f.field];
}

// ---------------------------------------------------------------------------
// ThemeConfig — the central type; both renderers accept this as input
// ---------------------------------------------------------------------------

export interface ThemeConfig {
  /**
   * Canonical positions — omitting a position hides it entirely on both platforms.
   * Field counts per position are validated against platform constraints at theme creation.
   *
   * Apple generic pass limits (with square barcode):
   *   header: max 1, primary: max 1, secondary: max 2, auxiliary: max 2,
   *   secondary + auxiliary combined: max 4, back: unlimited
   *
   * Google Wallet GenericObject mapping:
   *   header → .header (LocalizedString), primary → .subheader (LocalizedString),
   *   secondary/auxiliary/back → .textModulesData[] (in canonical order)
   */
  positions: {
    header?:    CanonicalField[];  // Apple: max 1; Google: maps to .header property
    primary?:   CanonicalField[];  // Apple: max 1; Google: maps to .subheader property
    secondary?: CanonicalField[];  // Apple: max 2 (sec+aux combined <=4); Google: textModulesData[0..1]
    auxiliary?: CanonicalField[];  // Apple: max 2 (sec+aux combined <=4); Google: textModulesData[2..3]
    back?:      CanonicalField[];  // Apple: unlimited; Google: additional textModulesData
  };

  /**
   * Colors stored as hex; renderers auto-convert for each platform:
   * - Apple receives rgb() format
   * - Google receives hex directly
   */
  colors: {
    background: string;  // hex e.g. "#1a237e"
    foreground: string;  // hex — body text color (Apple: foregroundColor; Google: N/A — text color is auto-determined by platform)
    label: string;       // hex — label text color (Apple: labelColor; Google: N/A, ignored)
  };

  /**
   * Images referenced as URLs or asset keys.
   * No server-side image processing — callers must provide correctly dimensioned assets.
   *
   * Required dimensions per platform:
   *
   * Apple Wallet (supply all three resolutions: @1x, @2x, @3x):
   *   logo:      160×50 px @1x  (320×100 @2x, 480×150 @3x)  — top-left logo strip
   *   icon:       58×58 px @1x  (116×116 @2x, 174×174 @3x)  — app icon / notification icon (required)
   *   thumbnail:  90×90 px @1x  (180×180 @2x, 270×270 @3x)  — square thumbnail on the pass
   *   hero:       not used on Apple generic passes — omit or will be stripped by renderer
   *
   * Google Wallet:
   *   logo:      max 660×660 px  — displayed in the upper-left of the pass (square)
   *   hero:      1032×336 px     — wide banner image displayed below the card header
   *   icon:      same as logo URL — Google renderer maps images.icon → logo field
   *   thumbnail: not used on Google Wallet passes — ignored by renderer
   *
   * Tip: upload @1x for Apple logo/thumbnail/icon; the passkit-generator build step
   * will reference the same URL for all resolutions unless separate URLs are supplied
   * via apple_overrides.
   */
  images?: {
    logo?:      string;  // URL or asset key
    hero?:      string;  // URL or asset key — Google heroImage; Apple: strip
    thumbnail?: string;  // URL or asset key — Apple thumbnail; Google: logo fallback
    icon?:      string;  // URL or asset key — Apple required; Google: logo
  };

  /**
   * Platform-specific escape hatches.
   * Shallow-merged over renderer output at the end.
   * Protected fields (barcode, passTypeIdentifier, serialNumber for Apple) are stripped before merge.
   */
  /** Field + optional label displayed to the right of the logo image in the Apple pass header. Apple only — ignored by Google. */
  apple_logo_text?: { field: StudentFieldName; label?: string };

  apple_overrides?:  Record<string, unknown>;
  google_overrides?: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Apple pass output types
// ---------------------------------------------------------------------------

export interface ApplePassField {
  key:   string;
  label: string;
  value: string;  // placeholder in preview; real value substituted at pass generation time
}

/**
 * NOTE: The frontend copy of this type (admin/src/lib/preview/types.ts) extends
 * ApplePassPreview with two preview-only fields: `logoText?` and `logoLabel?`.
 * Those fields are intentionally absent here — the backend renderer outputs pass
 * data structures, not rendered preview values. Keep the two copies in sync on
 * all other fields.
 */
export interface ApplePassPreview {
  generic: {
    headerFields?:    ApplePassField[];
    primaryFields?:   ApplePassField[];
    secondaryFields?: ApplePassField[];
    auxiliaryFields?: ApplePassField[];
    backFields?:      ApplePassField[];
  };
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
}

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

  /** System constant — always "Student ID"; NOT populated from theme canonical positions */
  cardTitle:  LocalizedString;
  /** Maps to positions.header[0] */
  header?:    LocalizedString;
  /** Maps to positions.primary[0] */
  subheader?: LocalizedString;

  /**
   * Built in explicit canonical order: secondary → auxiliary → back.
   * Undefined (omitted) when no fields are mapped to these positions.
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
