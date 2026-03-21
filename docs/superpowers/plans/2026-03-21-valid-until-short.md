# Computed Short Date Fields Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add `valid_from_short` and `valid_until_short` (MM/YYYY) as computed theme position fields, and fix the Apple signer inconsistency where `valid_from`/`valid_until` were silently formatted.

**Architecture:** Expand `StudentFieldName` with two new members. Extract `formatDateMmYyyy` to a shared utility. Every place that builds a `Record<StudentFieldName, string>` adds the computed values. No database or API changes.

**Tech Stack:** TypeScript, Fastify 5, Vitest

**Spec:** `docs/superpowers/specs/2026-03-21-valid-until-short-design.md`

---

### Task 1: Extract `formatDateMmYyyy` to shared utility

**Files:**
- Create: `src/lib/date-utils.ts`
- Modify: `src/lib/signers/apple.signer.ts`

- [ ] **Step 1: Create `src/lib/date-utils.ts`**

```typescript
/** Format an ISO date string as MM/YYYY (e.g. "2025-08-31T23:59:59Z" → "08/2025"). */
export function formatDateMmYyyy(isoDate: string): string {
  return new Date(isoDate).toLocaleDateString('en-US', { month: '2-digit', year: 'numeric' });
}
```

- [ ] **Step 2: Update `src/lib/signers/apple.signer.ts` to import from shared util**

Remove the local `formatDateMmYyyy` function (~line 68-69) and replace with an import:

```typescript
import { formatDateMmYyyy } from '../date-utils.js';
```

Delete:
```typescript
/** Format a date string as MM/YYYY for pass display */
function formatDateMmYyyy(isoDate: string): string {
  return new Date(isoDate).toLocaleDateString('en-US', { month: '2-digit', year: 'numeric' });
}
```

- [ ] **Step 3: Run tests**

Run: `npx vitest run src/lib/signers/apple.signer.test.ts`
Expected: PASS (behavior unchanged, just moved the function)

- [ ] **Step 4: Commit**

```bash
git add src/lib/date-utils.ts src/lib/signers/apple.signer.ts
git commit -m "refactor: extract formatDateMmYyyy to shared date-utils"
```

---

### Task 2: Add new field names to types, validation, and all PLACEHOLDERs

**Important:** The type changes and PLACEHOLDER updates must be a single atomic commit — expanding `StudentFieldName` without updating all `Record<StudentFieldName, string>` literals leaves the codebase non-compiling.

**Files:**
- Modify: `src/lib/renderers/types.ts`
- Modify: `admin/src/lib/preview/types.ts`
- Modify: `src/routes/v1/themes.ts`
- Modify: `admin/src/components/theme-editor/theme-form-utils.ts`
- Modify: `src/lib/renderers/apple.renderer.ts`
- Modify: `src/lib/renderers/google.renderer.ts`
- Modify: `admin/src/lib/preview/apple.renderer.ts`
- Modify: `admin/src/lib/preview/google.renderer.ts`

- [ ] **Step 1: Update `src/lib/renderers/types.ts`**

Change `StudentFieldName` (~line 10-18) to:

```typescript
export type StudentFieldName =
  | 'first_name'
  | 'last_name'
  | 'student_shortcode'
  | 'birthdate'
  | 'valid_from'
  | 'valid_until'
  | 'valid_from_short'
  | 'valid_until_short'
  | 'school_name'
  | 'school_url';
```

- [ ] **Step 2: Update `admin/src/lib/preview/types.ts`**

Same change — add `'valid_from_short'` and `'valid_until_short'` to the frontend copy of `StudentFieldName` (~line 10-18).

- [ ] **Step 3: Update `src/routes/v1/themes.ts`**

Add to `FIELD_NAMES` (~line 20-29):

```typescript
const FIELD_NAMES = [
  'first_name',
  'last_name',
  'student_shortcode',
  'birthdate',
  'valid_from',
  'valid_until',
  'valid_from_short',
  'valid_until_short',
  'school_name',
  'school_url',
] as const;
```

- [ ] **Step 4: Update `admin/src/components/theme-editor/theme-form-utils.ts`**

Add to `STUDENT_FIELD_OPTIONS` (~line 96-105), after the `valid_until` entry:

```typescript
  { value: 'valid_from_short', label: 'Valid From (MM/YYYY)' },
  { value: 'valid_until_short', label: 'Valid Until (MM/YYYY)' },
```

- [ ] **Step 5: Update `src/lib/renderers/apple.renderer.ts` PLACEHOLDER (~line 17-26)**

Add after `valid_until`:
```typescript
  valid_from_short:  '09/2024',
  valid_until_short: '08/2025',
```

- [ ] **Step 6: Update `src/lib/renderers/google.renderer.ts` PLACEHOLDER (~line 9-18)**

Add the same two entries.

- [ ] **Step 7: Update `admin/src/lib/preview/apple.renderer.ts` PLACEHOLDER (~line 17-26)**

Add the same two entries.

- [ ] **Step 8: Update `admin/src/lib/preview/google.renderer.ts` PLACEHOLDER (~line 5-14)**

Add the same two entries.

- [ ] **Step 9: Run tests**

Run: `npx vitest run`
Expected: All tests pass.

- [ ] **Step 10: Commit**

```bash
git add src/lib/renderers/types.ts admin/src/lib/preview/types.ts src/routes/v1/themes.ts admin/src/components/theme-editor/theme-form-utils.ts src/lib/renderers/apple.renderer.ts src/lib/renderers/google.renderer.ts admin/src/lib/preview/apple.renderer.ts admin/src/lib/preview/google.renderer.ts
git commit -m "feat: add valid_from_short and valid_until_short field names"
```

---

### Task 3: Fix Apple signer — raw ISO dates + computed short fields

**Files:**
- Modify: `src/lib/signers/apple.signer.ts`

- [ ] **Step 1: Update `buildStudentData()` (~line 76-87)**

Change from:
```typescript
function buildStudentData(student: AppleSignerInput['student']): Record<StudentFieldName, string> {
  return {
    first_name:        student.first_name,
    last_name:         student.last_name,
    student_shortcode: student.student_shortcode,
    birthdate:         student.birthdate,
    valid_from:        formatDateMmYyyy(student.valid_from),
    valid_until:       formatDateMmYyyy(student.valid_until),
    school_name:       student.school_name,
    school_url:        student.school_url,
  };
}
```

To:
```typescript
function buildStudentData(student: AppleSignerInput['student']): Record<StudentFieldName, string> {
  return {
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
}
```

- [ ] **Step 2: Run Apple signer tests**

Run: `npx vitest run src/lib/signers/apple.signer.test.ts`
Expected: PASS. If any test asserts that `valid_from`/`valid_until` field values are in MM/YYYY format, update those assertions to expect raw ISO strings instead.

- [ ] **Step 3: Commit**

```bash
git add src/lib/signers/apple.signer.ts
git commit -m "fix: Apple signer uses raw ISO for valid_from/valid_until, adds _short fields"
```

---

### Task 4: Fix Google signer — proper data record with computed fields

**Files:**
- Modify: `src/lib/signers/google.signer.ts`

- [ ] **Step 1: Add import for `formatDateMmYyyy`**

At the top of the file, add:
```typescript
import { formatDateMmYyyy } from '../date-utils.js';
```

- [ ] **Step 2: Update `buildTextModules()` (~line 57-92)**

Replace the unsafe cast at line 62:
```typescript
  const data = student as unknown as Record<StudentFieldName, string>;
```

With a proper record:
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

- [ ] **Step 3: Run Google signer tests**

Run: `npx vitest run src/lib/signers/google.signer.test.ts`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add src/lib/signers/google.signer.ts
git commit -m "feat: Google signer builds proper data record with short date fields"
```

---

### Task 5: Fix pass service — `buildTextModulesForPatch`

**Files:**
- Modify: `src/services/pass.service.ts`

- [ ] **Step 1: Add import for `formatDateMmYyyy`**

At the top of the file, add:
```typescript
import { formatDateMmYyyy } from '../lib/date-utils.js';
```

- [ ] **Step 2: Update `buildTextModulesForPatch()` (~line 481-498)**

Replace the unsafe cast at line 486:
```typescript
  const data = student as unknown as Record<StudentFieldName, string>;
```

With:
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

- [ ] **Step 3: Run pass service tests**

Run: `npx vitest run src/services/pass.service.test.ts`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add src/services/pass.service.ts
git commit -m "feat: pass service builds proper data record with short date fields"
```

---

### Task 6: Add `formatDateMmYyyy` to admin frontend + compute from real data

**Files:**
- Create: `admin/src/lib/preview/date-utils.ts`
- Modify: `admin/src/lib/preview/apple.renderer.ts`
- Modify: `admin/src/lib/preview/google.renderer.ts`

- [ ] **Step 1: Create `admin/src/lib/preview/date-utils.ts`**

```typescript
/** Format an ISO date string as MM/YYYY (e.g. "2025-08-31" → "08/2025"). */
export function formatDateMmYyyy(isoDate: string): string {
  return new Date(isoDate).toLocaleDateString('en-US', { month: '2-digit', year: 'numeric' });
}
```

- [ ] **Step 2: Update `admin/src/lib/preview/apple.renderer.ts`**

Add import at top:
```typescript
import { formatDateMmYyyy } from './date-utils';
```

In the `renderApplePreview` function, where the data record is built from placeholder + studentData, compute the `_short` values from the merged data. Find the line that builds/merges the data record (e.g., `const data = { ...PLACEHOLDER, ...studentData }`) and add after it:

```typescript
  data.valid_from_short = formatDateMmYyyy(data.valid_from);
  data.valid_until_short = formatDateMmYyyy(data.valid_until);
```

This ensures that when real student data overrides `valid_from`/`valid_until`, the short versions are recomputed.

- [ ] **Step 3: Update `admin/src/lib/preview/google.renderer.ts`**

Same pattern — add import and compute `_short` values after merging student data:

```typescript
import { formatDateMmYyyy } from './date-utils';
```

After the data merge line:
```typescript
  data.valid_from_short = formatDateMmYyyy(data.valid_from);
  data.valid_until_short = formatDateMmYyyy(data.valid_until);
```

- [ ] **Step 4: Run admin tests**

Run: `npx vitest run admin/src/`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add admin/src/lib/preview/date-utils.ts admin/src/lib/preview/apple.renderer.ts admin/src/lib/preview/google.renderer.ts
git commit -m "feat: admin preview renderers compute short date fields from real data"
```

---

### Task 7: Final verification

**Files:** None (verification only)

- [ ] **Step 1: Run full test suite**

Run: `npx vitest run`
Expected: All tests pass.

- [ ] **Step 2: Verify TypeScript compiles cleanly**

Run: `npx tsc --noEmit`
Expected: No errors. All `Record<StudentFieldName, string>` usages include the new fields.

- [ ] **Step 3: Verify the theme editor accepts the new fields**

Build the admin UI: `cd admin && npm run build && cd ..`
Expected: Build succeeds.
