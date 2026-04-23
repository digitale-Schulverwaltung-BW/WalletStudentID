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

export type CanonicalField =
  | { field: StudentFieldName; fields?: never; separator?: never; text?: never; label?: string }
  | { fields: StudentFieldName[]; field?: never; separator?: string; text?: never; label?: string }
  | { text: string; field?: never; fields?: never; separator?: never; label?: string };

// ---------------------------------------------------------------------------
// Shared resolution helpers
// ---------------------------------------------------------------------------

function humanizeFieldName(field: StudentFieldName): string {
  return field
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

export function resolveFieldKey(f: CanonicalField, index = 0): string {
  if ('text' in f && f.text !== undefined) return `static_${index}`;
  return Array.isArray(f.fields) ? f.fields.join('_') : (f.field ?? '');
}

export function resolveFieldLabel(f: CanonicalField): string {
  if (f.label) return f.label;
  if ('text' in f && f.text !== undefined) return '';
  if (Array.isArray(f.fields)) return f.fields.map(humanizeFieldName).join(' & ');
  return f.field ? humanizeFieldName(f.field) : '';
}

export function resolveFieldValue(
  f: CanonicalField,
  data: Record<StudentFieldName, string>,
): string {
  if ('text' in f && f.text !== undefined) return f.text;
  if (Array.isArray(f.fields)) return f.fields.map((fn) => data[fn]).join(f.separator ?? ' ');
  return f.field ? data[f.field] : '';
}

/**
 * Interpolate {{variable}} template placeholders in a string using student data.
 * Unknown variables are left as-is.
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
   * Google Wallet GenericObject mapping:
   *   header → .header (LocalizedString), primary → .subheader (LocalizedString),
   *   secondary/auxiliary/back → .textModulesData[] (in canonical order)
   */
  positions: {
    header?:    CanonicalField[];  // Apple: style-dependent; Google fallback: .header/.subheader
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
    foreground: string;  // hex — body text color (Apple: foregroundColor; Google: N/A — text color is auto-determined by platform)
    label: string;       // hex — label text color (Apple: labelColor; Google: N/A, ignored)
  };

  /**
   * Images referenced as URLs or asset keys.
   * No server-side image processing — callers must provide correctly dimensioned assets.
   *
   * Supply the highest-resolution source; @1x and @2x are auto-generated by the Apple signer.
   *
   * Apple Wallet source dimensions (@3x):
   *   logo:      480×150 px  — top-left logo strip
   *   icon:      174×174 px  — app icon / notification icon; falls back to logo
   *   thumbnail: 270×270 px  — generic-style thumbnail
   *   strip:    1125×432 px  — storeCard strip
   *
   * Google Wallet:
   *   logo:      max 660×660 px  — upper-left of the pass
   *   hero:      1032×336 px     — wide banner below the card header
   *   icon:      same as logo URL — Google renderer maps images.icon → logo field
   *   thumbnail: not used on Google Wallet passes
   *
   */
  images?: {
    logo?:      string;  // @3x source URL — Apple logo (480×150) + Google logo
    hero?:      string;  // Google heroImage (1032×336); not used by Apple
    thumbnail?: string;  // @3x source URL — Apple generic thumbnail (270×270); not used by Google
    strip?:     string;  // @3x source URL — Apple storeCard strip (1125×432); not used by Google
    icon?:      string;  // @3x source URL — Apple icon (174×174); falls back to logo; Google: logo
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
   * Supports template variables: {{first_name}}, {{last_name}}, etc.
   * Apple: barcode altText. Google: firstBottomDetail via barcode_label text module.
   */
  barcode_alt_text?: string;

  /** Google-specific layout. When present, used exclusively by Google signer/renderer. */
  google_positions?: GooglePositions;

  apple_overrides?:  Record<string, unknown>;
  google_overrides?: Record<string, unknown>;
}

export interface GooglePositions {
  header?:    CanonicalField;
  subheader?: CanonicalField;
  rows?:      CanonicalField[][];  // max 3 rows × 1–3 fields each
  details?:   CanonicalField[];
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
 * Frontend-extended version of ApplePassPreview.
 * Adds a preview-only field absent from the backend copy (src/lib/renderers/types.ts):
 *   - `logoText` — the resolved value rendered in the pass logo-text area
 *                  (Apple pass.json has no label concept for logoText — use headerFields instead)
 * The backend renderer outputs pass data structures, not rendered preview values,
 * so it has no need for this field. Keep all other fields in sync with the backend copy.
 *
 * The field arrays live under a style-keyed property (`generic` or `storeCard`)
 * to mirror Apple's actual pass.json structure.
 */
interface ApplePassPreviewBase {
  passStyle:          ApplePassStyle;
  backgroundColor:    string;  // "rgb(r, g, b)"
  foregroundColor:    string;  // "rgb(r, g, b)"
  labelColor:         string;  // "rgb(r, g, b)"
  logoText?:          string;  // resolved field value — Apple Wallet logoText (no label support in actual pass)
  passTypeIdentifier: string;  // system constant from tenant credentials
  serialNumber:       string;  // placeholder
  barcode: {
    format:          'PKBarcodeFormatQR';
    message:         string;
    messageEncoding: string;
  };
  barcodeAltText?:    string;  // resolved text displayed below QR code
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
  /** Maps to positions.header[0] or google_positions.header */
  header?:    LocalizedString;
  /** Maps to positions.header[1] or google_positions.subheader */
  subheader?: LocalizedString;

  /** Card-face rows from google_positions.rows (each inner array is one row, 1–3 fields). */
  rows?: Array<Array<{ header: string; body: string }>>;

  /**
   * Details-section fields. Fallback path: secondary/auxiliary/back order.
   * google_positions path: details[] only.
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

  /** Resolved barcode alt text displayed below the QR code */
  barcodeAltText?: string;

  /** Hex color directly from theme config.colors.background — no conversion */
  hexBackgroundColor: string;
  /** Hex text color from theme config.colors.foreground — no conversion */
  hexFontColor?: string;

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
