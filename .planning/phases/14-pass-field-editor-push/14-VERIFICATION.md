---
phase: 14-pass-field-editor-push
verified: 2026-03-17T15:27:00Z
status: human_needed
score: 12/12 must-haves verified
re_verification: false
human_verification:
  - test: "Load a pass detail page in browser; verify all student fields (including logo_url, icon_url, hero_url, thumbnail_url) render as Input elements pre-populated with current values; confirm authToken is NOT visible."
    expected: "Editable Input elements for every studentData key except authToken, pre-filled with stored values."
    why_human: "HIDDEN_STUDENT_KEYS logic depends on runtime studentData shape, which varies per pass record and cannot be inspected statically."
  - test: "Edit any field value on the pass detail page."
    expected: "An amber ring border (ring-2 ring-amber-400 ring-offset-1) appears on that input immediately; Save + Push button shows an orange dot badge."
    why_human: "CSS class toggling and Tailwind v4 static-class rendering requires visual confirmation."
  - test: "Click Discard after dirtying one or more fields."
    expected: "All inputs revert to their originally loaded values; amber rings and orange dot badge disappear."
    why_human: "State reversion behavior requires runtime verification."
  - test: "Click Save + Push."
    expected: "A confirmation dialog opens with text mentioning ~30-second device refresh delay."
    why_human: "Dialog open/close flow requires runtime verification."
  - test: "Click Cancel in the confirmation dialog."
    expected: "Dialog closes; no PATCH request is sent."
    why_human: "Network request absence cannot be confirmed statically."
  - test: "Click Save + Push, then Confirm in the dialog."
    expected: "PATCH /admin/api/passes/:id is called; a Sonner success toast appears; dirty state clears; amber rings and orange dot disappear."
    why_human: "End-to-end mutation + toast + state-clear flow requires live browser + network."
  - test: "Type in a field and verify the pass preview pane updates."
    expected: "The PassPreviewWidget (Apple and Google tabs) reflects the typed value in real time with no visible debounce delay."
    why_human: "Real-time render performance requires visual confirmation."
  - test: "Make a field dirty, then click a navigation link in the sidebar."
    expected: "A useBlocker 'Unsaved Changes' dialog appears. Clicking Stay keeps the user on the page; clicking Leave navigates away."
    why_human: "TanStack Router useBlocker navigation interception requires live in-browser navigation testing."
---

# Phase 14: Pass Field Editor + Push Verification Report

**Phase Goal:** Tenant admins can edit student data fields directly on the pass detail page, see a live preview of how the pass will look, and push the update to the student's installed pass.
**Verified:** 2026-03-17T15:27:00Z
**Status:** human_needed
**Re-verification:** No — initial verification

---

## Goal Achievement

### Observable Truths

| #  | Truth | Status | Evidence |
|----|-------|--------|----------|
| 1  | PATCH /admin/api/passes/:id returns 200 with updated pass for tenant_admin | VERIFIED | Route exists at line 108 of passes.ts; calls updatePass(); test passes (PEDIT-02 case 1) |
| 2  | PATCH /admin/api/passes/:id returns 404 when pass not found | VERIFIED | updatePass throws NotFoundError; errorHandlerPlugin maps to 404; test passes (PEDIT-02 case 2) |
| 3  | PATCH /admin/api/passes/:id returns 403 for platform_admin role | VERIFIED | onRequest hook guards entire plugin; test passes (PEDIT-02 case 3) |
| 4  | The endpoint calls updatePass() with tenantId, passId, and student body | VERIFIED | Test asserts exact call signature; passes.ts line 112-115 matches |
| 5  | All non-authToken student fields render as always-visible Input elements | VERIFIED (code) | HIDDEN_STUDENT_KEYS = new Set(['authToken']) at line 69; Object.entries(formValues).map renders Input per key; human confirm needed for runtime shape |
| 6  | Typing in any field applies an amber ring border immediately | VERIFIED (code) | Static class 'ring-2 ring-amber-400 ring-offset-1' at line 247; no template literals |
| 7  | Save + Push button shows an orange dot badge when any field differs | VERIFIED (code) | isDirty computed inline at line 123; orange-400 span conditionally rendered at line 216-218 |
| 8  | Clicking Save + Push opens a confirmation dialog | VERIFIED (code) | onClick={() => setConfirmOpen(true)} at line 212; Dialog wired to confirmOpen state |
| 9  | Confirming fires PATCH; success clears dirty state and shows Sonner toast | VERIFIED (code) | saveMutation.mutate(formValues) on Confirm click (line 341); onSuccess sets initialValues and calls toast.success() |
| 10 | Pass preview pane updates live as admin types — no debounce | VERIFIED (code) | PassPreviewWidget receives formValues as studentData on every render (line 317); renderers called synchronously in widget render body |
| 11 | Navigating away with dirty fields blocked by useBlocker Stay/Leave dialog | VERIFIED (code) | useBlocker at line 167; blockerStatus === 'blocked' dialog at line 349 with Stay/Leave buttons |
| 12 | Discard button reverts all inputs to originally loaded values | VERIFIED (code) | handleDiscard() sets formValues to { ...initialValues } at line 132 |

**Score:** 12/12 truths verified in code; 8 truths require human browser confirmation

---

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `src/routes/admin-api/passes.ts` | PATCH /:id route handler (thin wrapper over updatePass) | VERIFIED | fastify.patch at line 108; 8-line handler delegates to updatePass() |
| `src/routes/admin-api/passes.test.ts` | 3 test cases covering PEDIT-02 | VERIFIED | describe block at line 463; 3 tests all pass (16 total in file) |
| `admin/src/routes/_tenant/passes.$passId.tsx` | Full pass detail page rework with 60/40 split, editable fields, live preview, sticky header | VERIFIED | 455-line full replacement; contains PassPreviewWidget, useBlocker, useMutation, sticky header, both dialogs |

---

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| `src/routes/admin-api/passes.ts` | `src/services/pass.service.ts` | updatePass() call | WIRED | Imported at line 4; called at line 112 with correct (db, id, tenantId, config, student) signature |
| `admin/src/routes/_tenant/passes.$passId.tsx` | PATCH /admin/api/passes/:id | useMutation + apiFetch | WIRED | apiFetch at line 139 with method: 'PATCH'; body: JSON.stringify({ student }) |
| `admin/src/routes/_tenant/passes.$passId.tsx` | `admin/src/components/pass-preview/PassPreviewWidget.tsx` | formValues as studentData prop | WIRED | Imported at line 18; rendered at line 315 with studentData={formValues} |
| `admin/src/routes/_tenant/passes.$passId.tsx` | GET /admin/api/themes/:themeId | useQuery with enabled: !!pass?.themeId | WIRED | useQuery at line 103 with queryFn fetching /admin/api/themes/${pass.themeId}; enabled guard correct |

---

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|-------------|-------------|--------|----------|
| PEDIT-01 | 14-02-PLAN.md | Editable student data fields on pass detail page with live pass preview alongside | SATISFIED | Always-editable Input fields; PassPreviewWidget in 40% pane; live updates via formValues |
| PEDIT-02 | 14-01-PLAN.md, 14-02-PLAN.md | Save + Push button with confirmation dialog — PATCH pass data, triggers APNs push + Google Wallet update | SATISFIED | PATCH endpoint exists and tested; confirmation dialog wired; updatePass() handles APNs + Google push |
| PEDIT-03 | 14-02-PLAN.md | Field-level change indicators highlighting modified fields before saving | SATISFIED | ring-2 ring-amber-400 ring-offset-1 on dirty inputs; orange dot badge on Save + Push button |

No orphaned requirements — REQUIREMENTS.md maps exactly PEDIT-01, PEDIT-02, PEDIT-03 to Phase 14; all three are claimed by plans.

---

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| None found | — | — | — | — |

Scanned for: TODO/FIXME/PLACEHOLDER, `return null`, `return {}`, empty handlers, stub implementations. None found in either modified file.

---

### Human Verification Required

The automated checks are all green. Eight behaviors require browser verification because they depend on runtime state, CSS rendering, network calls, or router navigation:

#### 1. Editable fields include image URLs; authToken hidden

**Test:** Load any pass detail page. Inspect the Student Information section.
**Expected:** Input elements for all studentData keys (including logo_url, icon_url, etc.) except authToken, pre-filled with current values.
**Why human:** Runtime studentData shape varies per pass record and cannot be statically asserted.

#### 2. Amber ring appears immediately on edit

**Test:** Click into any input and change its value.
**Expected:** An amber ring border appears on that input instantly (no debounce). No other inputs show the ring.
**Why human:** CSS class toggling and Tailwind v4 static-class rendering requires visual confirmation.

#### 3. Discard reverts fields

**Test:** Edit one or more fields, then click Discard.
**Expected:** All inputs revert to their originally loaded values. Amber rings and orange dot badge disappear.
**Why human:** State reversion behavior requires runtime verification.

#### 4. Save + Push opens confirmation dialog

**Test:** Click the Save + Push button.
**Expected:** A modal dialog opens with text mentioning "~30 seconds" device refresh delay and Cancel/Confirm buttons.
**Why human:** Dialog open/close flow requires runtime verification.

#### 5. Cancel does not send PATCH

**Test:** Open the confirmation dialog, then click Cancel.
**Expected:** Dialog closes with no network request to /admin/api/passes/:id.
**Why human:** Network request absence cannot be confirmed statically.

#### 6. Confirm fires mutation; toast appears; dirty state clears

**Test:** Open the confirmation dialog, then click Confirm.
**Expected:** PATCH /admin/api/passes/:id is called; a Sonner success toast appears; dirty state clears; amber rings and orange dot disappear.
**Why human:** End-to-end mutation + toast + state-clear requires live browser and network.

#### 7. Live preview updates in real time

**Test:** Type in any student data field; observe the preview pane.
**Expected:** The PassPreviewWidget (Apple and Google tabs) reflects the typed value immediately with no visible delay.
**Why human:** Real-time render performance requires visual confirmation.

#### 8. useBlocker blocks navigation with unsaved changes

**Test:** Edit a field to create dirty state, then click a nav link in the sidebar.
**Expected:** A dialog titled "Unsaved Changes" appears. Clicking Stay keeps the user on the page. Clicking Leave navigates away.
**Why human:** TanStack Router useBlocker requires live in-browser navigation testing.

---

### Commits Verified

All commits documented in SUMMARYs exist in git history:
- `991f5b0` — test(14-01): add failing tests for PATCH route (RED phase)
- `4358130` — feat(14-01): add PATCH /admin/api/passes/:id route (GREEN phase)
- `ed6c969` — feat(14-02): rework pass detail page with editable fields and live preview

---

### Build Verification

- Backend tests: 16/16 pass (`npm test -- --run src/routes/admin-api/passes.test.ts`)
- Admin TypeScript build: clean (`cd admin && npm run build` — no errors, vite build completes)

---

_Verified: 2026-03-17T15:27:00Z_
_Verifier: Claude (gsd-verifier)_
