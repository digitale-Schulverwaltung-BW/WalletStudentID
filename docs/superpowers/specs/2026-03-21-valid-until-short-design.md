# Computed Short Date Fields for Theme Positions

**Date:** 2026-03-21
**Goal:** Add `valid_from_short` and `valid_until_short` as selectable theme position fields that display dates in `MM/YYYY` format (e.g., `09/2026`), computed at render time from the existing `valid_from`/`valid_until` values. Fix the current Apple signer inconsistency where `valid_from`/`valid_until` are silently formatted as MM/YYYY on Apple but show raw ISO on Google and previews.

---

## 1. Problem

The SIS currently writes a short expiry like `09/2026` onto student IDs for at-a-glance readability. The WalletStudentID system has no way to display this — `valid_until` shows either a raw ISO datetime or (on Apple only) a silently-formatted MM/YYYY due to an inconsistency in the Apple signer.

## 2. Approach

Add two new computed field names to the `StudentFieldName` type: `valid_from_short` and `valid_until_short`. These are derived from the existing date values at render time — no new database columns, no API changes.

Simultaneously fix the Apple signer inconsistency: `valid_from` and `valid_until` will show raw ISO strings on all platforms. Tenants wanting MM/YYYY use the new `_short` fields.

## 3. Changes

### 3.1 Type Definitions

In `src/lib/renderers/types.ts`, add to `StudentFieldName`:

```typescript
export type StudentFieldName =
  | 'first_name'
  | 'last_name'
  | 'student_shortcode'
  | 'birthdate'
  | 'valid_from'
  | 'valid_until'
  | 'valid_from_short'    // NEW — MM/YYYY computed from valid_from
  | 'valid_until_short'   // NEW — MM/YYYY computed from valid_until
  | 'school_name'
  | 'school_url';
```

In `admin/src/lib/preview/types.ts`, apply the same change to the frontend copy of `StudentFieldName`. (The file comments say "Keep the two copies in sync on all other fields.")

### 3.2 Route Validation

In `src/routes/v1/themes.ts`, add to `FIELD_NAMES`:

```typescript
const FIELD_NAMES = [
  'first_name',
  'last_name',
  'student_shortcode',
  'birthdate',
  'valid_from',
  'valid_until',
  'valid_from_short',    // NEW
  'valid_until_short',   // NEW
  'school_name',
  'school_url',
] as const;
```

### 3.3 Admin Theme Editor

In `admin/src/components/theme-editor/theme-form-utils.ts`, add to `STUDENT_FIELD_OPTIONS`:

```typescript
{ value: 'valid_from_short', label: 'Valid From (MM/YYYY)' },
{ value: 'valid_until_short', label: 'Valid Until (MM/YYYY)' },
```

This makes the new fields selectable in the theme editor UI dropdown.

### 3.4 Apple Signer

In `src/lib/signers/apple.signer.ts`, change `buildStudentData()`:

**Before:**
```typescript
valid_from:  formatDateMmYyyy(student.valid_from),
valid_until: formatDateMmYyyy(student.valid_until),
```

**After:**
```typescript
valid_from:        student.valid_from,
valid_until:       student.valid_until,
valid_from_short:  formatDateMmYyyy(student.valid_from),
valid_until_short: formatDateMmYyyy(student.valid_until),
```

This fixes the inconsistency: `valid_from`/`valid_until` now pass through the raw ISO string on Apple (matching Google behavior). The new `_short` fields provide explicit MM/YYYY formatting.

### 3.5 Google Signer

In `src/lib/signers/google.signer.ts`, `buildTextModules()` currently uses an unsafe cast: `const data = student as unknown as Record<StudentFieldName, string>`. This won't have the computed fields.

Change to build a proper record:

```typescript
const data: Record<StudentFieldName, string> = {
  first_name:        student.first_name,
  last_name:         student.last_name,
  student_shortcode: student.student_shortcode,
  birthdate:         student.birthdate,
  valid_from:        student.valid_from,
  valid_until:       student.valid_until,
  valid_from_short:  formatDateMmYyyy(student.valid_from),
  valid_until_short: formatDateMmYyyy(student.valid_until),
  school_name:       student.school_name,
  school_url:        student.school_url,
};
```

Note: only `buildTextModules()` (secondary/auxiliary/back) uses `resolveFieldValue()`. The Google signer's `header` and `subheader` are hardcoded from specific student fields and do not use theme positions.

### 3.6 Pass Service — `buildTextModulesForPatch()`

In `src/services/pass.service.ts`, `buildTextModulesForPatch()` has the same unsafe cast as the Google signer: `const data = student as unknown as Record<StudentFieldName, string>`. Apply the same fix — build a proper data record with the computed `_short` fields.

### 3.7 Backend Preview Renderers

The backend has its own preview renderers (used by the theme validation endpoint) separate from the admin frontend:

- `src/lib/renderers/apple.renderer.ts`
- `src/lib/renderers/google.renderer.ts`

Both contain a `PLACEHOLDER: Record<StudentFieldName, string>` constant that must include the new fields. Add:

```typescript
valid_from_short:  '09/2024',
valid_until_short: '08/2025',
```

### 3.8 Admin Preview Renderers

In `admin/src/lib/preview/apple.renderer.ts` and `admin/src/lib/preview/google.renderer.ts`, update the `PLACEHOLDER` constant:

```typescript
const PLACEHOLDER: Record<StudentFieldName, string> = {
  first_name:        'Jane',
  last_name:         'Smith',
  student_shortcode: 'JS2024',
  birthdate:         '2000-01-15',
  valid_from:        '2024-09-01',
  valid_until:       '2025-08-31',
  valid_from_short:  '09/2024',    // NEW
  valid_until_short: '08/2025',    // NEW
  school_name:       'Example University',
  school_url:        'https://example.edu',
};
```

When real student data is provided, the `_short` values should be computed from `valid_from`/`valid_until` using the same `formatDateMmYyyy` logic.

### 3.9 `formatDateMmYyyy` Sharing

The function currently lives in `src/lib/signers/apple.signer.ts`. It needs to be available in:
- Apple signer (already)
- Google signer (new)
- Pass service (new)
- Admin preview renderers (new, frontend code)

**Backend:** Extract to `src/lib/date-utils.ts` and import from both signers and pass service.

**Frontend:** The admin preview renderers are in `admin/src/` (separate Vite build, cannot import from `src/`). Duplicate the function in `admin/src/lib/preview/date-utils.ts`. The function is trivial (~3 lines), so duplication is acceptable.

## 4. Breaking Change

Existing themes using `valid_from` or `valid_until` in positions will see a behavior change on Apple passes: they previously displayed `MM/YYYY` (due to the Apple signer's silent formatting) and will now display the raw ISO datetime. Tenants must update their themes to use `valid_from_short`/`valid_until_short` to restore MM/YYYY display.

This is accepted — the system has few tenants currently.

## 5. Side Effects

The new fields become valid values for `ThemeConfig.apple_logo_text.field` since it accepts `StudentFieldName`. This is an intentional expansion — a tenant could use `valid_until_short` as Apple logo text if desired.

## 6. File Changes Summary

| File | Change |
|------|--------|
| `src/lib/renderers/types.ts` | Add `valid_from_short`, `valid_until_short` to `StudentFieldName` |
| `admin/src/lib/preview/types.ts` | Same — add to frontend copy of `StudentFieldName` |
| `src/routes/v1/themes.ts` | Add both to `FIELD_NAMES` array |
| `admin/src/components/theme-editor/theme-form-utils.ts` | Add to `STUDENT_FIELD_OPTIONS` dropdown |
| `src/lib/signers/apple.signer.ts` | Fix `buildStudentData()`: raw ISO for dates, add `_short` fields |
| `src/lib/signers/google.signer.ts` | Build proper data record with `_short` fields in `buildTextModules()` |
| `src/services/pass.service.ts` | Same fix in `buildTextModulesForPatch()` |
| `src/lib/renderers/apple.renderer.ts` | Add `_short` to backend `PLACEHOLDER` |
| `src/lib/renderers/google.renderer.ts` | Add `_short` to backend `PLACEHOLDER` |
| `admin/src/lib/preview/apple.renderer.ts` | Add `_short` to frontend `PLACEHOLDER`, compute from real data |
| `admin/src/lib/preview/google.renderer.ts` | Add `_short` to frontend `PLACEHOLDER`, compute from real data |
| `src/lib/date-utils.ts` (new) | Extract `formatDateMmYyyy` for sharing between signers + pass service |
| `admin/src/lib/preview/date-utils.ts` (new) | Duplicate `formatDateMmYyyy` for frontend renderers |

**Not touched:** Database schema, API contracts, theme service validation.

## 7. Verification

1. Run existing test suite — backend and admin renderer tests will need `PLACEHOLDER` updates. Apple signer tests may need updating if they assert on `valid_from`/`valid_until` output values.
2. Create a theme with `valid_until_short` in a secondary position — verify it renders `MM/YYYY` on both Apple and Google passes and in both previews.
3. Verify `valid_until` now shows raw ISO on Apple passes (consistency fix).
4. Verify the theme editor UI dropdown includes the new field options.
