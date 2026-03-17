# Phase 14: Pass Field Editor + Push - Research

**Researched:** 2026-03-17
**Domain:** React inline editing form, Fastify PATCH endpoint, TanStack Router/Query, PassPreviewWidget integration
**Confidence:** HIGH

## Summary

Phase 14 is a full rework of the existing pass detail page (`admin/src/routes/_tenant/passes.$passId.tsx`). The backend side is trivially simple: one new PATCH endpoint in `src/routes/admin-api/passes.ts` that calls the already-complete `updatePass()` from `pass.service.ts`. The bulk of this phase is frontend: replacing the static `<dl>` student data display with an always-editable form, wiring a live `PassPreviewWidget` alongside it in a 60/40 layout, and applying the sticky header + dot-badge + `useBlocker` patterns established in Phase 13.

The entire Phase 13 theme editor (`admin/src/routes/_tenant/themes.$themeId.edit.tsx`) is the canonical template for this phase. Every major pattern it uses—sticky header, `isDirty` state, dot badge on the Save button, `useBlocker` with confirmation dialog, Sonner toast for success/failure, TanStack Query `useMutation`, `apiFetch`—is reused verbatim in Phase 14. The only structural difference is that Phase 14 drives the preview via controlled `<Input>` state rather than a CodeMirror editor, and loads a second parallel query for the pass's theme.

Two type gaps must be closed before the page works: `PassDetail` (frontend type in `passes.$passId.tsx`) is missing `themeId: string`, and `updatePass()` (backend service) takes a typed `CreatePassInput['student']` object but the admin PATCH endpoint will receive a looser `Record<string, string>` from the form. The planner must account for both.

**Primary recommendation:** Model Phase 14 directly on the Phase 13 editor. Copy the sticky-header/dirty/useBlocker skeleton, swap CodeMirror for a `<Input>`-per-field loop, add a second `useQuery` for the theme, feed form state as `studentData` prop to `PassPreviewWidget`.

---

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Page Layout**
- 60/40 split — full rework of the pass detail page to accommodate the preview widget
- Form + sections (student fields, platform status, timestamps) in the left 60% column
- `PassPreviewWidget` in the right 40% column, sticky so it stays visible while scrolling
- Narrow viewports (<1024px): stack vertically — form on top, preview below (same responsive behavior as Phase 13)
- Sticky page header containing "Save + Push" (dot badge when any field is dirty) + "Discard" buttons — always accessible while scrolling (matches Phase 13 pattern)
- Discard reverts all field inputs to their originally loaded values

**Edit UX**
- Always editable — student field inputs are shown immediately when the page loads (no read/edit mode toggle)
- Field-level change indicators: highlighted input border (amber/yellow ring) on modified inputs
- Dot badge on "Save + Push" button when any field differs from the loaded value (same dot badge pattern as Phase 13 Save button)
- `useBlocker` navigation guard when fields are dirty — prevents accidental loss of unsaved edits on navigation away
- Save + Push opens a confirmation dialog before submitting — text: "Update will be sent to the student's installed pass. Device refresh may take ~30 seconds."
- Successful save: toast notification, dot badge clears, page stays on the pass detail
- Save failure: toast error with failure detail

**Preview Theme**
- Fetch the pass's actual theme via its `themeId` (backend GET /passes/:id already returns `themeId` via full row select; expose in PassDetail type)
- Fetch theme config via `GET /admin/api/themes/:themeId` (Phase 13 endpoint) — load alongside the pass detail
- Live update as fields change — pass current edited field values as `studentData` prop to PassPreviewWidget as user types; no debounce needed (renderers are synchronous pure functions)

**Editable Fields**
- `authToken` remains always hidden — internal Apple signing token; editing it would break pass authentication
- Image URL fields are now editable — `logo_url`, `logo_2x_url`, `thumbnail_url`, `thumbnail_2x_url`, `icon_url`, `hero_url` are included in the editable form (removed from HIDDEN_STUDENT_KEYS, keeping only `authToken` hidden)
- Image URL fields use the same text input as all other student fields — no special image picker UI
- All editable fields use the same `<Input>` component and follow the same change-indicator behavior

### Claude's Discretion
- Exact amber/yellow color value for dirty-field highlight
- Order of fields in the form (whether to alphabetize or preserve original object key order)
- Loading/skeleton state while pass detail + theme are being fetched in parallel
- Error state if the theme fetch fails (fall back to no preview, or show error indicator)
- Exact wording of the confirmation dialog title and button labels

### Deferred Ideas (OUT OF SCOPE)
None — discussion stayed within phase scope.
</user_constraints>

---

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| PEDIT-01 | Editable student data fields on pass detail page with live pass preview alongside | `PassPreviewWidget` accepts `studentData?: Partial<Record<StudentFieldName, string>>` — feed controlled form state directly. Phase 13 60/40 layout pattern is the template. |
| PEDIT-02 | Save + Push button with confirmation dialog — PATCH pass data, triggers APNs push + Google Wallet update | `updatePass()` in `pass.service.ts` already handles DB update + APNs push + Google walletPatch (fire-and-forget). New PATCH endpoint is a thin wrapper. Confirmation dialog via existing `<Dialog>` component. |
| PEDIT-03 | Field-level change indicators highlighting modified fields before saving | Per-field dirty detection: compare each field's current value to the initially loaded value. Apply amber ring class when field differs. Dot badge on Save button when any field dirty. |
</phase_requirements>

---

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| TanStack Query | (existing) | `useQuery` for pass detail + theme fetch; `useMutation` for PATCH | Established in all existing admin pages |
| TanStack Router | (existing) | `useBlocker` navigation guard, `createFileRoute`, route params | Phase 13 pattern, existing infra |
| Sonner | (existing) | `toast.success` / `toast.error` feedback | Phase 13 established; Toaster already in layout |
| shadcn/ui Input | (existing) | Editable student field inputs (`admin/src/components/ui/input.tsx`) | Only input component in the project |
| shadcn/ui Dialog | (existing) | Save + Push confirmation dialog; navigation guard dialog | Used in Phase 13 and passes.$passId.tsx |
| shadcn/ui Button | (existing) | Save + Push, Discard, dialog actions | Standard across all pages |
| PassPreviewWidget | (existing) | Live Apple/Google pass preview | Built in Phase 12; designed for this exact use case |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| shadcn/ui Label | (existing) | Form field labels (`admin/src/components/ui/label.tsx`) | Label each input in the editable form |
| apiFetch | (existing) | `admin/src/lib/api-client.ts` | All admin API calls |

### Alternatives Considered
None. All choices are locked to existing established patterns.

**Installation:** No new packages required for this phase.

---

## Architecture Patterns

### Recommended Project Structure

No new files or directories needed. Changes are:

```
admin/src/routes/_tenant/passes.$passId.tsx  — full page rework (replace existing)
src/routes/admin-api/passes.ts               — add PATCH /:id route
src/routes/admin-api/passes.test.ts          — add PEDIT-02 test cases
```

### Pattern 1: Sticky Header + Dirty State (Phase 13 template)

**What:** Sticky top bar with Save and Discard buttons, dot badge on Save when `isDirty`, `useBlocker` blocks navigation when dirty.

**When to use:** Any editor page with unsaved changes risk.

**Example (from `themes.$themeId.edit.tsx`):**
```typescript
// Source: admin/src/routes/_tenant/themes.$themeId.edit.tsx

const [isDirty, setIsDirty] = useState(false);

const { status, proceed, reset } = useBlocker({
  shouldBlockFn: () => isDirty,
  withResolver: true,
  enableBeforeUnload: true,
});

// Sticky header:
<div className="sticky top-0 z-10 bg-background border-b px-6 py-3 flex items-center justify-between gap-4">
  <Button variant="outline" size="sm" onClick={handleDiscard} disabled={!isDirty}>Discard</Button>
  <Button size="sm" onClick={handleSavePush} className="relative">
    {isDirty && (
      <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-orange-400" />
    )}
    Save + Push
  </Button>
</div>
```

### Pattern 2: Parallel useQuery for Pass Detail + Theme

**What:** Two independent `useQuery` calls that load concurrently. Both needed before the preview is shown.

**When to use:** Page needs data from two endpoints that are independent.

**Example:**
```typescript
// Both queries fire in parallel — TanStack Query runs them concurrently
const { data: passData, isLoading: passLoading } = useQuery({
  queryKey: ['tenant', 'passes', passId],
  queryFn: () => apiFetch<{ pass: PassDetail }>(`/admin/api/passes/${passId}`).then(r => r.pass),
});

const { data: themeData, isLoading: themeLoading } = useQuery({
  queryKey: ['tenant', 'theme', passData?.themeId],
  queryFn: () => apiFetch<{ theme: ThemeRecord }>(`/admin/api/themes/${passData!.themeId}`),
  enabled: !!passData?.themeId,   // waits for pass to load first (sequential dependency)
});
```

**Note:** Theme query has `enabled: !!passData?.themeId` because `themeId` is only known after the pass loads. This is sequential, not parallel. Planner should be aware this means two sequential round-trips.

### Pattern 3: Per-field Dirty Detection with Amber Highlight

**What:** Track `initialValues` (loaded from API) and compare each field's current `formValues` on every change. Apply amber ring when they differ.

**When to use:** Always-editable forms where individual fields need visual change tracking.

**Example:**
```typescript
// Amber ring on modified inputs (Tailwind v4 compatible — static class, not dynamic)
<Input
  value={formValues[key] ?? ''}
  onChange={(e) => handleFieldChange(key, e.target.value)}
  className={
    formValues[key] !== initialValues[key]
      ? 'ring-2 ring-amber-400 ring-offset-1'
      : ''
  }
/>
```

**Important:** `isDirty` for the global dot badge derives from `Object.keys(formValues).some(k => formValues[k] !== initialValues[k])`.

### Pattern 4: Save + Push Confirmation Dialog

**What:** `useMutation` for the PATCH call, triggered only after the user confirms in a Dialog. Dialog opened on first button click; mutation fires on confirm.

**When to use:** Mutations with side effects (push notifications) that warrant user confirmation.

**Example (based on Phase 13 + existing dialog pattern):**
```typescript
const [confirmOpen, setConfirmOpen] = useState(false);

const saveMutation = useMutation({
  mutationFn: (student: Record<string, string>) =>
    apiFetch(`/admin/api/passes/${passId}`, {
      method: 'PATCH',
      body: JSON.stringify({ student }),
    }),
  onSuccess: () => {
    setInitialValues({ ...formValues });
    setIsDirty(false);
    setConfirmOpen(false);
    toast.success('Pass updated');
    queryClient.invalidateQueries({ queryKey: ['tenant', 'passes', passId] });
  },
  onError: (err: Error) => toast.error(`Update failed: ${err.message}`),
});

function handleSavePushClick() {
  setConfirmOpen(true);  // open dialog first
}

function handleConfirm() {
  saveMutation.mutate(formValues);  // fires the PATCH
}
```

### Pattern 5: 60/40 Responsive Split Layout

**What:** `lg:w-3/5` form pane + `lg:w-2/5` preview pane, stacked on narrow screens. Exact same structure as Phase 13.

**Example (from `themes.$themeId.edit.tsx`):**
```typescript
<div className="flex flex-1 overflow-hidden lg:flex-row flex-col">
  {/* Left 60% — form */}
  <div className="lg:w-3/5 w-full overflow-auto p-4">
    {/* student fields + platform status + timestamps sections */}
  </div>
  {/* Right 40% — preview, sticky */}
  <div className="lg:w-2/5 w-full overflow-auto p-4 border-l lg:border-l border-t lg:border-t-0">
    <div className="sticky top-4">
      {themeData ? (
        <PassPreviewWidget config={themeData.theme.config} studentData={formValues} />
      ) : null}
    </div>
  </div>
</div>
```

### Pattern 6: PATCH Endpoint on Fastify (Backend)

**What:** Add `PATCH /passes/:id` to `adminApiPassesRoutes` in `src/routes/admin-api/passes.ts`. Thin wrapper over existing `updatePass()`.

**When to use:** Route module already has tenant_admin guard on `onRequest` — new route inherits it automatically.

**Example:**
```typescript
// In src/routes/admin-api/passes.ts — add alongside existing routes
fastify.patch('/passes/:id', async (request, reply) => {
  const tenantId = request.adminSession!.tenant_id!;
  const { id } = request.params as { id: string };
  const body = request.body as { student: Record<string, string> };

  const response = await updatePass(fastify.db, id, tenantId, fastify.config, body.student as CreatePassInput['student']);
  return reply.code(200).send({ pass: response });
});
```

**Note:** `updatePass` is typed to accept `CreatePassInput['student']` but the admin form will send `Record<string, string>`. The cast `as CreatePassInput['student']` is safe because the studentData keys in the DB are always the same set. The planner should verify this type cast is acceptable or adjust the service signature.

### Anti-Patterns to Avoid

- **Debouncing preview updates:** Not needed — renderers are synchronous pure functions. Phase 13 debounced because JSON parsing was the bottleneck; there is no such cost here.
- **Separate read/edit mode:** Locked decision says always editable. Do not add a toggle.
- **Re-fetching on save:** After a successful PATCH, set `initialValues` from `formValues` in-memory. Only call `invalidateQueries` for cache consistency — do not re-trigger loading state.
- **Nesting useEffect for dirty detection:** Compute `isDirty` inline during render: `const isDirty = Object.keys(formValues).some(k => formValues[k] !== initialValues[k])`. No effect needed.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Push notifications | Any custom push logic | `updatePass()` in `pass.service.ts` | APNs + Google walletPatch already fire-and-forget inside the service; admin PATCH is just a DB+push wrapper |
| Navigation guard dialog | Custom beforeunload handler | `useBlocker` from TanStack Router | Handles both SPA navigation and browser close; Phase 13 shows exact usage |
| Toast feedback | Custom notification UI | `toast()` from Sonner | Already installed and Toaster is in layout |
| Field labels | Custom humanization | Reuse existing `toLabel()` helper in `passes.$passId.tsx` | Already converts `snake_case` to `Title Case` |
| Form state | react-hook-form | Plain `useState(Record<string, string>)` | The form is a flat key-value map; no validation, no nested fields, no array fields — RHF overhead is unwarranted |

**Key insight:** The entire "push" complexity lives in `pass.service.ts.updatePass()`. The admin endpoint is a 15-line route handler.

---

## Common Pitfalls

### Pitfall 1: themeId Missing from PassDetail Frontend Type

**What goes wrong:** TypeScript error when trying to access `passData.themeId` — the type in `passes.$passId.tsx` does not include `themeId`.

**Why it happens:** The existing `PassDetail` interface was defined before Phase 14. The backend `GET /passes/:id` returns the full Drizzle row which includes `themeId`, but the frontend type only maps the fields needed by the old page.

**How to avoid:** Add `themeId: string` to the `PassDetail` interface in `passes.$passId.tsx` as the first change.

**Warning signs:** TypeScript complaining `Property 'themeId' does not exist on type 'PassDetail'`.

### Pitfall 2: Theme Query Depending on Pass Query (Sequential Round-trips)

**What goes wrong:** Pass query fires, then after pass loads theme query fires — two sequential round-trips add latency to initial page render.

**Why it happens:** `themeId` is only available after the pass loads, so `enabled: !!passData?.themeId` creates a sequential dependency.

**How to avoid:** This is unavoidable given the data dependency. Accept the sequential load and show a loading state for the preview pane independently. Do NOT block the whole page on both queries — show the form immediately once the pass loads.

**Warning signs:** Preview pane shows a loader even after student fields are visible. This is correct behavior, not a bug.

### Pitfall 3: updatePass Typing Mismatch

**What goes wrong:** `updatePass()` signature takes `CreatePassInput['student']` which requires `verification_url` and other specific keys. The admin form sends all keys from `studentData` (which also includes image URL keys like `logo_url`). Passing image URL keys to a parameter typed as `CreatePassInput['student']` causes a TypeScript error.

**Why it happens:** `updatePass()` was originally designed for structured pass creation, not arbitrary field updates. The service internally spreads `{ ...pass.studentData, ...student }` which works at runtime for any key subset — the type is more restrictive than the runtime behavior.

**How to avoid:** The PATCH route handler should extract only the `CreatePassInput['student']` fields before calling `updatePass()`, OR the planner should pass the full body and accept the `as CreatePassInput['student']` cast. The safest approach: the route handler passes the body student fields as-is (using a type assertion) and documents the runtime behavior is safe because `updatePass` spreads onto existing `studentData`. Image URL fields in the PATCH body will be spread into `studentData` but `updatePass` only rebuilds `textModulesData` from theme positions, not from image keys — so image key updates reach the DB but do not affect Apple/Google pass content until next full regeneration.

**Warning signs:** TypeScript errors in the PATCH route handler when calling `updatePass(db, id, tenantId, config, body.student)`.

### Pitfall 4: Discard Must Reset to Initially Loaded Values, Not Last-Saved

**What goes wrong:** After a save, if the user edits again and discards, `initialValues` must reflect the last saved values (not the values from the first page load).

**Why it happens:** Naive implementation stores `initialValues` only once on mount. After a successful PATCH, `initialValues` must be updated to the current `formValues`.

**How to avoid:** In `onSuccess` of `saveMutation`, call `setInitialValues({ ...formValues })` before `setConfirmOpen(false)`.

### Pitfall 5: Tailwind v4 Dynamic Class Generation

**What goes wrong:** Constructing amber ring class with template literals (`ring-${isDirty ? 'amber-400' : 'none'}`) results in Tailwind not generating the class.

**Why it happens:** Tailwind v4 cannot scan dynamic string concatenation. This is a project-wide known decision (Phase 12).

**How to avoid:** Use conditional full class strings: `isDirty ? 'ring-2 ring-amber-400 ring-offset-1' : ''`. Both the truthy and falsy branches contain complete static class strings.

### Pitfall 6: HIDDEN_STUDENT_KEYS Change — Only authToken Stays Hidden

**What goes wrong:** The existing `passes.$passId.tsx` has `HIDDEN_STUDENT_KEYS = new Set(['authToken', 'logo_url', 'logo_2x_url', 'thumbnail_url', 'thumbnail_2x_url', 'icon_url', 'hero_url'])`. This must change to `new Set(['authToken'])` so image URL fields become editable.

**Why it happens:** Phase 14 CONTEXT.md explicitly states image URL fields are now editable.

**How to avoid:** Update the set constant early in the page rework. The same constant (with new value) determines which keys render as `<Input>` fields.

---

## Code Examples

Verified patterns from official sources and existing codebase:

### Initializing Form State from Loaded Pass Data

```typescript
// After pass query loads — one-time initialization pattern
const [formValues, setFormValues] = useState<Record<string, string>>({});
const [initialValues, setInitialValues] = useState<Record<string, string>>({});

// Seed form when pass data first arrives
useEffect(() => {
  if (pass && Object.keys(formValues).length === 0) {
    const editable = Object.fromEntries(
      Object.entries(pass.studentData)
        .filter(([key]) => key !== 'authToken')
        .map(([key, val]) => [key, String(val ?? '')])
    );
    setFormValues(editable);
    setInitialValues(editable);
  }
}, [pass]);
// Source: inferred from Phase 13 seed-once pattern (useEffect with empty-check guard)
```

### Dirty Detection (Inline, No useEffect)

```typescript
// Computed during render — no effect needed
const isDirty = Object.keys(formValues).some(k => formValues[k] !== initialValues[k]);
// Source: established pattern from Phase 13 (text !== lastSavedRef.current)
```

### Passing studentData to PassPreviewWidget

```typescript
// PassPreviewWidget accepts Partial<Record<StudentFieldName, string>>
// formValues is Record<string, string> — cast is safe because StudentFieldName is a subset
<PassPreviewWidget
  config={themeData.theme.config}
  studentData={formValues as Partial<Record<StudentFieldName, string>>}
/>
// Source: admin/src/components/pass-preview/PassPreviewWidget.tsx — interface PassPreviewWidgetProps
```

### PATCH Endpoint Pattern (Backend)

```typescript
// Source: existing adminApiPassesRoutes pattern in src/routes/admin-api/passes.ts
fastify.patch('/passes/:id', async (request, reply) => {
  const tenantId = request.adminSession!.tenant_id!;
  const { id } = request.params as { id: string };
  const body = request.body as { student: Record<string, string> };
  const response = await updatePass(
    fastify.db, id, tenantId, fastify.config,
    body.student as CreatePassInput['student'],
  );
  return reply.code(200).send({ pass: response });
});
```

### Confirmation Dialog Before Mutation

```typescript
// Source: Dialog pattern from admin/src/routes/_tenant/passes.$passId.tsx (delete confirmation)
<Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
  <DialogContent>
    <DialogHeader>
      <DialogTitle>Send Update to Device</DialogTitle>
      <DialogDescription>
        Update will be sent to the student's installed pass. Device refresh may take ~30 seconds.
      </DialogDescription>
    </DialogHeader>
    <DialogFooter>
      <Button variant="outline" onClick={() => setConfirmOpen(false)} disabled={saveMutation.isPending}>
        Cancel
      </Button>
      <Button onClick={handleConfirm} disabled={saveMutation.isPending}>
        {saveMutation.isPending ? 'Saving...' : 'Confirm'}
      </Button>
    </DialogFooter>
  </DialogContent>
</Dialog>
```

### Navigation Guard Dialog (Phase 13 Pattern Verbatim)

```typescript
// Source: admin/src/routes/_tenant/themes.$themeId.edit.tsx
const { status, proceed, reset } = useBlocker({
  shouldBlockFn: () => isDirty,
  withResolver: true,
  enableBeforeUnload: true,
});

{status === 'blocked' && (
  <Dialog open>
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Unsaved Changes</DialogTitle>
        <DialogDescription>You have unsaved changes. Leave without saving?</DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <Button variant="outline" onClick={reset}>Stay</Button>
        <Button variant="destructive" onClick={proceed}>Leave</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
)}
```

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Static `<dl>` display of student fields | Always-editable `<Input>` per field | Phase 14 | Full page rework required |
| `HIDDEN_STUDENT_KEYS` hides image URLs | Only `authToken` hidden; image URLs editable | Phase 14 | Change the Set constant |
| `PassDetail` type has no `themeId` | `themeId: string` added to `PassDetail` | Phase 14 | Required for theme fetch |
| No admin PATCH for pass data | `PATCH /admin/api/passes/:id` | Phase 14 | Thin wrapper over `updatePass()` |

**Deprecated/outdated for this page:**
- Static `<dl>` student information section — replaced by editable form
- Single-column `max-w-2xl` layout — replaced by 60/40 split
- No sticky header — replaced by sticky save/discard header

---

## Open Questions

1. **Type cast for updatePass student parameter**
   - What we know: `updatePass()` takes `CreatePassInput['student']` which requires specific string keys including `verification_url`. The admin form may send image URL keys and all other studentData keys.
   - What's unclear: Whether the planner should change `updatePass`'s signature to accept `Partial<StudentData>` or keep the cast approach.
   - Recommendation: Keep the `as CreatePassInput['student']` cast in the route handler. `updatePass` spreads onto existing studentData at runtime, so extra or missing keys are safe. Document the cast explicitly.

2. **Form field order**
   - What we know: `Object.entries(pass.studentData)` preserves insertion order (V8 spec-compliant for string keys). CONTEXT.md leaves field order to Claude's discretion.
   - What's unclear: Whether users prefer alphabetical or original key order.
   - Recommendation: Preserve original key order (insertion order) — it mirrors how the data was created and is more predictable for admins.

3. **Preview when theme fetch fails**
   - What we know: CONTEXT.md says "fall back to no preview, or show error indicator" is at Claude's discretion.
   - What's unclear: Nothing — this is a discretion area.
   - Recommendation: If theme query errors, show a muted "Preview unavailable" message in the preview pane. Do not block the form from working — the admin can still save without the preview.

---

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | vitest 4.0.18 |
| Config file | `vitest.config.ts` (root, for backend); `admin/vitest.config.ts` (admin frontend) |
| Quick run command | `npm test -- --run src/routes/admin-api/passes.test.ts` |
| Full suite command | `npm test` |

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| PEDIT-02 | `PATCH /admin/api/passes/:id` returns 200 with updated pass, calls updatePass | unit (route) | `npm test -- --run src/routes/admin-api/passes.test.ts` | ✅ (file exists; new describe block needed) |
| PEDIT-02 | `PATCH /admin/api/passes/:id` returns 404 when pass not found | unit (route) | `npm test -- --run src/routes/admin-api/passes.test.ts` | ✅ (new test case needed) |
| PEDIT-02 | `PATCH /admin/api/passes/:id` returns 403 for platform_admin role | unit (route) | `npm test -- --run src/routes/admin-api/passes.test.ts` | ✅ (new test case needed) |
| PEDIT-01 | Frontend: PassPreviewWidget receives updated studentData as user types | manual-only | n/a | N/A — no jsdom/React test infra |
| PEDIT-03 | Frontend: field highlighting and dirty badge | manual-only | n/a | N/A — no jsdom/React test infra |

**Justification for manual-only on PEDIT-01/PEDIT-03:** Admin frontend has no jsdom or React Testing Library setup (`admin/vitest.config.ts` uses `environment: 'node'`). Renderer behavior is already covered by `apple.renderer.test.ts` and `google.renderer.test.ts` (Phase 12). UI interaction tests would require adding `@testing-library/react` + jsdom — out of scope for this phase per granularity setting.

### Sampling Rate
- **Per task commit:** `npm test -- --run src/routes/admin-api/passes.test.ts`
- **Per wave merge:** `npm test`
- **Phase gate:** Full suite green before `/gsd:verify-work`

### Wave 0 Gaps
- [ ] New `describe('PATCH /admin/api/passes/:id', ...)` block in `src/routes/admin-api/passes.test.ts` — covers PEDIT-02

*(Existing test infrastructure fully covers phase backend needs. Only a new describe block is needed, not a new file.)*

---

## Sources

### Primary (HIGH confidence)
- Direct code inspection: `src/routes/admin-api/passes.ts` — existing route patterns
- Direct code inspection: `src/services/pass.service.ts` — `updatePass()` signature and behavior
- Direct code inspection: `admin/src/routes/_tenant/themes.$themeId.edit.tsx` — Phase 13 template (sticky header, dirty state, useBlocker, 60/40 layout, toast, mutation)
- Direct code inspection: `admin/src/routes/_tenant/passes.$passId.tsx` — current pass detail page (to be reworked)
- Direct code inspection: `admin/src/components/pass-preview/PassPreviewWidget.tsx` — prop interface
- Direct code inspection: `admin/src/lib/preview/types.ts` — `StudentFieldName`, `ThemeConfig`
- Direct code inspection: `src/db/schema.ts` — `passes` table shape, `StudentData` interface

### Secondary (MEDIUM confidence)
- `.planning/phases/14-pass-field-editor-push/14-CONTEXT.md` — all architectural decisions confirmed locked
- `.planning/STATE.md` — confirmed project decisions (no Tailwind dynamic classes, useBlocker pattern, Phase 14 depends only on Phase 12)

### Tertiary (LOW confidence)
- None

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — all tools already installed and in active use
- Architecture: HIGH — Phase 13 is the direct template; patterns verified in source
- Pitfalls: HIGH — identified from direct type inspection and Phase 12/13 decisions
- Backend implementation: HIGH — `updatePass()` exists and works; PATCH endpoint is 15 lines

**Research date:** 2026-03-17
**Valid until:** 2026-04-17 (stable stack, slow-moving dependencies)
