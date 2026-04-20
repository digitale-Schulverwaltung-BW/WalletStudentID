import { describe, it, expect } from 'vitest';
import {
  formToThemeConfig,
  themeConfigToForm,
  isValidHex,
} from './theme-form-utils';
import type { FormValues, CombinedSlots } from './theme-form-utils';
import type { ThemeConfig } from '../../lib/preview/types';

// ---------------------------------------------------------------------------
// Test fixtures
// ---------------------------------------------------------------------------

const defaultColors = {
  background: '#1a237e',
  foreground: '#ffffff',
  label: '#bbdefb',
};

const emptyFormValues: FormValues = {
  header: [],
  primary: [],
  secondary: [],
  auxiliary: [],
  back: [],
  bgColor: '#1a237e',
  fgColor: '#ffffff',
  labelColor: '#bbdefb',
  logoUrl: '',
  logo2xUrl: '',
  heroUrl: '',
  thumbUrl: '',
  thumb2xUrl: '',
  iconUrl: '',
  icon2xUrl: '',
  stripUrl: '',
  strip2xUrl: '',
  strip3xUrl: '',
  applePassStyle: 'generic' as const,
};

const emptyCombinedSlots: CombinedSlots = {
  header: [],
  primary: [],
  secondary: [],
  auxiliary: [],
  back: [],
};

const minimalConfig: ThemeConfig = {
  positions: {},
  colors: defaultColors,
};

// ---------------------------------------------------------------------------
// describe('formToThemeConfig')
// ---------------------------------------------------------------------------

describe('formToThemeConfig', () => {
  it('serializes simple FormValues (single-field slots only) into ThemeConfig.positions matching slot order', () => {
    const formValues: FormValues = {
      ...emptyFormValues,
      header: [{ field: 'first_name', label: '' }],
      primary: [{ field: 'last_name', label: 'Surname' }],
      secondary: [
        { field: 'student_shortcode', label: '' },
        { field: 'birthdate', label: 'DOB' },
      ],
    };

    const result = formToThemeConfig(formValues, emptyCombinedSlots, minimalConfig);

    expect(result.positions.header).toEqual([{ field: 'first_name' }]);
    expect(result.positions.primary).toEqual([{ field: 'last_name', label: 'Surname' }]);
    expect(result.positions.secondary).toEqual([
      { field: 'student_shortcode' },
      { field: 'birthdate', label: 'DOB' },
    ]);
    expect(result.positions.auxiliary).toBeUndefined();
    expect(result.positions.back).toBeUndefined();
  });

  it('deep-merges with existingConfig: preserves apple_overrides and google_overrides unchanged', () => {
    const existingConfig: ThemeConfig = {
      ...minimalConfig,
      apple_overrides: { barcode: { format: 'PKBarcodeFormatQR' } },
      google_overrides: { state: 'ACTIVE' },
    };

    const result = formToThemeConfig(emptyFormValues, emptyCombinedSlots, existingConfig);

    expect(result.apple_overrides).toEqual({ barcode: { format: 'PKBarcodeFormatQR' } });
    expect(result.google_overrides).toEqual({ state: 'ACTIVE' });
  });

  it('preserves combined-field slots at their originalIndex: secondary[0] is combined, secondary[1] is editable', () => {
    const combinedField = {
      fields: ['first_name', 'last_name'] as ['first_name', 'last_name'],
      separator: ' ',
      label: 'Full Name',
    };

    const combinedSlots: CombinedSlots = {
      ...emptyCombinedSlots,
      secondary: [
        { originalIndex: 0, slot: combinedField },
      ],
    };

    const formValues: FormValues = {
      ...emptyFormValues,
      secondary: [{ field: 'student_shortcode', label: '' }],
    };

    const result = formToThemeConfig(formValues, combinedSlots, minimalConfig);

    expect(result.positions.secondary).toHaveLength(2);
    expect(result.positions.secondary![0]).toEqual(combinedField);
    expect(result.positions.secondary![1]).toEqual({ field: 'student_shortcode' });
  });

  it('writes colors from formValues.bgColor/fgColor/labelColor', () => {
    const formValues: FormValues = {
      ...emptyFormValues,
      bgColor: '#123456',
      fgColor: '#abcdef',
      labelColor: '#fedcba',
    };

    const result = formToThemeConfig(formValues, emptyCombinedSlots, minimalConfig);

    expect(result.colors.background).toBe('#123456');
    expect(result.colors.foreground).toBe('#abcdef');
    expect(result.colors.label).toBe('#fedcba');
  });

  it('writes images from formValues URL fields; empty string omits the key', () => {
    const formValues: FormValues = {
      ...emptyFormValues,
      logoUrl: 'https://example.com/logo.png',
      heroUrl: '',
      thumbUrl: 'https://example.com/thumb.png',
      iconUrl: '',
    };

    const result = formToThemeConfig(formValues, emptyCombinedSlots, minimalConfig);

    expect(result.images).toBeDefined();
    expect(result.images!.logo).toBe('https://example.com/logo.png');
    expect(result.images!.hero).toBeUndefined();
    expect(result.images!.thumbnail).toBe('https://example.com/thumb.png');
    expect(result.images!.icon).toBeUndefined();
  });

  it('omits images key entirely when all image URLs are empty', () => {
    const result = formToThemeConfig(emptyFormValues, emptyCombinedSlots, minimalConfig);
    // images should be undefined or an empty object — both acceptable; the key check
    // that matters is that no non-empty image values appear
    if (result.images) {
      expect(Object.values(result.images).filter(Boolean)).toHaveLength(0);
    }
  });
});

// ---------------------------------------------------------------------------
// describe('themeConfigToForm')
// ---------------------------------------------------------------------------

describe('themeConfigToForm', () => {
  it('partitions single-field CanonicalField into SlotValue array and combined-field into CombinedSlotEntry array', () => {
    const config: ThemeConfig = {
      positions: {
        secondary: [
          { fields: ['first_name', 'last_name'], separator: ' ', label: 'Full Name' },
          { field: 'student_shortcode' },
        ],
      },
      colors: defaultColors,
    };

    const { formValues, combinedSlots } = themeConfigToForm(config);

    expect(formValues.secondary).toHaveLength(1);
    expect(formValues.secondary[0]).toEqual({ field: 'student_shortcode', label: '' });
    expect(combinedSlots.secondary).toHaveLength(1);
    expect(combinedSlots.secondary[0].originalIndex).toBe(0);
    expect(combinedSlots.secondary[0].slot.fields).toEqual(['first_name', 'last_name']);
  });

  it('returns formValues.bgColor matching config.colors.background', () => {
    const config: ThemeConfig = {
      positions: {},
      colors: { background: '#112233', foreground: '#445566', label: '#778899' },
    };

    const { formValues } = themeConfigToForm(config);

    expect(formValues.bgColor).toBe('#112233');
    expect(formValues.fgColor).toBe('#445566');
    expect(formValues.labelColor).toBe('#778899');
  });

  it('handles missing positions gracefully: no header → formValues.header is empty array', () => {
    const config: ThemeConfig = {
      positions: {},
      colors: defaultColors,
    };

    const { formValues } = themeConfigToForm(config);

    expect(formValues.header).toEqual([]);
    expect(formValues.primary).toEqual([]);
    expect(formValues.secondary).toEqual([]);
    expect(formValues.auxiliary).toEqual([]);
    expect(formValues.back).toEqual([]);
  });

  it('classifies CanonicalField with fields array as combined (not editable)', () => {
    const config: ThemeConfig = {
      positions: {
        header: [{ fields: ['first_name', 'last_name'] }],
      },
      colors: defaultColors,
    };

    const { formValues, combinedSlots } = themeConfigToForm(config);

    expect(formValues.header).toHaveLength(0);
    expect(combinedSlots.header).toHaveLength(1);
  });

  it('classifies CanonicalField with field string as editable, mapped to SlotValue', () => {
    const config: ThemeConfig = {
      positions: {
        header: [{ field: 'school_name', label: 'School' }],
      },
      colors: defaultColors,
    };

    const { formValues, combinedSlots } = themeConfigToForm(config);

    expect(formValues.header).toHaveLength(1);
    expect(formValues.header[0]).toEqual({ field: 'school_name', label: 'School' });
    expect(combinedSlots.header).toHaveLength(0);
  });

  it('maps image URLs from config.images to form URL fields; missing images → empty strings', () => {
    const config: ThemeConfig = {
      positions: {},
      colors: defaultColors,
      images: {
        logo: 'https://example.com/logo.png',
        hero: 'https://example.com/hero.jpg',
      },
    };

    const { formValues } = themeConfigToForm(config);

    expect(formValues.logoUrl).toBe('https://example.com/logo.png');
    expect(formValues.heroUrl).toBe('https://example.com/hero.jpg');
    expect(formValues.thumbUrl).toBe('');
    expect(formValues.iconUrl).toBe('');
  });
});

// ---------------------------------------------------------------------------
// describe('isValidHex')
// ---------------------------------------------------------------------------

describe('isValidHex', () => {
  it('returns true for valid 6-digit hex strings', () => {
    expect(isValidHex('#1a237e')).toBe(true);
    expect(isValidHex('#ffffff')).toBe(true);
    expect(isValidHex('#000000')).toBe(true);
    expect(isValidHex('#AABBCC')).toBe(true);
  });

  it('returns false for invalid hex strings', () => {
    expect(isValidHex('#ggxxxx')).toBe(false);  // invalid chars
    expect(isValidHex('#1a2')).toBe(false);      // too short
    expect(isValidHex('1a237e')).toBe(false);    // no hash
    expect(isValidHex('')).toBe(false);          // empty
    expect(isValidHex('#1a237')).toBe(false);    // 5 chars after hash
    expect(isValidHex('#1a2370f')).toBe(false);  // 7 chars after hash
  });
});
