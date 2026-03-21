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

### 3.1 Type Definition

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

### 3.3 Apple Signer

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

### 3.4 Google Signer

In `src/lib/signers/google.signer.ts`, change `buildTextModules()` to build a proper `Record<StudentFieldName, string>` data record (instead of the current raw cast) that includes the computed fields:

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

The `formatDateMmYyyy` function (already in the Apple signer) should be extracted to a shared location or duplicated in the Google signer.

### 3.5 Admin Preview Renderers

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

When real student data is provided, the `_short` values should be computed from `valid_from`/`valid_until` using the same `formatDateMmYyyy` logic. This function needs to be available in the admin frontend — either extracted to a shared utility or inlined.

### 3.6 `formatDateMmYyyy` Sharing

The function currently lives in `src/lib/signers/apple.signer.ts`. It needs to be available in:
- Apple signer (already)
- Google signer (new)
- Admin preview renderers (new, frontend code)

Options:
- **Backend:** Extract to a shared util like `src/lib/date-utils.ts` and import from both signers.
- **Frontend:** The admin preview renderers are in `admin/src/` (separate build). Either duplicate the simple function or put it in a shared location importable by both.

The function is trivial (~3 lines), so duplication in the frontend is acceptable.

## 4. Breaking Change

Existing themes using `valid_from` or `valid_until` in positions will see a behavior change on Apple passes: they previously displayed `MM/YYYY` (due to the Apple signer's silent formatting) and will now display the raw ISO datetime. Tenants must update their themes to use `valid_from_short`/`valid_until_short` to restore MM/YYYY display.

This is accepted — the system has few tenants currently.

## 5. File Changes Summary

| File | Change |
|------|--------|
| `src/lib/renderers/types.ts` | Add `valid_from_short`, `valid_until_short` to `StudentFieldName` |
| `src/routes/v1/themes.ts` | Add both to `FIELD_NAMES` array |
| `src/lib/signers/apple.signer.ts` | Fix `buildStudentData()`: raw ISO for dates, add `_short` fields |
| `src/lib/signers/google.signer.ts` | Build proper data record with `_short` fields |
| `admin/src/lib/preview/apple.renderer.ts` | Add `_short` to `PLACEHOLDER`, compute from real data |
| `admin/src/lib/preview/google.renderer.ts` | Add `_short` to `PLACEHOLDER`, compute from real data |
| `src/lib/date-utils.ts` (new) | Extract `formatDateMmYyyy` for sharing between signers |

**Not touched:** Database schema, API contracts, pass service, theme service validation.

## 6. Verification

1. Run existing test suite — Apple signer tests may need updating since `valid_from`/`valid_until` values in pass output will change from MM/YYYY to raw ISO.
2. Create a theme with `valid_until_short` in a secondary position — verify it renders `MM/YYYY` on both Apple and Google previews.
3. Verify `valid_until` now shows raw ISO on Apple passes (consistency fix).
