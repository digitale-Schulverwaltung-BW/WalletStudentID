import type { ThemeConfig, GooglePassPreview, StudentFieldName } from './types';

// ---------------------------------------------------------------------------
// Internal helpers (not exported — implementation details)
// ---------------------------------------------------------------------------

/** Convert snake_case field name to Title Case label (e.g. "first_name" → "First Name") */
function humanize(field: StudentFieldName): string {
  return field
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/** Realistic placeholder values for preview output */
const PLACEHOLDER: Record<StudentFieldName, string> = {
  first_name:        'Jane',
  last_name:         'Smith',
  student_shortcode: 'JS2024',
  birthdate:         '2000-01-15',
  valid_from:        '2024-09-01',
  valid_until:       '2025-08-31',
  school_name:       'Example University',
  school_url:        'https://example.edu',
};

/** Build a Google Wallet LocalizedString for the given value */
function lv(value: string): { defaultValue: { language: string; value: string } } {
  return { defaultValue: { language: 'en', value } };
}

// ---------------------------------------------------------------------------
// Renderer
// ---------------------------------------------------------------------------

/**
 * Produce a Google Wallet GenericObject preview structure from a ThemeConfig.
 *
 * Canonical position mapping:
 *   positions.header[0]  → .header (LocalizedString)
 *   positions.primary[0] → .subheader (LocalizedString)
 *   positions.secondary  → textModulesData (in order, first)
 *   positions.auxiliary  → textModulesData (in order, after secondary)
 *   positions.back       → textModulesData (in order, after auxiliary)
 *
 * cardTitle is always "Student ID" — a system constant, NOT from theme positions.
 * hexBackgroundColor is passed as hex directly (no conversion required by Google).
 * textModulesData is built in explicit canonical order to guarantee consistent rendering.
 * google_overrides are shallow-merged onto the result object at the end.
 * Optional studentData overrides placeholder values for individual fields.
 */
export function renderGooglePreview(
  config: ThemeConfig,
  studentData?: Partial<Record<StudentFieldName, string>>,
): GooglePassPreview {
  // Merge studentData over PLACEHOLDER — fields not in studentData keep PLACEHOLDER value
  const data: Record<StudentFieldName, string> = { ...PLACEHOLDER, ...studentData };

  // Build textModulesData in explicit canonical order: secondary → auxiliary → back
  // IMPORTANT: Do NOT use Object.entries(config.positions) — key order is not guaranteed.
  const textModules: NonNullable<GooglePassPreview['textModulesData']> = [];

  // secondary → textModulesData[0..n]
  for (const f of config.positions.secondary ?? []) {
    textModules.push({
      id:     f.field,
      header: f.label ?? humanize(f.field),
      body:   data[f.field],
    });
  }

  // auxiliary → textModulesData (after secondary)
  for (const f of config.positions.auxiliary ?? []) {
    textModules.push({
      id:     f.field,
      header: f.label ?? humanize(f.field),
      body:   data[f.field],
    });
  }

  // back → additional textModulesData
  for (const f of config.positions.back ?? []) {
    textModules.push({
      id:     `back_${f.field}`,
      header: f.label ?? humanize(f.field),
      body:   data[f.field],
    });
  }

  // Build logo from images.icon (Google: logo shown in upper left)
  const logo = config.images?.icon
    ? { sourceUri: { uri: config.images.icon }, contentDescription: lv('Logo') }
    : undefined;

  // Build heroImage from images.hero (Google: banner across top)
  const heroImage = config.images?.hero
    ? { sourceUri: { uri: config.images.hero }, contentDescription: lv('Card Image') }
    : undefined;

  const result: GooglePassPreview = {
    id:       '{{ISSUER_ID}}.{{TENANT_ID}}_00000000',
    classId:  '{{ISSUER_ID}}.{{TENANT_ID}}.{{THEME_ID}}',
    state:    'ACTIVE',
    cardTitle: lv('Student ID'),  // system constant; NOT from theme canonical positions
    header: config.positions.header?.[0]
      ? lv(data[config.positions.header[0].field])
      : undefined,
    subheader: config.positions.primary?.[0]
      ? lv(data[config.positions.primary[0].field])
      : undefined,
    textModulesData: textModules.length > 0 ? textModules : undefined,
    barcode:         { type: 'QR_CODE', value: 'https://example.edu/verify/{{SERIAL}}' },
    hexBackgroundColor: config.colors.background,  // hex passed directly; no conversion for Google
  };

  // Attach image fields only when present (avoid undefined keys in output)
  if (logo)      result.logo      = logo;
  if (heroImage) result.heroImage = heroImage;

  // Shallow-merge google_overrides onto result at the end
  if (config.google_overrides) {
    Object.assign(result, config.google_overrides);
  }

  return result;
}
