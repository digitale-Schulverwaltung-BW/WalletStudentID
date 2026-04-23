import type { ThemeConfig, GooglePassPreview, StudentFieldName } from './types';
import { resolveFieldKey, resolveFieldLabel, resolveFieldValue, interpolateTemplate } from './types';
import { formatDateMmYyyy, formatDateDdMmYyyy } from './date-utils';

/** Realistic placeholder values for preview output */
const PLACEHOLDER: Record<StudentFieldName, string> = {
  first_name:        'Jane',
  last_name:         'Smith',
  student_shortcode: 'JS2024',
  short_id:          'js24',
  birthdate:         '2000-01-15',
  birthdate_de:   '15.01.2000',
  valid_from:        '2024-09-01',
  valid_until:       '2025-08-31',
  valid_from_short:  '09/2024',
  valid_until_short: '08/2025',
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
 * When config.google_positions is present it is used exclusively:
 *   google_positions.header    → .header
 *   google_positions.subheader → .subheader
 *   google_positions.rows      → .rows (card-face rows, rendered on card)
 *   google_positions.details   → textModulesData (shown in Details section)
 *
 * Fallback (google_positions absent) uses positions:
 *   positions.header[0]  → .header
 *   positions.header[1]  → .subheader
 *   positions.secondary/auxiliary/back → textModulesData
 *
 * cardTitle defaults to "Student ID" but can be overridden via theme config.card_title.
 * hexBackgroundColor is passed as hex directly (no conversion required by Google).
 * google_overrides are shallow-merged onto the result object at the end.
 * Optional studentData overrides placeholder values for individual fields.
 */
export function renderGooglePreview(
  config: ThemeConfig,
  studentData?: Partial<Record<StudentFieldName, string>>,
): GooglePassPreview {
  // Merge studentData over PLACEHOLDER — fields not in studentData keep PLACEHOLDER value
  const data: Record<StudentFieldName, string> = { ...PLACEHOLDER, ...studentData };
  data.birthdate_de = formatDateDdMmYyyy(data.birthdate);
  data.valid_from_short = formatDateMmYyyy(data.valid_from);
  data.valid_until_short = formatDateMmYyyy(data.valid_until);

  let header: ReturnType<typeof lv> | undefined;
  let subheader: ReturnType<typeof lv> | undefined;
  let rows: GooglePassPreview['rows'];
  const textModules: NonNullable<GooglePassPreview['textModulesData']> = [];

  if (config.google_positions) {
    const gp = config.google_positions;

    header    = gp.header    ? lv(resolveFieldValue(gp.header, data))    : undefined;
    subheader = gp.subheader ? lv(resolveFieldValue(gp.subheader, data)) : undefined;

    if (gp.rows && gp.rows.length > 0) {
      rows = gp.rows.map((row) =>
        row.map((f) => ({ header: resolveFieldLabel(f), body: resolveFieldValue(f, data) })),
      );
    }

    (gp.details ?? []).forEach((f, i) => {
      textModules.push({
        id:     `gw_d_${i}`,
        header: resolveFieldLabel(f),
        body:   resolveFieldValue(f, data),
      });
    });
  } else {
    // Fallback: derive from positions (backward-compatible)
    header    = config.positions.header?.[0]
      ? lv(resolveFieldValue(config.positions.header[0], data))
      : undefined;
    subheader = config.positions.primary?.[0]
      ? lv(resolveFieldValue(config.positions.primary[0], data))
      : undefined;

    // secondary → textModulesData[0..n]
    (config.positions.secondary ?? []).forEach((f, i) => {
      textModules.push({ id: resolveFieldKey(f, i), header: resolveFieldLabel(f), body: resolveFieldValue(f, data) });
    });
    // auxiliary → textModulesData (after secondary)
    (config.positions.auxiliary ?? []).forEach((f, i) => {
      textModules.push({ id: resolveFieldKey(f, i), header: resolveFieldLabel(f), body: resolveFieldValue(f, data) });
    });
    // back → additional textModulesData
    (config.positions.back ?? []).forEach((f, i) => {
      textModules.push({ id: `back_${resolveFieldKey(f, i)}`, header: resolveFieldLabel(f), body: resolveFieldValue(f, data) });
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
    cardTitle:  lv(config.card_title ?? 'Student ID'),
    header,
    subheader,
    ...(rows ? { rows } : {}),
    textModulesData: textModules.length > 0 ? textModules : undefined,
    barcode:         { type: 'QR_CODE', value: 'https://example.edu/verify/{{SERIAL}}' },
    ...(config.barcode_alt_text ? { barcodeAltText: interpolateTemplate(config.barcode_alt_text, data) } : {}),
    hexBackgroundColor: config.colors.background,
    ...(config.colors.foreground ? { hexFontColor: config.colors.foreground } : {}),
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
