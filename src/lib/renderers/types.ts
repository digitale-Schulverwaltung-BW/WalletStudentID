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
export function resolveFieldKey(f: CanonicalField, index = 0): string {
  if ('text' in f && f.text !== undefined) return `static_${index}`;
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
   * Google Wallet GenericObject mapping:
   *   header → .header (LocalizedString), primary → .subheader (LocalizedString),
   *   secondary/auxiliary/back → .textModulesData[] (in canonical order)
   */
  positions: {
    header?:    CanonicalField[];  // Apple: style-dependent; Google: maps to .header property
    primary?:   CanonicalField[];  // Apple: max 1; Google: maps to .subheader property
    secondary?: CanonicalField[];  // Apple: style-dependent; Google: textModulesData[0..n]
    auxiliary?: CanonicalField[];  // Apple: style-dependent; Google: textModulesData[n..]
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
   */
  images?: {
    logo?:         string;  // URL or asset key — Apple top-left logo (160×50 @1x)
    logo_2x?:      string;  // URL or asset key — Apple logo @2x Retina (320×100)
    hero?:         string;  // URL or asset key — Google heroImage
    thumbnail?:    string;  // URL or asset key — Apple generic thumbnail (90×90 @1x); Google: logo fallback
    thumbnail_2x?: string;  // URL or asset key — Apple thumbnail @2x Retina (180×180)
    strip?:        string;  // URL or asset key — Apple storeCard strip image (375×144 @1x)
    strip_2x?:     string;  // URL or asset key — Apple storeCard strip @2x Retina (750×288)
    strip_3x?:     string;  // URL or asset key — Apple storeCard strip @3x (1125×432) — required on real devices
    icon?:         string;  // URL or asset key — Apple required; Google: logo (58×58 @1x)
    icon_2x?:      string;  // URL or asset key — Apple icon @2x Retina (116×116)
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
