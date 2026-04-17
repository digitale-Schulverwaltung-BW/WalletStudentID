import type { ThemeConfig, ApplePassPreview, ApplePassField, AppleFieldArrays, CanonicalField, StudentFieldName, ApplePassStyle } from './types';
import { resolveFieldKey, resolveFieldLabel, resolveFieldValue, interpolateTemplate } from './types';
import { formatDateMmYyyy, formatDateDdMmYyyy } from './date-utils';

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/** Convert hex "#rrggbb" to Apple rgb() color format */
function hexToRgb(hex: string): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgb(${r}, ${g}, ${b})`;
}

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

// ---------------------------------------------------------------------------
// Renderer
// ---------------------------------------------------------------------------

/**
 * Produce an Apple pass.json preview structure from a ThemeConfig.
 *
 * - Hex colors are converted to rgb() format required by Apple PassKit.
 * - Each canonical position maps to the corresponding Apple field array.
 * - Field arrays are placed under a style-keyed property (`generic` or `storeCard`)
 *   to mirror Apple's actual pass.json structure.
 * - apple_overrides are shallow-merged onto the style-keyed object at the end.
 *   Protected fields (barcode, passTypeIdentifier, serialNumber) are stripped
 *   from overrides before merging — these are system fields and must not be
 *   overridden via theme config.
 * - Optional studentData overrides placeholder values for individual fields.
 */
export function renderApplePreview(
  config: ThemeConfig,
  studentData?: Partial<Record<StudentFieldName, string>>,
): ApplePassPreview {
  const style: ApplePassStyle = config.apple_pass_style ?? 'generic';

  // Merge studentData over PLACEHOLDER — fields not in studentData keep PLACEHOLDER value
  const data: Record<StudentFieldName, string> = { ...PLACEHOLDER, ...studentData };
  data.birthdate_de = formatDateDdMmYyyy(data.birthdate);
  data.valid_from_short = formatDateMmYyyy(data.valid_from);
  data.valid_until_short = formatDateMmYyyy(data.valid_until);

  /** Map a canonical field list to Apple field objects, omitting undefined arrays */
  function toFields(fields: CanonicalField[] | undefined): ApplePassField[] | undefined {
    if (!fields || fields.length === 0) return undefined;
    return fields.map((f, i) => ({
      key:   resolveFieldKey(f, i),
      label: resolveFieldLabel(f),
      value: resolveFieldValue(f, data),
    }));
  }

  // Build field arrays — only include keys that have values (no undefined keys)
  const fieldArrays: AppleFieldArrays = {};
  const headerFields    = toFields(config.positions.header);
  const primaryFields   = toFields(config.positions.primary);
  const secondaryFields = toFields(config.positions.secondary);
  const auxiliaryFields = toFields(config.positions.auxiliary);
  const backFields      = toFields(config.positions.back);

  if (headerFields)    fieldArrays.headerFields    = headerFields;
  // storeCard has no primary section — strip image occupies that area
  if (primaryFields && style !== 'storeCard') fieldArrays.primaryFields = primaryFields;
  if (secondaryFields) fieldArrays.secondaryFields = secondaryFields;
  if (auxiliaryFields) fieldArrays.auxiliaryFields  = auxiliaryFields;
  if (backFields)      fieldArrays.backFields       = backFields;

  const result = {
    passStyle: style,
    [style]: fieldArrays,
    backgroundColor:    hexToRgb(config.colors.background),
    foregroundColor:    hexToRgb(config.colors.foreground),
    labelColor:         hexToRgb(config.colors.label),
    ...(config.apple_logo_text ? {
      logoText: data[config.apple_logo_text.field],
    } : {}),
    passTypeIdentifier: '{{TENANT_PASS_TYPE_IDENTIFIER}}',
    serialNumber:       '00000000-0000-0000-0000-000000000000',
    barcode: {
      format:          'PKBarcodeFormatQR' as const,
      message:         'https://example.edu/verify/{{SERIAL}}',
      messageEncoding: 'iso-8859-1',
    },
    ...(config.barcode_alt_text ? { barcodeAltText: interpolateTemplate(config.barcode_alt_text, data) } : {}),
    ...(style === 'storeCard'
      ? { stripUrl: config.images?.strip }
      : { thumbnailUrl: config.images?.thumbnail }),
  } as ApplePassPreview;

  // Shallow-merge apple_overrides onto the style-keyed field arrays
  // Strip protected system fields before merging to prevent override of barcode/passTypeIdentifier/serialNumber
  if (config.apple_overrides) {
    const safeOverrides = { ...config.apple_overrides };
    delete safeOverrides['barcode'];
    delete safeOverrides['passTypeIdentifier'];
    delete safeOverrides['serialNumber'];
    Object.assign(result[style]!, safeOverrides);
  }

  return result;
}
