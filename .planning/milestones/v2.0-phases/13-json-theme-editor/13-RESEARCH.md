# Phase 13: JSON Theme Editor - Research

**Researched:** 2026-03-17
**Domain:** CodeMirror 6 React integration, TanStack Router navigation blocking, Fastify admin API routes
**Confidence:** HIGH

---

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Themes navigation**
- New top-level nav item "Themes" alongside Passes in the tenant admin sidebar/header
- `/themes` list page: table of themes with name, default badge, edit action, set-default action, delete/archive action
- `/themes/:themeId/edit` route: the JSON editor page
- "New Theme" button on the list page opens a blank editor for creating a new theme
- Route pattern follows the existing passes pattern (`_tenant/themes.index.tsx`, `_tenant/themes.$themeId.edit.tsx`)

**Editor/preview layout**
- Side-by-side split: 60% editor / 40% preview
- On narrow viewports (below ~1024px): stack vertically — editor full-width on top, preview below
- Sticky page header containing: theme name (editable inline) + Save button (dot badge when dirty) + Discard button
- Theme name is editable inline on the editor page — rename saves together with config on Save

**Live preview sync**
- Preview updates in real time as the admin types valid JSON (debounce ~300ms)
- When JSON has parse errors: preview retains last valid state, small warning banner shown above the preview card: "Fix JSON errors to update preview" — disappears when JSON is valid again
- Save button is disabled when the editor has JSON parse errors, with a tooltip: "Fix JSON errors before saving"

**Save and error feedback**
- Successful save: toast notification ("Theme saved"), dot badge clears, editor stays on the page
- PATCH failure (network error or backend validation error): toast error message with failure detail
- Discard: reverts editor content to last saved theme JSON (no toast needed)
- Navigation guard: `useBlocker` when editor content differs from last saved state — standard browser-style confirmation before leaving

**Backend admin API routes**
- New routes at `/admin/api/themes` (session-JWT-gated, tenant_admin role, thin layer over theme.service.ts)
- Operations: GET / (list), GET /:themeId (single), POST / (create), PATCH /:themeId (update name + config), DELETE /:themeId (archive), POST /:themeId/default (set default)
- Auth pattern mirrors `adminApiPassesRoutes` — `onRequest` hook checking `request.adminSession?.role === 'tenant_admin'`
- Must be registered in the admin-api plugin alongside the existing passes/tenants routes

### Claude's Discretion
- CodeMirror 6 extension configuration (JSON lang, linting, basic setup)
- Debounce implementation details (useDeferredValue vs setTimeout)
- Blank editor initial JSON for "New Theme" creation (reasonable default config structure)
- Exact toast library/component (Sonner or shadcn toast — whichever is already set up)
- Loading state on Save button during the PATCH mutation
- Empty state for the themes list (no themes created yet)

### Deferred Ideas (OUT OF SCOPE)
- Resizable split panes (shadcn Resizable) — explicitly deferred to v2.1+ (ENHANCE-01)
- Schema-aware JSON autocompletion (CodeMirror JSON schema plugin) — deferred to v2.1+ (ENHANCE-05)
- Bidirectional JSON↔form sync — deferred to v2.1+ (ENHANCE-03)
</user_constraints>

---

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| JSEDIT-01 | CodeMirror 6 JSON editor with syntax highlighting and lint errors, side-by-side with live pass preview | CodeMirror 6 package setup, jsonParseLinter, React integration pattern, debounced valid-JSON state, PassPreviewWidget wiring |
| JSEDIT-02 | Save with unsaved-changes indicator (dot badge), discard to revert, and navigation guard (useBlocker) | TanStack Router useBlocker API, dirty-state tracking via string comparison, useMutation for PATCH, Sonner for toast feedback |
</phase_requirements>

---

## Summary

Phase 13 builds the JSON theme editor — the first write-path UI in the tenant admin. It combines a CodeMirror 6 editor (new dependency) with the existing `PassPreviewWidget` from Phase 12, a new set of backend admin API routes (thin wrappers over the already-complete `theme.service.ts`), and standard TanStack Router/Query patterns already in use throughout the admin.

The backend work is straightforward: `adminApiThemesRoutes` follows the identical auth pattern as `adminApiPassesRoutes` (already read and understood) and delegates entirely to the six functions already in `theme.service.ts`. The registration point in `src/app.ts` is clear — one `fastify.register(adminApiThemesRoutes, { prefix: '/admin/api' })` call after the existing passes registration.

The frontend work centres on three new concerns: (1) mounting CodeMirror 6 as an uncontrolled editor whose document changes are observed via `EditorView.updateListener`, (2) tracking a `lastSaved` ref to compute dirty state without causing re-renders, and (3) wiring `useBlocker` from TanStack Router to guard navigation when dirty. No toast library is currently installed; Sonner is the correct choice (React 19 compatible, lightweight, minimal setup, shadcn-recommended).

**Primary recommendation:** Use raw `@codemirror` packages (not `@uiw/react-codemirror`) to keep the editor surface simple and avoid wrapper abstractions; mount via `useRef` + `useEffect`; track dirty state via string comparison against `lastSaved`; use Sonner for toasts.

---

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| codemirror | ^6.0.1 | `basicSetup` bundle + `EditorView` | Single package that provides the essential extension bundle |
| @codemirror/lang-json | ^6.0.2 | `json()` language support + `jsonParseLinter()` | Official CodeMirror JSON language package |
| @codemirror/lint | ^6.9.4 | `linter()` wrapper, `lintGutter()` | Official lint integration — wraps jsonParseLinter diagnostics |
| @codemirror/state | ^6.x | `EditorState` type (already pulled in by codemirror) | State management for view updates |
| @codemirror/view | ^6.x | `EditorView`, `ViewUpdate` types | DOM view (already pulled in by codemirror) |
| sonner | ^2.x | `toast()`, `<Toaster />` | React 19 compatible, shadcn-recommended, minimal setup |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| @tanstack/react-query | ^5.x (already installed) | `useMutation` for PATCH/POST/DELETE | All admin API mutations; already used in passes routes |
| @tanstack/react-router | ^1.x (already installed) | `useBlocker` for navigation guard | Protect against leaving with unsaved changes |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Raw @codemirror packages | @uiw/react-codemirror | uiw wrapper is convenient but adds abstractions; raw gives tighter lifecycle control and smaller surface |
| sonner | shadcn toast (Radix) | shadcn toast requires more boilerplate and a custom hook; sonner is 3 lines total |
| setTimeout debounce | useDeferredValue | `useDeferredValue` is concurrent-aware but CodeMirror updates happen outside React renders; `setTimeout` in the updateListener is the correct pattern here |

**Installation:**
```bash
cd admin && npm install codemirror @codemirror/lang-json @codemirror/lint sonner
```

---

## Architecture Patterns

### Recommended Project Structure
```
admin/src/routes/_tenant/
├── themes.tsx                  # layout route (Outlet passthrough, mirrors passes.tsx)
├── themes.index.tsx            # /themes list page
└── themes.$themeId.edit.tsx    # /themes/:themeId/edit — JSON editor page

admin/src/components/theme-editor/
└── JsonEditor.tsx              # CodeMirror wrapper component

src/routes/admin-api/
└── themes.ts                   # new Fastify route file
```

### Pattern 1: CodeMirror 6 Lifecycle in React

**What:** Mount CodeMirror as an unmanaged DOM component via `useRef` + `useEffect`. Never pass the document value as a React prop on re-render — instead, observe all changes via `EditorView.updateListener`.

**When to use:** Always. CodeMirror owns the document; React owns the component tree. Treating CodeMirror as a controlled input causes cascading dispatch loops.

**Example:**
```typescript
// Source: https://github.com/codemirror/lang-json + codemirror.net/docs/ref/
import { useEffect, useRef } from 'react';
import { EditorView, basicSetup } from 'codemirror';
import { EditorState } from '@codemirror/state';
import { json, jsonParseLinter } from '@codemirror/lang-json';
import { linter, lintGutter } from '@codemirror/lint';

interface JsonEditorProps {
  initialValue: string;
  onChange: (value: string, hasError: boolean) => void;
}

export function JsonEditor({ initialValue, onChange }: JsonEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    const view = new EditorView({
      state: EditorState.create({
        doc: initialValue,
        extensions: [
          basicSetup,
          json(),
          linter(jsonParseLinter()),
          lintGutter(),
          EditorView.updateListener.of((update) => {
            if (!update.docChanged) return;
            const text = update.state.doc.toString();
            const diagnostics = update.state.field(
              // check lint state — simplest: try JSON.parse
              // hasError = !isValidJson(text)
            );
            try {
              JSON.parse(text);
              onChange(text, false);
            } catch {
              onChange(text, true);
            }
          }),
          EditorView.theme({ '&': { height: '100%' } }),
        ],
      }),
      parent: containerRef.current,
    });

    viewRef.current = view;
    return () => view.destroy();
  }, []); // INTENTIONALLY empty — initialValue only seeds the editor once

  // To imperatively reset editor content (on Discard):
  // viewRef.current?.dispatch({
  //   changes: { from: 0, to: view.state.doc.length, insert: savedJson }
  // });

  return <div ref={containerRef} className="h-full overflow-auto" />;
}
```

**Key insight:** The `useEffect` dependency array is intentionally empty. `initialValue` is only used to seed the editor state at mount. Discard works via an imperative `view.dispatch()` transaction, not by re-mounting.

### Pattern 2: Dirty State Tracking (Zero Re-render)

**What:** Track `lastSaved` as a ref (not state) and compute `isDirty` in the editor's onChange callback. Only flip React state for the dot badge render.

**When to use:** For the Save button dot badge and `useBlocker` condition.

```typescript
// In the editor page component
const lastSavedRef = useRef<string>(theme.config); // from useQuery data
const [isDirty, setIsDirty] = useState(false);
const [editorValue, setEditorValue] = useState(theme.config);
const [hasJsonError, setHasJsonError] = useState(false);

function handleEditorChange(text: string, hasError: boolean) {
  setEditorValue(text);
  setHasJsonError(hasError);
  const dirty = text !== lastSavedRef.current;
  setIsDirty(dirty);
}
```

### Pattern 3: TanStack Router useBlocker

**What:** `useBlocker` with `shouldBlockFn` fires before any navigation when the condition returns true. Returns `{ status, proceed, reset }` — render a confirmation dialog when `status === 'blocked'`.

**API signature (TanStack Router v1):**
```typescript
const { status, proceed, reset } = useBlocker({
  shouldBlockFn: () => isDirty,
  withResolver: true,           // required to get proceed/reset
  enableBeforeUnload: true,     // also blocks tab close
});

// Render confirmation when blocked:
{status === 'blocked' && (
  <Dialog open>
    <DialogContent>
      <DialogTitle>Unsaved Changes</DialogTitle>
      <DialogDescription>
        You have unsaved changes. Leave without saving?
      </DialogDescription>
      <DialogFooter>
        <Button variant="outline" onClick={reset}>Stay</Button>
        <Button variant="destructive" onClick={proceed}>Leave</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
)}
```

### Pattern 4: Backend Admin API Route (Fastify)

**What:** New `adminApiThemesRoutes` function, mirrors `adminApiPassesRoutes` exactly.

```typescript
// src/routes/admin-api/themes.ts
import type { FastifyInstance } from 'fastify';
import {
  listThemes, getTheme, createTheme, updateTheme,
  archiveTheme, setDefaultTheme
} from '../../services/theme.service.js';
import { NotFoundError, ValidationError } from '../../lib/errors.js';

export async function adminApiThemesRoutes(fastify: FastifyInstance): Promise<void> {
  // Guard: tenant_admin only
  fastify.addHook('onRequest', async (request, reply) => {
    if (request.adminSession?.role !== 'tenant_admin') {
      return reply.code(403).send({ error: { code: 'FORBIDDEN', message: 'Tenant admin required' } });
    }
  });

  fastify.get('/themes', async (request, reply) => { /* listThemes */ });
  fastify.get('/themes/:themeId', async (request, reply) => { /* getTheme */ });
  fastify.post('/themes', async (request, reply) => { /* createTheme */ });
  fastify.patch('/themes/:themeId', async (request, reply) => { /* updateTheme */ });
  fastify.delete('/themes/:themeId', async (request, reply) => { /* archiveTheme */ });
  fastify.post('/themes/:themeId/default', async (request, reply) => { /* setDefaultTheme */ });
}
```

Registration in `src/app.ts` after the passes registration line:
```typescript
await fastify.register(adminApiThemesRoutes, { prefix: '/admin/api' });
```

### Pattern 5: Sonner Toast Setup

**What:** Install `<Toaster />` once in the root, call `toast()` anywhere.

```tsx
// admin/src/routes/__root.tsx — add Toaster
import { Toaster } from 'sonner';

export const Route = createRootRoute({
  component: () => (
    <>
      <Outlet />
      <Toaster position="bottom-right" richColors />
    </>
  ),
});
```

```typescript
// In any component:
import { toast } from 'sonner';
toast.success('Theme saved');
toast.error(`Save failed: ${error.message}`);
```

### Pattern 6: Debounced Preview Sync

**What:** The onChange callback from the editor runs on every keystroke. Updating `lastValidConfig` for the preview should be debounced to ~300ms.

```typescript
// Use a setTimeout ref — not useDeferredValue (CodeMirror is outside React's render cycle)
const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

function handleEditorChange(text: string, hasError: boolean) {
  setHasJsonError(hasError);
  setIsDirty(text !== lastSavedRef.current);

  if (!hasError) {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      try {
        setLastValidConfig(JSON.parse(text) as ThemeConfig);
      } catch { /* ignore */ }
    }, 300);
  }
}
```

### Anti-Patterns to Avoid

- **Treating CodeMirror as a controlled React input:** Do not pass `value` as a prop that triggers re-renders — this causes infinite dispatch loops when EditorView and React both try to own the same state.
- **Parsing JSON in the onChange and re-rendering on every keystroke:** debounce preview updates — do NOT call `setLastValidConfig` synchronously on every character.
- **Using `useEffect` to watch isDirty for useBlocker:** Pass `isDirty` directly as a closure in `shouldBlockFn` — the hook re-evaluates it on each navigation attempt.
- **Empty `initialValue` for new theme:** A blank textarea parses as invalid JSON immediately. Always seed with a minimal valid JSON object.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| JSON syntax highlighting | Custom textarea with highlight.js | `codemirror` + `@codemirror/lang-json` | Cursor positioning, selection, undo history are not trivial |
| JSON parse error display | Custom red border state | `linter(jsonParseLinter()) + lintGutter()` | Inline error markers, gutter icons, hover tooltips — free with the extension |
| Navigation confirmation | Custom `window.beforeunload` | `useBlocker` from TanStack Router | `beforeunload` doesn't fire for SPA route changes; `useBlocker` handles both |
| Toast notifications | Custom snackbar | `sonner` | 10 lines of setup, React 19 compatible, handles stacking and accessibility |
| Theme validation | Re-implementing platform constraints | `validateThemeConstraints()` in `theme.service.ts` | Already implemented and tested — call it from the admin API route handler |

**Key insight:** Every custom solution here has a well-tested library equivalent. The phase value is wiring them together, not rebuilding them.

---

## Common Pitfalls

### Pitfall 1: routeTree.gen.ts Must Be Regenerated After Adding Routes
**What goes wrong:** TypeScript compilation fails after adding new route files because `routeTree.gen.ts` is stale.
**Why it happens:** TanStack Router Vite plugin regenerates this file at build time, not at TypeScript check time.
**How to avoid:** CI build order must be `vite build` before `tsc -b`. Locally, run `npm run dev` once (or `vite build`) before running type checks. This is noted in STATE.md as a known concern.
**Warning signs:** TypeScript reports missing route types; `Link to="/themes"` shows no type match.

### Pitfall 2: CodeMirror useEffect Empty Dependency Array
**What goes wrong:** Adding `initialValue` to the `useEffect` deps causes the editor to be destroyed and re-created on every value change, losing cursor position, undo history, and triggering visual flicker.
**Why it happens:** `useEffect` re-runs when deps change — and if it creates a new EditorView each time, all editor state is lost.
**How to avoid:** The `useEffect` dependency array must be empty. `initialValue` seeds the initial `EditorState` only. Programmatic updates (Discard) use `view.dispatch()` transactions.
**Warning signs:** Cursor jumps to end after every keystroke; undo history is empty.

### Pitfall 3: Imperative Discard Pattern
**What goes wrong:** Discard is implemented by setting React state to the saved value and passing it as a prop, which then tries to re-initialize the CodeMirror view.
**Why it happens:** Treating the editor as a controlled component.
**How to avoid:** Discard calls `viewRef.current.dispatch({ changes: { from: 0, to: doc.length, insert: savedJson } })` directly. This is a transaction — CodeMirror handles it atomically.
**Warning signs:** Discard causes a flash or loses cursor position.

### Pitfall 4: useBlocker Without withResolver
**What goes wrong:** Navigation is blocked silently with no UI to proceed or cancel.
**Why it happens:** `withResolver: false` (the default) relies on the browser native confirm() dialog, which modern browsers may suppress in SPAs.
**How to avoid:** Always set `withResolver: true` and render a custom Dialog when `status === 'blocked'`.
**Warning signs:** Navigation is permanently blocked after the first blocked attempt.

### Pitfall 5: Preview Crashes on Partial JSON During Typing
**What goes wrong:** As the user types `{"positions":`, the JSON is transiently invalid — if `JSON.parse()` is called and the result passed to `PassPreviewWidget`, the component crashes.
**Why it happens:** `ThemeConfig` has required fields; passing a partial object throws renderer errors.
**How to avoid:** Only update `lastValidConfig` (the prop to PassPreviewWidget) when `JSON.parse()` succeeds AND the result satisfies the `ThemeConfig` shape (at minimum: `positions` and `colors` keys exist). Show the warning banner when the editor has errors.
**Warning signs:** Preview renders blank or throws an error mid-type.

### Pitfall 6: CodeMirror Bundle Size
**What goes wrong:** Naive import of `@uiw/react-codemirror` pulls in a large bundle including features not needed here.
**Why it happens:** The uiw wrapper has a wide dependency surface.
**How to avoid:** Use the raw `codemirror` + `@codemirror/lang-json` + `@codemirror/lint` packages. Vite tree-shakes them well.
**Warning signs:** Build output shows >500KB from codemirror entries.

### Pitfall 7: Backend — Confirm tenantId Scoping on All Routes
**What goes wrong:** Listing or modifying another tenant's themes.
**Why it happens:** Forgetting to scope queries with `req.adminSession.tenant_id` alongside `themeId`.
**How to avoid:** Mirror the `adminApiPassesRoutes` pattern exactly — all DB calls pass `tenantId` from `request.adminSession!.tenant_id!`. `theme.service.ts` functions already enforce tenant scoping via `withTenant`.
**Warning signs:** A tenant_admin can see or modify themes from another tenant.

---

## Code Examples

Verified patterns from official sources:

### CodeMirror 6 JSON + Linting Extension Stack
```typescript
// Source: https://github.com/codemirror/lang-json (official)
import { EditorView, basicSetup } from 'codemirror';
import { json, jsonParseLinter } from '@codemirror/lang-json';
import { linter, lintGutter } from '@codemirror/lint';

// Extensions array used in EditorState.create({ extensions: [...] })
const extensions = [
  basicSetup,
  json(),
  linter(jsonParseLinter()),
  lintGutter(),
  EditorView.updateListener.of((update) => {
    if (!update.docChanged) return;
    const text = update.state.doc.toString();
    // ... notify React
  }),
];
```

### TanStack Router useBlocker (withResolver pattern)
```typescript
// Source: https://tanstack.com/router/v1/docs/framework/react/api/router/useBlockerHook
import { useBlocker } from '@tanstack/react-router';

const { status, proceed, reset } = useBlocker({
  shouldBlockFn: () => isDirty,
  withResolver: true,
  enableBeforeUnload: true,
});
```

### useMutation for PATCH with Sonner feedback
```typescript
// Pattern matches existing passes.$passId.tsx mutation pattern
const saveMutation = useMutation({
  mutationFn: (body: { name: string; config: ThemeConfig }) =>
    apiFetch<{ theme: ThemeRecord }>(`/admin/api/themes/${themeId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  onSuccess: (data) => {
    lastSavedRef.current = JSON.stringify(data.theme.config, null, 2);
    setIsDirty(false);
    toast.success('Theme saved');
  },
  onError: (err) => toast.error(`Save failed: ${err.message}`),
});
```

### Default config for "New Theme"
```json
{
  "positions": {
    "header": [{ "field": "school_name" }],
    "primary": [{ "field": "last_name" }],
    "secondary": [
      { "field": "first_name" },
      { "field": "student_shortcode", "label": "ID" }
    ]
  },
  "colors": {
    "background": "#1a237e",
    "foreground": "#ffffff",
    "label": "#bbdefb"
  },
  "images": {}
}
```

### TanStack Router file-based route layout (mirrors passes pattern)
```
admin/src/routes/_tenant/
├── themes.tsx              → createFileRoute('/_tenant/themes') — layout, renders <Outlet />
├── themes.index.tsx        → createFileRoute('/_tenant/themes/') — list page
└── themes.$themeId.edit.tsx → createFileRoute('/_tenant/themes/$themeId/edit') — editor page
```

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Monaco Editor | CodeMirror 6 | v2.0 decision | Monaco is incompatible with React 19 stable; CodeMirror 6 is React-version-agnostic |
| @codemirror/basic-setup (separate package) | `basicSetup` exported from `codemirror` umbrella package | CodeMirror 6 stable | Import from `codemirror`, not `@codemirror/basic-setup` |
| `window.onbeforeunload` for SPA guards | `useBlocker` from TanStack Router | TanStack Router v1 | `onbeforeunload` only fires on full page unload, not SPA navigation |

**Deprecated/outdated:**
- `@codemirror/basic-setup` (standalone): the `basicSetup` extension now lives in the `codemirror` umbrella package. Import: `import { basicSetup } from 'codemirror'`.
- `@uiw/react-codemirror` wrapper: functional but unnecessary abstraction for this use case; raw packages preferred.

---

## Open Questions

1. **CodeMirror dark/light theme alignment with Tailwind v4**
   - What we know: CodeMirror ships with a default light theme in `basicSetup`. The admin UI uses Tailwind v4 — exact color palette not confirmed.
   - What's unclear: Whether the default CodeMirror light theme looks acceptable against the admin's existing background colors.
   - Recommendation: Start with the default theme; if mismatched, add `EditorView.theme({...})` inline. Do NOT add `@codemirror/theme-one-dark` by default (dark-only).

2. **Inline name editing: `<input>` vs `contenteditable` heading**
   - What we know: CONTEXT.md says "theme name is editable inline on the editor page." The existing admin uses `<Input>` from `@/components/ui/input`.
   - What's unclear: Whether it should look like a heading that becomes an input on click, or a visible input field always.
   - Recommendation: Use a plain `<Input>` rendered as the heading — simplest implementation, consistent with the existing admin UI aesthetic.

3. **POST /themes/:themeId/default — HTTP verb correctness**
   - What we know: CONTEXT.md specifies `POST /:themeId/default` for set-default.
   - What's unclear: Whether `PATCH /:themeId` with `{ isDefault: true }` would be cleaner REST. But the decision is locked.
   - Recommendation: Implement as specified; matches pattern of other admin routes that use POST for idempotent state-change actions.

---

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | vitest ^4.0.18 |
| Config file | `admin/vitest.config.ts` |
| Quick run command | `cd admin && npx vitest run src/lib/preview/` |
| Full suite command | `cd admin && npx vitest run` |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| JSEDIT-01 | CodeMirror editor renders with JSON lang and lint markers | manual-only | N/A — DOM-dependent, no jsdom configured | N/A |
| JSEDIT-01 | Live preview updates when valid JSON is typed | manual-only | N/A — requires mounted editor + preview | N/A |
| JSEDIT-01 | Preview retains last valid state on parse errors | manual-only | N/A — integration behavior | N/A |
| JSEDIT-02 | Dot badge appears when editor content differs from saved | manual-only | N/A — requires mounted component | N/A |
| JSEDIT-02 | useBlocker fires when navigating away with dirty state | manual-only | N/A — requires TanStack Router context | N/A |
| JSEDIT-02 | `adminApiThemesRoutes` — GET /themes returns tenant-scoped list | unit/integration | `cd .. && npx vitest run src/routes/admin-api/themes.test.ts -x` | ❌ Wave 0 |
| JSEDIT-02 | `adminApiThemesRoutes` — PATCH /themes/:id persists config | unit/integration | `cd .. && npx vitest run src/routes/admin-api/themes.test.ts -x` | ❌ Wave 0 |

**Note:** The frontend JSEDIT behaviors are UI/interaction behaviors that require a mounted DOM and live editor. Vitest is configured `environment: 'node'` (no jsdom) and there are no existing component tests in the admin. All frontend verification is manual. The backend route test file is the only Wave 0 automation gap.

### Sampling Rate
- **Per task commit:** `cd admin && npx vitest run` (existing renderer tests must stay green)
- **Per wave merge:** `cd admin && npx vitest run` + manual editor smoke test in browser
- **Phase gate:** Full suite green + manual editor/preview/save/discard/blocker walkthrough before `/gsd:verify-work`

### Wave 0 Gaps
- [ ] `src/routes/admin-api/themes.test.ts` — covers backend GET/POST/PATCH/DELETE/default routes (mirrors existing `passes.test.ts` pattern)

---

## Sources

### Primary (HIGH confidence)
- https://github.com/codemirror/lang-json — `json()`, `jsonParseLinter()` exports and usage confirmed
- https://codemirror.net/docs/ref/ — `basicSetup`, `EditorView`, `EditorState` API confirmed
- `src/routes/admin-api/passes.ts` (project file) — auth pattern verified directly
- `src/services/theme.service.ts` (project file) — all six service functions verified directly
- `src/app.ts` (project file) — registration point verified directly
- `admin/package.json` (project file) — confirmed CodeMirror not yet installed; sonner not installed

### Secondary (MEDIUM confidence)
- https://tanstack.com/router/v1/docs/framework/react/api/router/useBlockerHook — `useBlocker` API: `shouldBlockFn`, `withResolver`, `enableBeforeUnload`, `status/proceed/reset` (search-verified, docs redirect prevented direct fetch)
- https://sonner.emilkowal.ski/ — Sonner React 19 compatibility and `<Toaster>` / `toast()` API

### Tertiary (LOW confidence)
- Community blog posts on CodeMirror 6 React lifecycle (multiple sources agree on `useRef` + empty `useEffect` pattern)

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — packages verified via npm registry and official GitHub
- Architecture: HIGH — patterns derived from official CodeMirror docs and existing project code
- Pitfalls: HIGH — useEffect deps and controlled component pitfalls are well-documented in official CodeMirror discuss forum and directly observed in project patterns
- useBlocker API: MEDIUM — direct fetch of TanStack Router docs failed (redirect); API confirmed via multiple search sources that agree on the signature

**Research date:** 2026-03-17
**Valid until:** 2026-04-17 (stable libraries; CodeMirror 6 and TanStack Router v1 APIs are stable)
