/**
 * Pure utility functions and types for the form-based theme editor.
 *
 * Handles serialization between ThemeConfig (canonical storage format) and
 * FormValues (what react-hook-form manages in the UI).
 *
 * Combined-field slots ({ fields: [...] }) are not editable via the form;
 * they are extracted into CombinedSlots, held separately, and re-inserted at
 * their original indices when serializing back to ThemeConfig.
 */

import type { CanonicalField, StudentFieldName, ThemeConfig, ApplePassStyle, GooglePositions } from '../../lib/preview/types';
import { APPLE_LIMITS_BY_STYLE, APPLE_SEC_AUX_COMBINED } from '../../lib/preview/types';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Sentinel value used in the field dropdown to indicate a static text slot. */
export const STATIC_TEXT_SENTINEL = '__text__' as const;

/**
 * Sentinel value used to represent a combined-field CanonicalField ({ fields: [...] })
 * in SlotValue. These slots are read-only in the form UI — they can only be created or
 * edited via the JSON tab. Preserved exactly through form round-trips.
 */
export const COMBINED_FIELD_SENTINEL = '__combined__' as const;

/** A single editable slot in the form — maps to a single-field, static-text, or combined CanonicalField. */
export interface SlotValue {
  field: StudentFieldName | typeof STATIC_TEXT_SENTINEL | typeof COMBINED_FIELD_SENTINEL;
  label: string;
  text?: string;       // Only used when field === '__text__'
  fields?: StudentFieldName[];  // Only used when field === '__combined__'
  separator?: string;  // Only used when field === '__combined__'
}

/**
 * A combined-field slot that cannot be edited via the form.
 * Stored separately with its original index so it can be re-inserted at
 * the correct position when serializing back to ThemeConfig.
 */
export interface CombinedSlotEntry {
  originalIndex: number;
  slot: Extract<CanonicalField, { fields: StudentFieldName[] }>;
}

/** The shape of state managed by react-hook-form in ThemeFormEditor. */
export interface FormValues {
  header: SlotValue[];
  primary: SlotValue[];
  secondary: SlotValue[];
  auxiliary: SlotValue[];
  back: SlotValue[];
  bgColor: string;
  fgColor: string;
  labelColor: string;
  logoUrl: string;
  heroUrl: string;
  thumbUrl: string;
  stripUrl: string;
  iconUrl: string;
  applePassStyle: ApplePassStyle;
}

export type PositionName = 'header' | 'primary' | 'secondary' | 'auxiliary' | 'back';

/**
 * Per-position store of combined-field slots extracted during themeConfigToForm.
 * Passed back to formToThemeConfig so they can be re-inserted at their original indices.
 */
export type CombinedSlots = Record<PositionName, CombinedSlotEntry[]>;

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/**
 * Get maximum editable slot counts per position for a given Apple pass style.
 * `back` is unlimited in Apple Wallet; Google Wallet maps sec/aux/back to
 * textModulesData in canonical order without a hard UI cap.
 */
export function getPositionCaps(style: ApplePassStyle): Record<PositionName, number> {
  const limits = APPLE_LIMITS_BY_STYLE[style];
  return {
    header: limits.header,
    primary: limits.primary,
    secondary: limits.secondary,
    auxiliary: limits.auxiliary,
    back: Infinity,
  };
}

/** Default caps for backward compatibility (generic style). */
export const POSITION_CAPS: Record<PositionName, number> = getPositionCaps('generic');

/** Get combined secondary+auxiliary limit for a given style. null = no combined limit. */
export function getSecAuxCombinedMax(style: ApplePassStyle): number | null {
  return APPLE_SEC_AUX_COMBINED[style];
}

/** Apple Wallet secondary + auxiliary combined field limit (generic default). */
export const SEC_AUX_COMBINED_MAX = 4;

/** Default slot inserted when the user clicks "+ Add field". */
export const DEFAULT_SLOT: SlotValue = { field: 'first_name', label: '' };

/** Ordered list of field options for dropdowns — includes static text sentinel. */
export const STUDENT_FIELD_OPTIONS: { value: StudentFieldName | typeof STATIC_TEXT_SENTINEL; label: string }[] = [
  { value: STATIC_TEXT_SENTINEL, label: '— Text —' },
  { value: 'first_name', label: 'First Name' },
  { value: 'last_name', label: 'Last Name' },
  { value: 'student_shortcode', label: 'Student Shortcode' },
  { value: 'short_id', label: 'Short ID' },
  { value: 'birthdate', label: 'Birthdate (YYYY-MM-DD)' },
  { value: 'birthdate_de', label: 'Birthdate (DD.MM.YYYY)' },
  { value: 'valid_from', label: 'Valid From' },
  { value: 'valid_until', label: 'Valid Until' },
  { value: 'valid_from_short', label: 'Valid From (MM/YYYY)' },
  { value: 'valid_until_short', label: 'Valid Until (MM/YYYY)' },
  { value: 'school_name', label: 'School Name' },
  { value: 'school_url', label: 'School URL' },
];

// ---------------------------------------------------------------------------
// Guards
// ---------------------------------------------------------------------------

/**
 * Returns true if `f` is a combined-field CanonicalField (has a `fields` array).
 * Combined fields are read-only in the form; only single-field slots are editable.
 */
export function isCombinedField(
  f: CanonicalField,
): f is Extract<CanonicalField, { fields: StudentFieldName[] }> {
  return Array.isArray((f as { fields?: unknown }).fields);
}

/** Returns true if `f` is a static-text CanonicalField (has a `text` string). */
export function isStaticTextField(
  f: CanonicalField,
): f is Extract<CanonicalField, { text: string }> {
  return 'text' in f && typeof (f as { text?: unknown }).text === 'string';
}

/**
 * Returns true iff `value` is a valid 6-digit CSS hex color string (e.g. "#1a237e").
 * Accepts both upper and lower-case hex digits. Rejects shorthand (#abc) and
 * 8-digit (#aabbccdd) strings.
 */
export function isValidHex(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value);
}

// ---------------------------------------------------------------------------
// Conversion: ThemeConfig → FormValues
// ---------------------------------------------------------------------------

const POSITIONS: PositionName[] = ['header', 'primary', 'secondary', 'auxiliary', 'back'];

/**
 * Converts a ThemeConfig into FormValues (for form initialization) and CombinedSlots
 * (for preserving combined-field entries that the form cannot edit).
 *
 * Any CanonicalField with a `fields` array is classified as combined and placed in
 * combinedSlots[pos] with its originalIndex. Single-field entries are placed in
 * formValues[pos] as SlotValue objects.
 */
export function themeConfigToForm(config: ThemeConfig): {
  formValues: FormValues;
  combinedSlots: CombinedSlots;
} {
  const formValues: FormValues = {
    header: [],
    primary: [],
    secondary: [],
    auxiliary: [],
    back: [],
    bgColor: config.colors.background,
    fgColor: config.colors.foreground,
    labelColor: config.colors.label,
    logoUrl:  config.images?.logo      ?? '',
    heroUrl:  config.images?.hero      ?? '',
    thumbUrl: config.images?.thumbnail ?? '',
    stripUrl: config.images?.strip     ?? '',
    iconUrl:  config.images?.icon      ?? '',
    applePassStyle: config.apple_pass_style ?? 'generic',
  };

  const combinedSlots: CombinedSlots = {
    header: [],
    primary: [],
    secondary: [],
    auxiliary: [],
    back: [],
  };

  for (const pos of POSITIONS) {
    const fields = config.positions[pos] ?? [];
    fields.forEach((f, i) => {
      if (isCombinedField(f)) {
        combinedSlots[pos].push({ originalIndex: i, slot: f });
      } else if (isStaticTextField(f)) {
        formValues[pos].push({ field: STATIC_TEXT_SENTINEL, label: f.label ?? '', text: f.text });
      } else {
        formValues[pos].push({ field: f.field!, label: f.label ?? '' });
      }
    });
  }

  return { formValues, combinedSlots };
}

// ---------------------------------------------------------------------------
// Conversion: FormValues → ThemeConfig
// ---------------------------------------------------------------------------

/**
 * Merges editable form slots and combined-slot entries back into a ThemeConfig.
 *
 * For each position:
 *   1. Build a sparse array large enough to hold all slots.
 *   2. Place each CombinedSlotEntry at its originalIndex.
 *   3. Fill remaining indices (in order) with editable SlotValues.
 *   4. If any combined originalIndex is >= total merged length, append at end.
 *
 * The result is spread over existingConfig so that apple_overrides,
 * google_overrides, and any other fields are preserved.
 */
export function formToThemeConfig(
  formValues: FormValues,
  combinedSlots: CombinedSlots,
  existingConfig: ThemeConfig,
): ThemeConfig {
  const positions: ThemeConfig['positions'] = {};

  for (const pos of POSITIONS) {
    // storeCard has no primary section — skip to avoid persisting stale primary fields
    if (pos === 'primary' && formValues.applePassStyle === 'storeCard') continue;

    const editableSlots = formValues[pos];
    const combined = combinedSlots[pos];

    const totalLength = editableSlots.length + combined.length;

    if (totalLength === 0) {
      // Leave position omitted (undefined) in output
      continue;
    }

    // Build the output array by interleaving editable and combined slots.
    // Combined slots go back at their originalIndex; editable slots fill the gaps.
    const output: CanonicalField[] = new Array(totalLength);

    // Place combined slots first (at their declared originalIndex, clamped to array bounds)
    const combinedSorted = [...combined].sort((a, b) => a.originalIndex - b.originalIndex);
    const usedIndices = new Set<number>();
    const deferred: CombinedSlotEntry[] = [];

    for (const entry of combinedSorted) {
      const idx = entry.originalIndex;
      if (idx < totalLength && !usedIndices.has(idx)) {
        output[idx] = entry.slot;
        usedIndices.add(idx);
      } else {
        // Index out of bounds or already taken — defer to append
        deferred.push(entry);
      }
    }

    // Fill remaining indices with editable slots in order
    let editableIdx = 0;
    for (let i = 0; i < totalLength; i++) {
      if (!usedIndices.has(i) && editableIdx < editableSlots.length) {
        const sv = editableSlots[editableIdx++];
        if (sv.field === STATIC_TEXT_SENTINEL) {
          output[i] = {
            text: sv.text ?? '',
            ...(sv.label ? { label: sv.label } : {}),
          } as CanonicalField;
        } else {
          output[i] = sv.label
            ? { field: sv.field as StudentFieldName, label: sv.label }
            : { field: sv.field as StudentFieldName };
        }
      }
    }

    // Append any deferred combined slots that couldn't fit at their originalIndex
    for (const entry of deferred) {
      output.push(entry.slot);
    }

    // Filter out any unfilled slots (shouldn't happen, but be safe)
    const finalOutput = output.filter(Boolean);
    if (finalOutput.length > 0) {
      positions[pos] = finalOutput;
    }
  }

  // Build colors
  const colors: ThemeConfig['colors'] = {
    background: formValues.bgColor,
    foreground: formValues.fgColor,
    label: formValues.labelColor,
  };

  // Build images — include only non-empty URL strings.
  const imagesObj: NonNullable<ThemeConfig['images']> = {
    ...(formValues.logoUrl  && { logo:      formValues.logoUrl  }),
    ...(formValues.heroUrl  && { hero:      formValues.heroUrl  }),
    ...(formValues.thumbUrl && { thumbnail: formValues.thumbUrl }),
    ...(formValues.stripUrl && { strip:     formValues.stripUrl }),
    ...(formValues.iconUrl  && { icon:      formValues.iconUrl  }),
  };
  const images = Object.keys(imagesObj).length > 0 ? imagesObj : undefined;

  return {
    ...existingConfig,
    apple_pass_style: formValues.applePassStyle,
    positions,
    colors,
    ...(images !== undefined ? { images } : {}),
  };
}

// ---------------------------------------------------------------------------
// Google positions helpers
// ---------------------------------------------------------------------------

/**
 * Convert a single SlotValue to a CanonicalField.
 * Used to serialize Google form state back to ThemeConfig.
 */
export function slotToCanonical(slot: SlotValue): CanonicalField {
  if (slot.field === COMBINED_FIELD_SENTINEL) {
    // Preserve combined fields exactly — round-trip lossless
    return {
      fields: slot.fields ?? [],
      ...(slot.separator ? { separator: slot.separator } : {}),
      ...(slot.label ? { label: slot.label } : {}),
    } as CanonicalField;
  }
  if (slot.field === STATIC_TEXT_SENTINEL) {
    return slot.label
      ? { text: slot.text ?? '', label: slot.label }
      : { text: slot.text ?? '' };
  }
  return slot.label
    ? { field: slot.field as StudentFieldName, label: slot.label }
    : { field: slot.field as StudentFieldName };
}

/**
 * Convert a CanonicalField to a SlotValue for the Google form.
 * Combined fields (fields[]) use COMBINED_FIELD_SENTINEL and are shown read-only.
 */
export function canonicalToSlot(f: CanonicalField): SlotValue {
  if (isCombinedField(f)) {
    return {
      field: COMBINED_FIELD_SENTINEL,
      label: f.label ?? '',
      fields: f.fields,
      ...(f.separator ? { separator: f.separator } : {}),
    };
  }
  if (isStaticTextField(f)) {
    return { field: STATIC_TEXT_SENTINEL, label: f.label ?? '', text: f.text };
  }
  return { field: f.field!, label: f.label ?? '' };
}

/**
 * Convert a ThemeConfig's google_positions into the Google form state shape.
 * Returns null for slots not configured in the theme.
 */
export function googlePositionsToForm(gp: GooglePositions | undefined): {
  gHeader:    SlotValue | null;
  gSubheader: SlotValue | null;
  gRows:      SlotValue[][];
  gDetails:   SlotValue[];
} {
  if (!gp) {
    return { gHeader: null, gSubheader: null, gRows: [], gDetails: [] };
  }
  return {
    gHeader:    gp.header    ? canonicalToSlot(gp.header)    : null,
    gSubheader: gp.subheader ? canonicalToSlot(gp.subheader) : null,
    gRows:      (gp.rows    ?? []).map(row  => row.map(canonicalToSlot)),
    gDetails:   (gp.details ?? []).map(f    => canonicalToSlot(f)),
  };
}

/**
 * Build google_positions from Google form state.
 * Returns undefined when nothing is configured (preserves absence from ThemeConfig).
 */
export function googleFormToPositions(
  gHeader:    SlotValue | null,
  gSubheader: SlotValue | null,
  gRows:      SlotValue[][],
  gDetails:   SlotValue[],
): GooglePositions | undefined {
  const hasAny = gHeader || gSubheader || gRows.length > 0 || gDetails.length > 0;
  if (!hasAny) return undefined;
  return {
    ...(gHeader    ? { header:    slotToCanonical(gHeader)    } : {}),
    ...(gSubheader ? { subheader: slotToCanonical(gSubheader) } : {}),
    ...(gRows.length    > 0 ? { rows:    gRows.map(r => r.map(slotToCanonical))  } : {}),
    ...(gDetails.length > 0 ? { details: gDetails.map(slotToCanonical)           } : {}),
  };
}
