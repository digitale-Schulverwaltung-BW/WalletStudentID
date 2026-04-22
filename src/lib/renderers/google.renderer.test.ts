import { describe, it, expect } from 'vitest';
import { renderGooglePreview } from './google.renderer.js';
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
// THEME-03, THEME-07: renderGooglePreview
// ---------------------------------------------------------------------------

describe('renderGooglePreview — cardTitle from config.card_title', () => {
  it('defaults cardTitle to "Student ID" when card_title is absent', () => {
    const result = renderGooglePreview(makeConfig());
    expect(result.cardTitle).toEqual({
      defaultValue: { language: 'en', value: 'Student ID' },
    });
  });

  it('uses card_title from theme config when provided', () => {
    const result = renderGooglePreview(makeConfig({ card_title: 'Teacher Pass' }));
    expect(result.cardTitle.defaultValue.value).toBe('Teacher Pass');
  });

  it('does not use any position field value for cardTitle', () => {
    const result = renderGooglePreview(
      makeConfig({ positions: { header: [{ field: 'school_name' }] } }),
    );
    expect(result.cardTitle.defaultValue.value).toBe('Student ID');
  });
});

describe('renderGooglePreview — header from positions.header[0]', () => {
  it('sets header from positions.header[0] placeholder value', () => {
    const result = renderGooglePreview(
      makeConfig({ positions: { header: [{ field: 'first_name' }] } }),
    );
    expect(result.header).toEqual({
      defaultValue: { language: 'en', value: 'Jane' },
    });
  });

  it('omits header when positions.header is absent', () => {
    const result = renderGooglePreview(makeConfig({ positions: {} }));
    expect(result.header).toBeUndefined();
  });

  it('uses only the first element of positions.header', () => {
    const result = renderGooglePreview(
      makeConfig({
        positions: {
          header: [
            { field: 'first_name' },
            { field: 'last_name' },
          ],
        },
      }),
    );
    // Only first_name → 'Jane' should be used
    expect(result.header!.defaultValue.value).toBe('Jane');
  });
});

describe('renderGooglePreview — subheader from positions.header[1]', () => {
  it('sets subheader from positions.header[1] placeholder value', () => {
    const result = renderGooglePreview(
      makeConfig({ positions: { header: [{ field: 'first_name' }, { field: 'last_name' }] } }),
    );
    expect(result.subheader).toEqual({
      defaultValue: { language: 'en', value: 'Smith' },
    });
  });

  it('omits subheader when positions.header has only one entry', () => {
    const result = renderGooglePreview(
      makeConfig({ positions: { header: [{ field: 'first_name' }] } }),
    );
    expect(result.subheader).toBeUndefined();
  });

  it('omits subheader when positions.header is absent', () => {
    const result = renderGooglePreview(makeConfig({ positions: {} }));
    expect(result.subheader).toBeUndefined();
  });
});

describe('renderGooglePreview — hexBackgroundColor is hex (no conversion)', () => {
  it('passes background color as-is without converting to rgb()', () => {
    const result = renderGooglePreview(makeConfig());
    expect(result.hexBackgroundColor).toBe('#1a237e');
  });

  it('does not produce rgb() format in hexBackgroundColor', () => {
    const result = renderGooglePreview(
      makeConfig({ colors: { background: '#ff0000', foreground: '#ffffff', label: '#000000' } }),
    );
    expect(result.hexBackgroundColor).toBe('#ff0000');
    expect(result.hexBackgroundColor).not.toMatch(/^rgb\(/);
  });
});

describe('renderGooglePreview — textModulesData order: secondary → auxiliary → back', () => {
  it('places secondary fields before auxiliary fields', () => {
    const result = renderGooglePreview(
      makeConfig({
        positions: {
          secondary: [{ field: 'first_name' }],
          auxiliary: [{ field: 'last_name' }],
        },
      }),
    );
    expect(result.textModulesData).toHaveLength(2);
    expect(result.textModulesData![0].id).toBe('first_name');
    expect(result.textModulesData![1].id).toBe('last_name');
  });

  it('places auxiliary fields before back fields', () => {
    const result = renderGooglePreview(
      makeConfig({
        positions: {
          auxiliary: [{ field: 'student_shortcode' }],
          back: [{ field: 'school_url' }],
        },
      }),
    );
    expect(result.textModulesData).toHaveLength(2);
    expect(result.textModulesData![0].id).toBe('student_shortcode');
    expect(result.textModulesData![1].id).toBe('back_school_url');
  });

  it('builds canonical order secondary → auxiliary → back when all present', () => {
    const result = renderGooglePreview(
      makeConfig({
        positions: {
          secondary: [{ field: 'first_name' }, { field: 'last_name' }],
          auxiliary: [{ field: 'birthdate' }],
          back: [{ field: 'school_name' }],
        },
      }),
    );
    const ids = result.textModulesData!.map((m) => m.id);
    expect(ids).toEqual(['first_name', 'last_name', 'birthdate', 'back_school_name']);
  });

  it('prefixes back field ids with "back_"', () => {
    const result = renderGooglePreview(
      makeConfig({ positions: { back: [{ field: 'valid_until' }] } }),
    );
    expect(result.textModulesData![0].id).toBe('back_valid_until');
  });

  it('uses field name as id for secondary and auxiliary (not prefixed)', () => {
    const result = renderGooglePreview(
      makeConfig({
        positions: {
          secondary: [{ field: 'student_shortcode' }],
          auxiliary: [{ field: 'valid_from' }],
        },
      }),
    );
    expect(result.textModulesData![0].id).toBe('student_shortcode');
    expect(result.textModulesData![1].id).toBe('valid_from');
  });
});

describe('renderGooglePreview — textModulesData omitted when empty', () => {
  it('sets textModulesData to undefined when no secondary/auxiliary/back fields', () => {
    const result = renderGooglePreview(
      makeConfig({ positions: { header: [{ field: 'first_name' }], primary: [{ field: 'last_name' }] } }),
    );
    expect(result.textModulesData).toBeUndefined();
  });

  it('does not include textModulesData key with empty array', () => {
    const result = renderGooglePreview(makeConfig({ positions: {} }));
    // Must be undefined, not []
    expect(result.textModulesData).toBeUndefined();
  });
});

describe('renderGooglePreview — textModulesData field shape', () => {
  it('includes id, header, and body for each module', () => {
    const result = renderGooglePreview(
      makeConfig({ positions: { secondary: [{ field: 'school_name', label: 'School' }] } }),
    );
    expect(result.textModulesData![0]).toEqual({
      id: 'school_name',
      header: 'School',
      body: 'Example University',
    });
  });

  it('uses humanize() as header when label is absent', () => {
    const result = renderGooglePreview(
      makeConfig({ positions: { secondary: [{ field: 'valid_from' }] } }),
    );
    expect(result.textModulesData![0].header).toBe('Valid From');
  });
});

describe('renderGooglePreview — google_overrides shallow-merged', () => {
  it('merges google_overrides onto the result object', () => {
    const result = renderGooglePreview(
      makeConfig({ google_overrides: { state: 'INACTIVE' as const } }),
    );
    // shallow merge: override wins
    expect((result as unknown as Record<string, unknown>)['state']).toBe('INACTIVE');
  });

  it('allows adding arbitrary keys via google_overrides', () => {
    const result = renderGooglePreview(
      makeConfig({ google_overrides: { customField: 'customValue' } }),
    );
    expect((result as unknown as Record<string, unknown>)['customField']).toBe('customValue');
  });

  it('does not error when google_overrides is absent', () => {
    expect(() => renderGooglePreview(makeConfig())).not.toThrow();
  });
});

describe('renderGooglePreview — image fields', () => {
  it('maps images.icon to logo with correct sourceUri', () => {
    const result = renderGooglePreview(
      makeConfig({ images: { icon: 'https://example.edu/icon.png' } }),
    );
    expect(result.logo).toEqual({
      sourceUri: { uri: 'https://example.edu/icon.png' },
      contentDescription: { defaultValue: { language: 'en', value: 'Logo' } },
    });
  });

  it('maps images.hero to heroImage with correct sourceUri', () => {
    const result = renderGooglePreview(
      makeConfig({ images: { hero: 'https://example.edu/hero.png' } }),
    );
    expect(result.heroImage).toEqual({
      sourceUri: { uri: 'https://example.edu/hero.png' },
      contentDescription: { defaultValue: { language: 'en', value: 'Card Image' } },
    });
  });

  it('omits logo when images.icon is absent', () => {
    const result = renderGooglePreview(makeConfig({ images: {} }));
    expect(result.logo).toBeUndefined();
  });

  it('omits heroImage when images.hero is absent', () => {
    const result = renderGooglePreview(makeConfig({ images: {} }));
    expect(result.heroImage).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// THEME-08: Both renderers accept same ThemeConfig — no platform bleed
// ---------------------------------------------------------------------------

describe('renderGooglePreview — composite fields', () => {
  it('renders composite textModule with joined value and auto label', () => {
    const result = renderGooglePreview(
      makeConfig({ positions: { secondary: [{ fields: ['first_name', 'last_name'] }] } }),
    );
    expect(result.textModulesData![0]).toEqual({
      id:     'first_name_last_name',
      header: 'First Name & Last Name',
      body:   'Jane Smith',
    });
  });

  it('uses custom separator for composite field value', () => {
    const result = renderGooglePreview(
      makeConfig({ positions: { secondary: [{ fields: ['first_name', 'last_name'], separator: ', ' }] } }),
    );
    expect(result.textModulesData![0].body).toBe('Jane, Smith');
  });

  it('uses explicit label for composite field', () => {
    const result = renderGooglePreview(
      makeConfig({ positions: { secondary: [{ fields: ['first_name', 'last_name'], label: 'Full Name' }] } }),
    );
    expect(result.textModulesData![0].header).toBe('Full Name');
  });

  it('prefixes composite back field id with back_', () => {
    const result = renderGooglePreview(
      makeConfig({ positions: { back: [{ fields: ['valid_from', 'valid_until'] }] } }),
    );
    expect(result.textModulesData![0].id).toBe('back_valid_from_valid_until');
  });

  it('sets header from composite positions.header[0]', () => {
    const result = renderGooglePreview(
      makeConfig({ positions: { header: [{ fields: ['first_name', 'last_name'] }] } }),
    );
    expect(result.header!.defaultValue.value).toBe('Jane Smith');
  });

  it('sets subheader from composite positions.header[1]', () => {
    const result = renderGooglePreview(
      makeConfig({ positions: { header: [{ field: 'first_name' }, { fields: ['school_name', 'student_shortcode'], separator: ' — ' }] } }),
    );
    expect(result.subheader!.defaultValue.value).toBe('Example University — JS2024');
  });
});

describe('renderGooglePreview — no platform bleed from Apple fields', () => {
  it('accepts a config with apple_overrides and ignores them without error', () => {
    const result = renderGooglePreview(
      makeConfig({ apple_overrides: { transitType: 'PKTransitTypeGeneric' } }),
    );
    expect(result).not.toHaveProperty('transitType');
    expect(result).not.toHaveProperty('apple_overrides');
  });

  it('does not produce rgb() color strings — hex is passed directly', () => {
    const result = renderGooglePreview(
      makeConfig({ colors: { background: '#abcdef', foreground: '#ffffff', label: '#000000' } }),
    );
    expect(result.hexBackgroundColor).toBe('#abcdef');
    expect(result.hexBackgroundColor).not.toMatch(/rgb/);
  });
});
