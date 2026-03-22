import { describe, it, expect } from 'vitest';
import { validateThemeConstraints, validateThemeConfig } from './theme.service.js';
import { ValidationError } from '../lib/errors.js';
import type { ThemeConfig } from '../lib/renderers/types.js';

// ---------------------------------------------------------------------------
// Shared ThemeConfig factory for validation tests
// ---------------------------------------------------------------------------

function makeConfig(
  positionOverrides: ThemeConfig['positions'] = {},
  extraConfig: Partial<ThemeConfig> = {},
): ThemeConfig {
  return {
    positions: positionOverrides,
    colors: {
      background: '#1a237e',
      foreground: '#ffffff',
      label: '#bbdefb',
    },
    ...extraConfig,
  };
}

/** Build an array of N canonical fields using the given field name */
function fields(field: ThemeConfig['positions']['header'] extends (infer F)[] | undefined ? F : never extends { field: infer N } ? N : never, n: number) {
  // Use a simpler approach:
  return Array.from({ length: n }, () => ({ field: 'first_name' as const }));
}

// ---------------------------------------------------------------------------
// THEME-04, THEME-05: validateThemeConstraints — per-position Apple limits
// ---------------------------------------------------------------------------

describe('validateThemeConstraints — header: max 1', () => {
  it('does not throw when header has exactly 1 field', () => {
    expect(() =>
      validateThemeConstraints(makeConfig({ header: [{ field: 'first_name' }] })),
    ).not.toThrow();
  });

  it('throws APPLE_FIELD_LIMIT_EXCEEDED when header has 2 fields', () => {
    expect(() =>
      validateThemeConstraints(
        makeConfig({ header: [{ field: 'first_name' }, { field: 'last_name' }] }),
      ),
    ).toThrow(ValidationError);
  });

  it('includes APPLE_FIELD_LIMIT_EXCEEDED code in details for header', () => {
    try {
      validateThemeConstraints(
        makeConfig({ header: [{ field: 'first_name' }, { field: 'last_name' }] }),
      );
      expect.fail('Expected ValidationError');
    } catch (err) {
      expect(err).toBeInstanceOf(ValidationError);
      const ve = err as ValidationError;
      expect(ve.code).toBe('THEME_CONSTRAINT_VIOLATION');
      const detail = ve.details?.find((d) => d.code === 'APPLE_FIELD_LIMIT_EXCEEDED');
      expect(detail).toBeDefined();
      expect(detail!.field).toBe('positions.header.fields');
    }
  });
});

describe('validateThemeConstraints — primary: max 1', () => {
  it('does not throw when primary has exactly 1 field', () => {
    expect(() =>
      validateThemeConstraints(makeConfig({ primary: [{ field: 'last_name' }] })),
    ).not.toThrow();
  });

  it('throws APPLE_FIELD_LIMIT_EXCEEDED when primary has 2 fields', () => {
    try {
      validateThemeConstraints(
        makeConfig({ primary: [{ field: 'first_name' }, { field: 'last_name' }] }),
      );
      expect.fail('Expected ValidationError');
    } catch (err) {
      expect(err).toBeInstanceOf(ValidationError);
      const ve = err as ValidationError;
      const detail = ve.details?.find((d) => d.code === 'APPLE_FIELD_LIMIT_EXCEEDED');
      expect(detail).toBeDefined();
      expect(detail!.field).toBe('positions.primary.fields');
    }
  });
});

describe('validateThemeConstraints — secondary: max 2', () => {
  it('does not throw when secondary has exactly 2 fields', () => {
    expect(() =>
      validateThemeConstraints(
        makeConfig({ secondary: [{ field: 'first_name' }, { field: 'last_name' }] }),
      ),
    ).not.toThrow();
  });

  it('throws APPLE_FIELD_LIMIT_EXCEEDED when secondary has 3 fields', () => {
    try {
      validateThemeConstraints(
        makeConfig({
          secondary: [
            { field: 'first_name' },
            { field: 'last_name' },
            { field: 'birthdate' },
          ],
        }),
      );
      expect.fail('Expected ValidationError');
    } catch (err) {
      expect(err).toBeInstanceOf(ValidationError);
      const ve = err as ValidationError;
      const detail = ve.details?.find((d) => d.code === 'APPLE_FIELD_LIMIT_EXCEEDED');
      expect(detail).toBeDefined();
      expect(detail!.field).toBe('positions.secondary.fields');
    }
  });
});

describe('validateThemeConstraints — auxiliary: max 2 (generic)', () => {
  it('does not throw when auxiliary has exactly 2 fields', () => {
    expect(() =>
      validateThemeConstraints(
        makeConfig({
          auxiliary: [
            { field: 'first_name' },
            { field: 'last_name' },
          ],
        }),
      ),
    ).not.toThrow();
  });

  it('throws APPLE_FIELD_LIMIT_EXCEEDED when auxiliary has 3 fields', () => {
    try {
      validateThemeConstraints(
        makeConfig({
          auxiliary: [
            { field: 'first_name' },
            { field: 'last_name' },
            { field: 'birthdate' },
          ],
        }),
      );
      expect.fail('Expected ValidationError');
    } catch (err) {
      expect(err).toBeInstanceOf(ValidationError);
      const ve = err as ValidationError;
      const detail = ve.details?.find((d) => d.code === 'APPLE_FIELD_LIMIT_EXCEEDED');
      expect(detail).toBeDefined();
      expect(detail!.field).toBe('positions.auxiliary.fields');
    }
  });

  it('allows 4 auxiliary fields for storeCard style', () => {
    expect(() =>
      validateThemeConstraints(
        makeConfig({
          auxiliary: [
            { field: 'first_name' },
            { field: 'last_name' },
            { field: 'birthdate' },
            { field: 'valid_from' },
          ],
        }, { apple_pass_style: 'storeCard' }),
      ),
    ).not.toThrow();
  });
});

describe('validateThemeConstraints — back: unlimited', () => {
  it('does not throw when back has many fields', () => {
    expect(() =>
      validateThemeConstraints(
        makeConfig({
          back: [
            { field: 'first_name' },
            { field: 'last_name' },
            { field: 'birthdate' },
            { field: 'valid_from' },
            { field: 'valid_until' },
            { field: 'school_name' },
            { field: 'school_url' },
          ],
        }),
      ),
    ).not.toThrow();
  });
});

describe('validateThemeConstraints — combined secondary+auxiliary max 4', () => {
  it('does not throw when secondary=2 and auxiliary=2 (combined=4)', () => {
    expect(() =>
      validateThemeConstraints(
        makeConfig({
          secondary: [{ field: 'first_name' }, { field: 'last_name' }],
          auxiliary: [{ field: 'birthdate' }, { field: 'valid_from' }],
        }),
      ),
    ).not.toThrow();
  });

  it('does not throw when secondary=2 and auxiliary=3 individually within limits but combined=5', () => {
    // Combined 5 > 4: should throw APPLE_COMBINED_FIELD_LIMIT_EXCEEDED
    try {
      validateThemeConstraints(
        makeConfig({
          secondary: [{ field: 'first_name' }, { field: 'last_name' }],
          auxiliary: [{ field: 'birthdate' }, { field: 'valid_from' }, { field: 'valid_until' }],
        }),
      );
      expect.fail('Expected ValidationError');
    } catch (err) {
      expect(err).toBeInstanceOf(ValidationError);
      const ve = err as ValidationError;
      const detail = ve.details?.find((d) => d.code === 'APPLE_COMBINED_FIELD_LIMIT_EXCEEDED');
      expect(detail).toBeDefined();
      expect(detail!.field).toBe('positions.secondary+auxiliary');
    }
  });

  it('throws APPLE_COMBINED_FIELD_LIMIT_EXCEEDED when combined is 5', () => {
    try {
      validateThemeConstraints(
        makeConfig({
          secondary: [{ field: 'first_name' }, { field: 'last_name' }],
          auxiliary: [{ field: 'birthdate' }, { field: 'valid_from' }, { field: 'valid_until' }],
        }),
      );
      expect.fail('Expected ValidationError');
    } catch (err) {
      const ve = err as ValidationError;
      expect(ve.code).toBe('THEME_CONSTRAINT_VIOLATION');
      const combined = ve.details?.find((d) => d.code === 'APPLE_COMBINED_FIELD_LIMIT_EXCEEDED');
      expect(combined).toBeDefined();
    }
  });

  it('includes multiple errors in details when both per-field and combined limits are exceeded', () => {
    // secondary=3 (exceeds individual limit of 2) AND combined=6 (exceeds combined limit of 4)
    try {
      validateThemeConstraints(
        makeConfig({
          secondary: [{ field: 'first_name' }, { field: 'last_name' }, { field: 'birthdate' }],
          auxiliary: [{ field: 'valid_from' }, { field: 'valid_until' }, { field: 'school_name' }],
        }),
      );
      expect.fail('Expected ValidationError');
    } catch (err) {
      const ve = err as ValidationError;
      expect(ve.details!.length).toBeGreaterThanOrEqual(2);
      const codes = ve.details!.map((d) => d.code);
      expect(codes).toContain('APPLE_FIELD_LIMIT_EXCEEDED');
      expect(codes).toContain('APPLE_COMBINED_FIELD_LIMIT_EXCEEDED');
    }
  });
});

describe('validateThemeConstraints — ValidationError structure', () => {
  it('throws with code THEME_CONSTRAINT_VIOLATION on any violation', () => {
    try {
      validateThemeConstraints(
        makeConfig({ header: [{ field: 'first_name' }, { field: 'last_name' }] }),
      );
      expect.fail('Expected ValidationError');
    } catch (err) {
      expect((err as ValidationError).code).toBe('THEME_CONSTRAINT_VIOLATION');
    }
  });

  it('thrown error is an instance of ValidationError', () => {
    expect(() =>
      validateThemeConstraints(
        makeConfig({ header: [{ field: 'first_name' }, { field: 'last_name' }] }),
      ),
    ).toThrow(ValidationError);
  });

  it('does not throw when config has no positions', () => {
    expect(() => validateThemeConstraints(makeConfig({}))).not.toThrow();
  });

  it('does not throw when all positions are at their exact limits', () => {
    expect(() =>
      validateThemeConstraints(
        makeConfig({
          header:    [{ field: 'first_name' }],
          primary:   [{ field: 'last_name' }],
          secondary: [{ field: 'student_shortcode' }, { field: 'birthdate' }],
          auxiliary: [{ field: 'valid_from' }, { field: 'valid_until' }],
          // secondary(2)+auxiliary(2) = 4 = combined limit
        }),
      ),
    ).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// THEME-02, THEME-04: validateThemeConfig
// ---------------------------------------------------------------------------

describe('validateThemeConfig — returns { apple, google } on valid config', () => {
  it('returns an object with apple and google keys', () => {
    const result = validateThemeConfig(makeConfig({ header: [{ field: 'first_name' }] }));
    expect(result).toHaveProperty('apple');
    expect(result).toHaveProperty('google');
  });

  it('apple result contains backgroundColor in rgb() format', () => {
    const result = validateThemeConfig(makeConfig());
    expect(result.apple.backgroundColor).toBe('rgb(26, 35, 126)');
  });

  it('google result contains hexBackgroundColor in hex format', () => {
    const result = validateThemeConfig(makeConfig());
    expect(result.google.hexBackgroundColor).toBe('#1a237e');
  });

  it('google result cardTitle defaults to "Student ID"', () => {
    const result = validateThemeConfig(makeConfig());
    expect(result.google.cardTitle.defaultValue.value).toBe('Student ID');
  });

  it('returns apple result with generic field arrays for configured positions', () => {
    const result = validateThemeConfig(
      makeConfig({ primary: [{ field: 'first_name' }] }),
    );
    expect(result.apple.generic!.primaryFields).toHaveLength(1);
  });
});

describe('validateThemeConfig — delegates to validateThemeConstraints (throws on invalid)', () => {
  it('throws ValidationError when header exceeds limit', () => {
    expect(() =>
      validateThemeConfig(
        makeConfig({ header: [{ field: 'first_name' }, { field: 'last_name' }] }),
      ),
    ).toThrow(ValidationError);
  });

  it('throws with THEME_CONSTRAINT_VIOLATION code when limits exceeded', () => {
    try {
      validateThemeConfig(
        makeConfig({ primary: [{ field: 'first_name' }, { field: 'last_name' }] }),
      );
      expect.fail('Expected ValidationError');
    } catch (err) {
      expect((err as ValidationError).code).toBe('THEME_CONSTRAINT_VIOLATION');
    }
  });

  it('throws when combined secondary+auxiliary exceeds 4', () => {
    expect(() =>
      validateThemeConfig(
        makeConfig({
          secondary: [{ field: 'first_name' }, { field: 'last_name' }],
          auxiliary: [{ field: 'birthdate' }, { field: 'valid_from' }, { field: 'valid_until' }],
        }),
      ),
    ).toThrow(ValidationError);
  });
});
