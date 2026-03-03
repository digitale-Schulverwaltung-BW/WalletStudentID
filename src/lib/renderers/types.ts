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
// Canonical field — a reference to a student data field with optional label
// ---------------------------------------------------------------------------

export interface CanonicalField {
  /** Which student data field to display */
  field: StudentFieldName;
  /** Optional label override (default: field name humanized, e.g. "First Name") */
  label?: string;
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
    foreground: string;  // hex — body text color
    label: string;       // hex — label text color (Apple: labelColor; Google: N/A, ignored)
  };

  /**
   * Images referenced as URLs or asset keys.
   * No server-side image processing — callers must provide correctly dimensioned assets.
   *
   * Platform notes:
   *   icon: Apple required; Google: logo (upper left)
   *   hero: Google: heroImage (banner); Apple: not a standard generic pass field
   *   logo: General logo; platform renderers map as appropriate
   *   thumbnail: Apple: thumbnail field; Google: logo fallback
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
