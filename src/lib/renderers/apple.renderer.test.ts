import { describe, it, expect } from 'vitest';
import { renderApplePreview } from './apple.renderer.js';
import type { ThemeConfig } from './types.js';

// ---------------------------------------------------------------------------
// Shared minimal ThemeConfig factory
// ---------------------------------------------------------------------------

function makeConfig(overrides: Partial<ThemeConfig> = {}): ThemeConfig {
  return {
    positions: {},
    colors: {
      background: '#1a237e',
      foreground: '#ffffff',
      label: '#bbdefb',
    },
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// THEME-03, THEME-06: renderApplePreview
// ---------------------------------------------------------------------------

describe('renderApplePreview — hex→rgb conversion', () => {
  it('converts background color from hex to rgb()', () => {
    const result = renderApplePreview(makeConfig());
    expect(result.backgroundColor).toBe('rgb(26, 35, 126)');
  });

  it('converts foreground color from hex to rgb()', () => {
    const result = renderApplePreview(makeConfig());
    expect(result.foregroundColor).toBe('rgb(255, 255, 255)');
  });

  it('converts label color from hex to rgb()', () => {
    const result = renderApplePreview(makeConfig());
    expect(result.labelColor).toBe('rgb(187, 222, 251)');
  });

  it('handles all-zero hex (#000000) correctly', () => {
    const result = renderApplePreview(
      makeConfig({ colors: { background: '#000000', foreground: '#000000', label: '#000000' } }),
    );
    expect(result.backgroundColor).toBe('rgb(0, 0, 0)');
  });

  it('handles full-white hex (#ffffff) correctly', () => {
    const result = renderApplePreview(
      makeConfig({ colors: { background: '#ffffff', foreground: '#ffffff', label: '#ffffff' } }),
    );
    expect(result.backgroundColor).toBe('rgb(255, 255, 255)');
  });
});

describe('renderApplePreview — canonical field mapping to ApplePassField', () => {
  it('maps positions.header to headerFields with key, label, value', () => {
    const result = renderApplePreview(
      makeConfig({ positions: { header: [{ field: 'first_name', label: 'Given Name' }] } }),
    );
    expect(result.generic!.headerFields).toEqual([
      { key: 'first_name', label: 'Given Name', value: 'Jane' },
    ]);
  });

  it('maps positions.primary to primaryFields', () => {
    const result = renderApplePreview(
      makeConfig({ positions: { primary: [{ field: 'last_name' }] } }),
    );
    expect(result.generic!.primaryFields).toEqual([
      { key: 'last_name', label: 'Last Name', value: 'Smith' },
    ]);
  });

  it('maps positions.secondary to secondaryFields', () => {
    const result = renderApplePreview(
      makeConfig({
        positions: {
          secondary: [
            { field: 'student_shortcode' },
            { field: 'school_name' },
          ],
        },
      }),
    );
    expect(result.generic!.secondaryFields).toHaveLength(2);
    expect(result.generic!.secondaryFields![0]).toMatchObject({ key: 'student_shortcode', value: 'JS2024' });
    expect(result.generic!.secondaryFields![1]).toMatchObject({ key: 'school_name', value: 'Example University' });
  });

  it('maps positions.auxiliary to auxiliaryFields', () => {
    const result = renderApplePreview(
      makeConfig({ positions: { auxiliary: [{ field: 'valid_until', label: 'Expires' }] } }),
    );
    expect(result.generic!.auxiliaryFields).toEqual([
      { key: 'valid_until', label: 'Expires', value: '2025-08-31' },
    ]);
  });

  it('maps positions.back to backFields', () => {
    const result = renderApplePreview(
      makeConfig({ positions: { back: [{ field: 'school_url' }] } }),
    );
    expect(result.generic!.backFields).toEqual([
      { key: 'school_url', label: 'School Url', value: 'https://example.edu' },
    ]);
  });
});

describe('renderApplePreview — label fallback to humanize()', () => {
  it('uses humanize(field) as label when field.label is absent', () => {
    const result = renderApplePreview(
      makeConfig({ positions: { primary: [{ field: 'first_name' }] } }),
    );
    expect(result.generic!.primaryFields![0].label).toBe('First Name');
  });

  it('uses humanize() for multi-word fields like student_shortcode', () => {
    const result = renderApplePreview(
      makeConfig({ positions: { primary: [{ field: 'student_shortcode' }] } }),
    );
    expect(result.generic!.primaryFields![0].label).toBe('Student Shortcode');
  });

  it('uses explicit label override when provided', () => {
    const result = renderApplePreview(
      makeConfig({ positions: { primary: [{ field: 'first_name', label: 'Custom Label' }] } }),
    );
    expect(result.generic!.primaryFields![0].label).toBe('Custom Label');
  });
});

describe('renderApplePreview — omit undefined keys', () => {
  it('does not include headerFields key when positions.header is absent', () => {
    const result = renderApplePreview(makeConfig({ positions: {} }));
    expect(result.generic!).not.toHaveProperty('headerFields');
  });

  it('does not include secondaryFields key when positions.secondary is absent', () => {
    const result = renderApplePreview(makeConfig({ positions: {} }));
    expect(result.generic!).not.toHaveProperty('secondaryFields');
  });

  it('does not include backFields key when positions.back is an empty array', () => {
    const result = renderApplePreview(makeConfig({ positions: { back: [] } }));
    expect(result.generic!).not.toHaveProperty('backFields');
  });
});

describe('renderApplePreview — protected field stripping from apple_overrides', () => {
  it('strips barcode from apple_overrides before merging', () => {
    const result = renderApplePreview(
      makeConfig({
        apple_overrides: {
          barcode: { format: 'PKBarcodeFormatPDF417', message: 'evil' },
        },
      }),
    );
    // The top-level barcode must remain the system default, not overridden
    expect(result.barcode.format).toBe('PKBarcodeFormatQR');
    // barcode should NOT appear on result.generic
    expect(result.generic!).not.toHaveProperty('barcode');
  });

  it('strips passTypeIdentifier from apple_overrides before merging onto generic', () => {
    const result = renderApplePreview(
      makeConfig({
        apple_overrides: { passTypeIdentifier: 'pass.evil.override' },
      }),
    );
    expect(result.passTypeIdentifier).toBe('{{TENANT_PASS_TYPE_IDENTIFIER}}');
    expect(result.generic!).not.toHaveProperty('passTypeIdentifier');
  });

  it('strips serialNumber from apple_overrides before merging onto generic', () => {
    const result = renderApplePreview(
      makeConfig({
        apple_overrides: { serialNumber: 'evil-serial' },
      }),
    );
    expect(result.serialNumber).toBe('00000000-0000-0000-0000-000000000000');
    expect(result.generic!).not.toHaveProperty('serialNumber');
  });
});

describe('renderApplePreview — apple_overrides merged onto generic', () => {
  it('merges non-protected override keys onto result.generic', () => {
    const result = renderApplePreview(
      makeConfig({
        apple_overrides: { transitType: 'PKTransitTypeGeneric' },
      }),
    );
    expect((result.generic! as Record<string, unknown>)['transitType']).toBe('PKTransitTypeGeneric');
  });

  it('does not mutate result when apple_overrides is absent', () => {
    const result = renderApplePreview(makeConfig());
    expect(result.generic!).toEqual({});
  });
});

describe('renderApplePreview — system constant fields', () => {
  it('always sets passTypeIdentifier to the system placeholder', () => {
    const result = renderApplePreview(makeConfig());
    expect(result.passTypeIdentifier).toBe('{{TENANT_PASS_TYPE_IDENTIFIER}}');
  });

  it('always sets serialNumber to the zero UUID placeholder', () => {
    const result = renderApplePreview(makeConfig());
    expect(result.serialNumber).toBe('00000000-0000-0000-0000-000000000000');
  });

  it('always sets barcode format to PKBarcodeFormatQR', () => {
    const result = renderApplePreview(makeConfig());
    expect(result.barcode.format).toBe('PKBarcodeFormatQR');
  });
});

// ---------------------------------------------------------------------------
// THEME-08: Both renderers accept the same ThemeConfig — no platform bleed
// ---------------------------------------------------------------------------

describe('renderApplePreview — composite fields', () => {
  it('joins multiple fields with space separator by default', () => {
    const result = renderApplePreview(
      makeConfig({ positions: { primary: [{ fields: ['first_name', 'last_name'] }] } }),
    );
    expect(result.generic!.primaryFields![0]).toEqual({
      key:   'first_name_last_name',
      label: 'First Name & Last Name',
      value: 'Jane Smith',
    });
  });

  it('uses custom separator when provided', () => {
    const result = renderApplePreview(
      makeConfig({ positions: { primary: [{ fields: ['first_name', 'last_name'], separator: ', ' }] } }),
    );
    expect(result.generic!.primaryFields![0].value).toBe('Jane, Smith');
  });

  it('uses explicit label when provided', () => {
    const result = renderApplePreview(
      makeConfig({ positions: { primary: [{ fields: ['first_name', 'last_name'], label: 'Full Name' }] } }),
    );
    expect(result.generic!.primaryFields![0].label).toBe('Full Name');
  });

  it('uses joined field names as key', () => {
    const result = renderApplePreview(
      makeConfig({ positions: { secondary: [{ fields: ['valid_from', 'valid_until'] }] } }),
    );
    expect(result.generic!.secondaryFields![0].key).toBe('valid_from_valid_until');
  });

  it('can mix single and composite fields in the same position', () => {
    const result = renderApplePreview(
      makeConfig({
        positions: {
          secondary: [
            { fields: ['first_name', 'last_name'] },
            { field: 'student_shortcode' },
          ],
        },
      }),
    );
    expect(result.generic!.secondaryFields![0].key).toBe('first_name_last_name');
    expect(result.generic!.secondaryFields![1].key).toBe('student_shortcode');
  });
});

describe('renderApplePreview — no platform bleed from Google fields', () => {
  it('accepts a config with google_overrides and ignores them without error', () => {
    const result = renderApplePreview(
      makeConfig({ google_overrides: { someGoogleField: 'value' } }),
    );
    // google_overrides should not appear in the apple output
    expect(result).not.toHaveProperty('someGoogleField');
    expect(result.generic!).not.toHaveProperty('someGoogleField');
  });

  it('accepts a config with images.hero (Google-only) without error', () => {
    const result = renderApplePreview(
      makeConfig({ images: { hero: 'https://example.edu/hero.png' } }),
    );
    // Hero is Google-only; Apple renderer should simply not include it
    expect(result).not.toHaveProperty('heroImage');
  });
});
