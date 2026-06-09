import type { ThemeConfig, GooglePassPreview, GooglePositions, StudentFieldName } from './types.js';
import { resolveFieldKey, resolveFieldLabel, resolveFieldValue } from './types.js';

// ---------------------------------------------------------------------------
// Internal helpers (not exported — implementation details)
// ---------------------------------------------------------------------------

/** Realistic placeholder values for preview output */
const PLACEHOLDER: Record<StudentFieldName, string> = {
  first_name:        'Jane',
  last_name:         'Smith',
  student_shortcode: 'JS2024',
  short_id:          'js24',
  birthdate:         '2000-01-15',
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
// google_positions path
// ---------------------------------------------------------------------------

function buildFromGooglePositions(gp: GooglePositions): {
  header?:         ReturnType<typeof lv>;
  subheader?:      ReturnType<typeof lv>;
  rows?:           GooglePassPreview['rows'];
  textModulesData: NonNullable<GooglePassPreview['textModulesData']>;
} {
  const textModules: NonNullable<GooglePassPreview['textModulesData']> = [];
  const rows: GooglePassPreview['rows'] = [];

  // Card-face rows → textModulesData entries with gw_r{r}_{c} IDs + rows preview array
  (gp.rows ?? []).forEach((row, r) => {
    const previewRow: Array<{ header: string; body: string }> = [];
    row.forEach((f, c) => {
      const id = `gw_r${r}_${c}`;
      const header = resolveFieldLabel(f);
      const body   = resolveFieldValue(f, PLACEHOLDER);
      textModules.push({ id, header, body });
      previewRow.push({ header, body });
    });
    rows.push(previewRow);
  });

  // Details → textModulesData with gw_d_{i} IDs
  (gp.details ?? []).forEach((f, i) => {
    textModules.push({
      id:     `gw_d_${i}`,
      header: resolveFieldLabel(f),
      body:   resolveFieldValue(f, PLACEHOLDER),
    });
  });

  return {
    header:    gp.header    ? lv(resolveFieldValue(gp.header,    PLACEHOLDER)) : undefined,
    subheader: gp.subheader ? lv(resolveFieldValue(gp.subheader, PLACEHOLDER)) : undefined,
    rows:      rows.length > 0 ? rows : undefined,
    textModulesData: textModules,
  };
}

// ---------------------------------------------------------------------------
// Renderer
// ---------------------------------------------------------------------------

/**
 * Produce a Google Wallet GenericObject preview structure from a ThemeConfig.
 *
 * When google_positions is present:
 *   google_positions.header    → .header
 *   google_positions.subheader → .subheader
 *   google_positions.rows      → preview.rows (card-face rows) + textModulesData gw_r* entries
 *   google_positions.details   → textModulesData gw_d_* entries (details section)
 *
 * Fallback (google_positions absent):
 *   positions.header[0] → .header, positions.header[1] → .subheader
 *   positions.secondary/auxiliary/back → textModulesData
 */
export function renderGooglePreview(config: ThemeConfig): GooglePassPreview {
  let headerVal:    ReturnType<typeof lv> | undefined;
  let subheaderVal: ReturnType<typeof lv> | undefined;
  let rows:         GooglePassPreview['rows'];
  let textModules:  NonNullable<GooglePassPreview['textModulesData']> = [];

  if (config.google_positions) {
    const built = buildFromGooglePositions(config.google_positions);
    headerVal    = built.header;
    subheaderVal = built.subheader;
    rows         = built.rows;
    textModules  = built.textModulesData;
  } else {
    // Fallback: derive from shared positions
    headerVal    = config.positions.header?.[0]
      ? lv(resolveFieldValue(config.positions.header[0], PLACEHOLDER))
      : undefined;
    subheaderVal = config.positions.header?.[1]
      ? lv(resolveFieldValue(config.positions.header[1], PLACEHOLDER))
      : undefined;

    (config.positions.secondary ?? []).forEach((f, i) => {
      textModules.push({ id: resolveFieldKey(f, i, 'secondary'), header: resolveFieldLabel(f), body: resolveFieldValue(f, PLACEHOLDER) });
    });
    (config.positions.auxiliary ?? []).forEach((f, i) => {
      textModules.push({ id: resolveFieldKey(f, i, 'auxiliary'), header: resolveFieldLabel(f), body: resolveFieldValue(f, PLACEHOLDER) });
    });
    (config.positions.back ?? []).forEach((f, i) => {
      textModules.push({ id: `back_${resolveFieldKey(f, i, 'back')}`, header: resolveFieldLabel(f), body: resolveFieldValue(f, PLACEHOLDER) });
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
    cardTitle: lv(config.card_title ?? 'Student ID'),
    header:    headerVal,
    subheader: subheaderVal,
    ...(rows ? { rows } : {}),
    textModulesData: textModules.length > 0 ? textModules : undefined,
    barcode:         { type: 'QR_CODE', value: 'https://example.edu/verify/{{SERIAL}}' },
    hexBackgroundColor: config.colors.background,
  };

  if (logo)      result.logo      = logo;
  if (heroImage) result.heroImage = heroImage;

  if (config.google_overrides) {
    Object.assign(result, config.google_overrides);
  }

  return result;
}
