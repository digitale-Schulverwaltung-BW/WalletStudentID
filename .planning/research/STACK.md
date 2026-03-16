# Technology Stack

**Project:** WalletStudentID
**Researched:** 2026-03-16 (v2.0 additions); 2026-03-13 (v1.5 additions); 2026-03-07 (v1.1); original 2026-03-03 (v1.0)
**Overall Confidence:** HIGH (web-verified 2026-03-16)

---

## v2.0 Stack Additions (Visual Editing — Get Visual milestone)

This section covers ONLY the new libraries required for the four v2.0 features:
1. Live pass preview widget (Apple and Google mockups, front/rear, tabbed UI)
2. JSON code editor with side-by-side live preview (theme config editing)
3. Form-based theme editor with live preview (no JSON required)
4. Pass field editing with live preview and push-to-device

The existing v1.5 frontend stack (React 19, Vite 6, TanStack Router v1, TanStack Query v5, Tailwind v4, shadcn/ui) is unchanged. No new backend packages are required for preview rendering — it is pure frontend.

---

### New Libraries for v2.0

#### JSON Code Editor

| Library | Version | Purpose | Why | Confidence |
|---------|---------|---------|-----|------------|
| @uiw/react-codemirror | ^4.25.8 | JSON code editor component | CodeMirror 6 React wrapper. Latest version 4.25.8, published 5 days ago (2026-03-11). Actively maintained. ESM-native, tree-shakes to ~250KB gzipped for a minimal JSON-only setup. Ships first-class React hooks (no class components). Directly composable inside existing React/Tailwind layout. | HIGH (verified: 4.25.8 on npm 2026-03-16) |
| @codemirror/lang-json | ^6.0.2 | JSON syntax highlighting + bracket matching | The official JSON language extension for CodeMirror 6. Provides parse-error underlining, syntax coloring, and bracket matching for JSON editing. Latest: 6.0.2. | HIGH (verified: 6.0.2 on npm 2026-03-16) |

**Why CodeMirror 6 over Monaco Editor:**

Monaco Editor (`@monaco-editor/react`) ships ~2.4MB gzipped even when optimized, and the stable v4.7.0 release does NOT list React 19 as a supported peer dependency — only v4.7.0-rc.0 (a pre-release) adds React 19 peer support. CodeMirror 6 via `@uiw/react-codemirror` is:
- React 19 compatible (stable, not RC)
- ~10x smaller bundle for JSON-only editing (250KB vs 2.4MB gzipped)
- Fully ESM/Vite-native with Rollup tree-shaking
- Functionally sufficient: JSON syntax highlight, parse errors, bracket matching, line numbers — everything needed for theme config editing

Monaco's IntelliSense and language server features are valuable for IDE-grade experiences; they are unnecessary for a JSON theme config editor. Several major products (Sourcegraph, Replit) have migrated from Monaco to CodeMirror specifically to reduce bundle size — a 43% download reduction in Sourcegraph's case.

**Why not a `<textarea>` with syntax highlight library (Prism, highlight.js):** These are read-only highlighters, not editors. They do not provide parse-error feedback or cursor-aware editing, which is essential for JSON editing UX.

---

#### Form-Based Theme Editor

| Library | Version | Purpose | Why | Confidence |
|---------|---------|---------|-----|------------|
| react-hook-form | ^7.71.2 | Form state management for theme editor | Latest stable: 7.71.2 (published 24 days ago). React 19 compatible (stable, no RC caveat). The form-based theme editor has 20+ fields (text inputs, dropdowns, color pickers, URL inputs) across logical groups (positions, colors, images). `react-hook-form` provides uncontrolled field registration with `watch()` for derived live preview — this is the correct pattern. Preview updates on every keystroke via `watch()` without re-rendering the entire form. | HIGH (verified: 7.71.2 on npm 2026-03-16) |
| @hookform/resolvers | ^5.2.2 | Zod schema validation for form | Bridges `react-hook-form` with Zod v4. Latest: 5.2.2. Supports automatic detection of Zod v3 vs v4 schemas. Required for typed validation of theme config fields (hex color format, valid URL format, numeric range for positions). | HIGH (verified: 5.2.2 on npm 2026-03-16) |
| zod | ^4.3.6 | Schema definition and validation | Latest stable: 4.3.6. Zod v4 is 14x faster than v3 for string parsing and dramatically reduces TypeScript instantiation overhead. The theme config schema already exists as a TypeScript type on the backend; Zod v4 provides the corresponding runtime validator for the frontend form. | HIGH (verified: 4.3.6 on npm 2026-03-16) |

**Why react-hook-form over React 19 built-in form actions for this use case:**

React 19's `useActionState` and `<form action={...}>` are excellent for simple submission forms (the login form in v1.5 correctly uses them). The theme editor is a different class of problem: it has 20+ fields across grouped sections, real-time derived state (the preview must update on every change, not on submit), and complex cross-field relationships (positions depend on pass type). `react-hook-form`'s `watch()` subscription model is the right primitive for this pattern — it produces per-field change notifications without full form re-renders. Using `useActionState` here would require manual `useState` for every field or a complex `useReducer`, eliminating the benefit.

**shadcn/ui Form integration note:** As of October 2025, shadcn/ui ships a `<Field>` component family that decouples layout from form state management. The existing `<Form>` wrapper (v1.5 login form) works with `react-hook-form`'s `<Controller>`. The theme editor should use `<Field>` + `react-hook-form` `<Controller>` for select/combobox inputs, and plain `register()` for text/number inputs. No changes to existing shadcn components are needed.

---

#### Pass Preview Widget

| Library | Version | Purpose | Why | Confidence |
|---------|---------|---------|-----|------------|
| (none — custom component) | — | Apple/Google pass mockup rendering | No maintained npm library exists that renders Apple or Google Wallet pass data as an HTML/CSS visual mockup from a `pass.json`-shaped object. The three npm search results that appeared are either React Native libraries (device-level integration, not HTML rendering), archived repos, or unrelated to visual rendering. The pass preview is a bespoke React component: a styled `<div>` tree matching the Apple Wallet generic pass visual spec (card dimensions, field layout, color variables from `backgroundColor`/`foregroundColor`/`labelColor`, barcode placeholder, logo image). | HIGH (absence confirmed via npm search 2026-03-16) |

**Preview rendering approach — custom component, no library:**

The Apple Wallet generic pass has a well-documented visual structure from Apple's PassKit documentation:
- Fixed card aspect ratio (~85.6mm × 54mm — standard credit card, 1.586:1)
- Header fields row, primary fields, secondary fields, auxiliary fields, back fields
- `backgroundColor`, `foregroundColor`, `labelColor` map directly to CSS custom properties
- Logo, thumbnail, strip images render as `<img>` tags with object-fit cover

The Google Wallet generic pass has a simpler two-row layout:
- Card header (logo + issuer name), hero image, title row, text modules
- Color fields map to CSS variables

Both can be rendered as pure CSS/React components driven by a `PassPreviewProps` interface derived from the existing theme config shape. The component takes the current form state as props and re-renders on every `watch()` change — no additional library needed.

**Tabbed UI (Apple / Google):** Implemented using the existing `@radix-ui/react-tabs` component already installed in `admin/package.json` (v1.1.13). No new dependency.

**Color display:** Existing shadcn/ui `<Input type="color">` is sufficient for hex color fields in the form editor. No color picker library needed.

---

#### Radix UI Additions (shadcn/ui components)

The form-based theme editor requires two shadcn/ui components not yet installed in the admin workspace:

| Component | Radix Package | Purpose | Already Installed? |
|-----------|--------------|---------|-------------------|
| Select | @radix-ui/react-select | Dropdown for pass type, field alignment, font selection | No — add via shadcn CLI |
| Slider | @radix-ui/react-slider | Numeric range input for position offsets | No — add via shadcn CLI |

Install via shadcn CLI (not direct npm — shadcn copies the component source):
```bash
cd admin
npx shadcn@latest add select slider
```

This installs `@radix-ui/react-select` and `@radix-ui/react-slider` as `admin/` dependencies automatically.

---

### What NOT to Add for v2.0

| Library | Why Excluded |
|---------|-------------|
| @monaco-editor/react | React 19 support is only in a pre-release (v4.7.0-rc.0). Bundle weight: ~2.4MB gzipped — 10x CodeMirror for JSON-only editing. CodeMirror 6 covers all required JSON editing features. |
| react-jsonschema-form (RJSF) | Auto-generates forms from JSON Schema. Appealing but wrong abstraction: the theme config form needs custom grouping, contextual help text, conditional field visibility, and a live preview wired to `watch()`. RJSF's generated form is too rigid; the custom form + react-hook-form gives full control. |
| monaco-editor (core, no wrapper) | Same weight problem as the wrapper. Without `@monaco-editor/react`, integrating the core monaco-editor with Vite requires custom webpack/worker configuration that is explicitly out of scope for Vite projects. |
| codemirror-json-schema | Provides JSON Schema autocomplete/hover in CodeMirror. Valuable for IDE-grade experiences; unnecessary for a theme config editor where the fields are already surfaced in the form UI above the code editor. Adds ~100KB for no UX benefit here. |
| react-colorful | Lightweight color picker (2KB). Not needed — `<Input type="color">` + a hex text input covers the color field UX. Add only if product feedback demands a HSL/RGB interface. |
| immer | Immutable state updates for complex nested state. The theme config preview state is derived from `react-hook-form`'s `watch()` output — there is no separate mutable preview state object to manage. Not needed. |
| Storybook | No component design system work; this is an internal admin tool. Storybook adds CI overhead for zero user-facing benefit. |
| React DnD / dnd-kit | Drag-and-drop field reordering. Not in v2.0 scope; pass fields have fixed positions defined by Apple/Google spec. |

---

### Integration Points with Existing Stack

**TanStack Router v1 (existing):** The theme editor and pass editor will be new routes added to the existing `admin/src/routes/` file-based routing tree. No router changes needed. The live preview is in-route state, not a separate route.

**TanStack Query v5 (existing):** Theme save mutations use `useMutation` + `invalidateQueries` (same pattern as v1.5 credential uploads). The push-to-device action (pass field editing) is also a `useMutation` that calls the existing APNs push endpoint.

**Tailwind v4 (existing):** Pass preview component uses inline style for dynamic colors (`backgroundColor`, `foregroundColor`, `labelColor`) since these are runtime values from form state. Static layout uses Tailwind utility classes. The `@apply` limitation in Tailwind v4 (can't use `@apply` with CSS variable tokens) does not affect this approach since the preview uses inline styles for dynamic values.

**shadcn/ui (existing):** The split-pane layout (editor + preview side by side) uses CSS grid via Tailwind — no new layout library needed. The existing `<Tabs>` component (already installed: `@radix-ui/react-tabs`) handles Apple/Google preview tab switching.

**Zustand v5 (existing):** No new Zustand stores needed. Live preview state is local to the editor component, derived from `react-hook-form`'s `watch()`. The existing auth store is unchanged.

**Fastify backend (existing):** Two new endpoints are needed (not library additions):
- `PATCH /admin/api/tenants/:tenantId/themes/:themeId` — saves updated theme config (reuses existing theme update logic in `themes.ts`)
- `POST /admin/api/passes/:passId/push` — triggers APNs push to registered devices (reuses `@parse/node-apn` already in place)

---

### Installation (v2.0 net-new, in admin/ workspace)

```bash
cd admin

# JSON code editor
npm install @uiw/react-codemirror @codemirror/lang-json

# Form state + validation
npm install react-hook-form @hookform/resolvers zod

# shadcn/ui components (copies source, also installs Radix peer deps)
npx shadcn@latest add select slider
```

Backend — no new packages required.

---

### Version Verification (2026-03-16)

| Package | Verified Version | Source | Confidence |
|---------|-----------------|--------|------------|
| @uiw/react-codemirror | 4.25.8 | npm search result, "published 5 days ago" | HIGH |
| @codemirror/lang-json | 6.0.2 | npm search result, confirmed stable | HIGH |
| react-hook-form | 7.71.2 | npm search result, "published 24 days ago" | HIGH |
| @hookform/resolvers | 5.2.2 | npm search result, Zod v3+v4 auto-detect | HIGH |
| zod | 4.3.6 | npm search result, "published a month ago" | HIGH |
| @monaco-editor/react | 4.7.0 stable / 4.7.0-rc.0 RC | npm search results (multiple sources confirm) | HIGH — excluded due to React 19 RC-only and bundle size |

---

## v1.5 Stack Additions (Admin Web UI)

This section covers ONLY the new libraries required for the React + Vite admin SPA embedded in Fastify. The existing v1.0/v1.1 stack is unchanged.

### New Libraries for v1.5

#### Server-Side (Fastify additions)

| Library | Version | Purpose | Why | Confidence |
|---------|---------|---------|-----|------------|
| @fastify/static | ^9.0.0 | Serve built Vite assets + SPA fallback | The standard Fastify plugin for static file serving. v9 is the current release, compatible with Fastify 5. Handles `Content-Type` headers correctly for JS/CSS. | HIGH (verified: 9.0.0 on npm, 2 months ago) |
| @fastify/cookie | ^11.x | Read/write cookies for admin session token | Required if the auth token is stored as an httpOnly cookie (the secure approach for browser-facing admin). Integrates directly with Fastify 5 request/reply. | MEDIUM (existing Fastify 5 ecosystem, version needs confirmation) |

#### Frontend (separate `admin/` workspace)

| Library | Version | Purpose | Why | Confidence |
|---------|---------|---------|-----|------------|
| React | ^19.1.0 | UI framework | Latest stable React 19.x (19.2.3 as of Dec 2025). New hooks (useActionState, useOptimistic) reduce boilerplate in forms. TanStack Query v5 and shadcn/ui both target React 18+, fully compatible with 19. | HIGH (verified: 19.2.3 on github.com/facebook/react) |
| Vite | ^6.x | Build tool + dev server | Vite 6 is the current LTS-equivalent for React SPAs in 2025. Vite 7/8 dropped Node 18 and introduced breaking changes; Vite 6 is stable and widely supported. @vitejs/plugin-react ships SWC-based Fast Refresh — no Babel needed. | HIGH (verified: Vite 6.x still actively supported; Vite 7 requires Node >=20.19+/22.12+) |
| @vitejs/plugin-react | ^4.x | SWC-based React Fast Refresh for Vite | Ships with SWC transformer by default in v4. No Babel dependency. Aligns with the project's existing tsup/SWC build approach. | HIGH |
| TypeScript | ^5.x | Type safety for frontend code | Already in the project. Reuse the same TypeScript version. | HIGH (already installed: ^5.9.3) |

**Why Vite 6 over Vite 7/8:** The project targets Node 22, which satisfies Vite 7's requirements, but Vite 7/8 has fewer community resources and templates. Vite 6 is the stable baseline with maximum ecosystem compatibility (shadcn/ui scaffolding, TanStack Query docs, etc. all show Vite 6 examples). Upgrade is trivial once needed.

#### UI Components

| Library | Version | Purpose | Why | Confidence |
|---------|---------|---------|-----|------------|
| shadcn/ui | latest (CLI-installed) | Component library | Not a traditional npm package — CLI copies components into your source tree. You own the code. Tailwind CSS + Radix UI primitives. Ships a `DataTable` built on TanStack Table v8, which is exactly what the pass list view needs (sortable, filterable, paginated). First-class TypeScript. No bundle size penalty for unused components. | HIGH (active project, major community adoption 2024-2026) |
| Tailwind CSS | ^4.x | Utility CSS (peer of shadcn/ui) | Required by shadcn/ui. Tailwind 4 ships with the new Vite plugin (`@tailwindcss/vite`) instead of PostCSS, which aligns with the Vite-first setup. Zero runtime CSS-in-JS overhead. | HIGH (verified: Tailwind 4 released Jan 2025) |
| @tailwindcss/vite | ^4.x | Tailwind Vite integration | Replaces the old PostCSS configuration for Tailwind 4. Single Vite plugin, no postcss.config.js needed. | HIGH |
| lucide-react | ^0.x | Icon set (shadcn/ui default) | shadcn/ui ships with lucide-react icons. Consistent icon language across all components. Tree-shakeable. | HIGH |

**Why not Ant Design:** Heavy bundle (~1.2MB), opinionated enterprise aesthetic that clashes with modern design systems, harder to customize without CSS-in-JS overrides. Overkill for an internal admin UI.

**Why not Mantine:** Good library, but shadcn/ui's copy-paste model means zero dependency drift and full customizability for a long-lived internal tool. Mantine adds a version-locked dependency; shadcn/ui does not.

**Why not MUI (Material UI):** Same bundle weight concern as Ant Design. Google Material aesthetic is dated for internal tools.

#### Data Fetching + State Management

| Library | Version | Purpose | Why | Confidence |
|---------|---------|---------|-----|------------|
| @tanstack/react-query | ^5.90 | Server state (API calls, caching, background refresh) | The standard for managing API data in React SPAs in 2025. Handles loading/error/success states, caching, window-focus refetching, and pagination out of the box. v5 is ~20% smaller than v4. Used alongside shadcn/ui DataTable for paginated pass lists. | HIGH (verified: 5.90.21 on npm) |
| @tanstack/react-query-devtools | ^5.x | Dev-time query inspection | Zero production cost (tree-shaken in prod builds). Essential for debugging cache invalidation during development. | HIGH |
| Zustand | ^5.0 | Client state (auth token, UI state, filters) | Minimal global state is needed: the auth token (or a flag that the user is authenticated), active tenant context for platform admins, and perhaps filter state that needs to survive route changes. Zustand v5 dropped React <18 support and uses native `useSyncExternalStore`. API is extremely simple. | HIGH (verified: v5.0.12 on npm 2026-03-16) |

**What NOT to add for state management:**

- Redux / Redux Toolkit: complete overkill for the small client-state surface of this admin UI.
- Jotai: fine library but adds no value over Zustand + TanStack Query for this use case.
- React Context for server data: anti-pattern. TanStack Query owns server state entirely.

#### Routing

| Library | Version | Purpose | Why | Confidence |
|---------|---------|---------|-----|------------|
| @tanstack/react-router | ^1.166.8 | Client-side SPA routing | Already installed in admin/package.json. Type-safe URL params + validateSearch; beforeLoad guards for role-gating. The v1.5 research suggested React Router but implementation settled on TanStack Router. | HIGH (verified: already in admin/package.json) |

---

### Authentication Wiring: Bearer Token from Frontend to Fastify

The existing Fastify auth system uses API key authentication (Argon2 hash lookup). For the admin UI, a **new** auth mechanism is needed that is separate from the SIS service-to-service API keys.

**Recommended approach: httpOnly cookie storing a short-lived token**

The admin UI login flow:
1. Frontend POSTs `{ key: "PLATFORM_ADMIN_KEY" }` or `{ key: "<tenant-api-key>" }` to `POST /admin/api/auth/login`.
2. Fastify validates the key (same Argon2 lookup as existing auth, but against a new "admin session" validator), then sets an httpOnly, Secure, SameSite=Strict cookie containing a short-lived signed token (e.g., a `jsonwebtoken` JWT, reusing the existing `jsonwebtoken` package).
3. All subsequent admin API requests (`/admin/api/*`) read the cookie automatically — no `Authorization` header management needed in the frontend JS.
4. Fastify verifies the JWT from the cookie via a `preHandler` hook scoped to the `/admin/api` prefix plugin.
5. Frontend holds no token in JS memory or localStorage. This eliminates XSS token theft.

**Why cookie over `Authorization: Bearer` header from localStorage:**
- `localStorage` is accessible to any JS running in the page. XSS = stolen token.
- httpOnly cookies are invisible to JavaScript. XSS cannot steal them.
- The admin UI is served from the same origin as the API (`/admin`), so SameSite=Strict prevents CSRF effectively.
- The existing `jsonwebtoken` package handles JWT signing — no new auth library needed.

**Required new Fastify packages for this flow:**
- `@fastify/cookie` — to set/read httpOnly cookies on login responses.
- No other auth library is needed. The JWT validation is a simple `jwt.verify()` call in a preHandler hook, reusing the existing `jsonwebtoken` package.

**Admin role encoding:**
- JWT payload: `{ role: "platform_admin" | "tenant_admin", tenantId?: string, exp: <short TTL, e.g. 8h> }`
- The preHandler hook sets `request.adminUser = { role, tenantId }` for downstream route handlers to use.

**CSRF protection:**
- `SameSite=Strict` on the cookie prevents cross-origin form submissions.
- For added defense, include a `X-Requested-With: XMLHttpRequest` header check in the preHandler hook (the admin SPA always sets this; a third-party site's form POST will not).

---

### Fastify Static File Serving Pattern

Register `@fastify/static` within an encapsulated plugin scoped to `/admin`:

```typescript
// Pseudo-structure — implementation detail, not final code
fastify.register(async (adminApp) => {
  // Serve built Vite assets
  adminApp.register(staticPlugin, {
    root: path.join(__dirname, '../admin/dist'),
    prefix: '/admin/',
    wildcard: false,  // Required for SPA fallback to work
  });

  // SPA fallback: unknown paths under /admin/* serve index.html
  // so React Router handles routing client-side
  adminApp.setNotFoundHandler((_req, reply) => {
    return reply.sendFile('index.html');
  });

  // Admin API routes registered in same encapsulated context
  adminApp.register(adminApiRoutes, { prefix: '/api' });
}, { prefix: '/admin' });
```

Key points:
- `wildcard: false` is required when using `setNotFoundHandler` for SPA fallback inside an encapsulated context (documented in fastify-static README).
- The Vite build output goes to `admin/dist/` in the project root — keep it outside `src/`.
- The dev workflow uses `vite dev` on a separate port with proxy to Fastify; production serves from `@fastify/static`.
- Fastify's existing routes (`/v1/*`) are unaffected — the `/admin` prefix is isolated.

---

### What NOT to Add

| Library | Why Excluded |
|---------|-------------|
| @fastify/vite (fastify-vite) | For SSR integration. This project needs a static SPA build, not SSR. @fastify/static is sufficient and simpler. |
| Next.js / Remix | Server-side rendering frameworks. The admin UI is a small internal tool; a full SSR framework adds unnecessary complexity and a separate Node process. |
| Redux Toolkit | Client state surface is tiny (auth status, active tenant). Zustand + TanStack Query covers it with far less boilerplate. |
| Axios | The project already uses native `fetch()` everywhere (including the Google Wallet workaround). TanStack Query's `queryFn` works directly with `fetch()`. No new HTTP client needed. |
| react-hook-form | Only needed if forms are complex (many fields, cross-field validation). Admin forms here are simple (login form, credential upload). React 19's built-in form actions + `useActionState` are sufficient. Add if complexity grows. |
| @tanstack/react-table (direct) | shadcn/ui's DataTable already wraps TanStack Table v8. Do not install @tanstack/react-table separately — it comes through shadcn/ui's data-table component. |
| Storybook | No component library design work needed. This is an internal tool. Storybook adds meaningful CI/CD overhead for zero user-facing benefit here. |

---

### Directory Structure

```
walletstudentid/
├── src/                        # Existing Fastify backend (unchanged)
│   ├── server.ts
│   ├── routes/
│   │   └── admin/              # NEW: admin API routes (/admin/api/*)
│   └── ...
├── admin/                      # NEW: React + Vite SPA workspace
│   ├── index.html
│   ├── vite.config.ts
│   ├── tsconfig.json
│   ├── src/
│   │   ├── main.tsx
│   │   ├── App.tsx
│   │   ├── routes/             # TanStack Router file-based routes
│   │   ├── components/         # shadcn/ui + custom components
│   │   │   └── pass-preview/   # NEW v2.0: Apple + Google pass mockup components
│   │   ├── lib/
│   │   │   ├── api.ts          # fetch() wrapper pointing to /admin/api
│   │   │   └── queryClient.ts  # TanStack Query client setup
│   │   └── store/              # Zustand stores (auth, ui)
│   └── dist/                   # Vite build output (gitignored)
└── package.json                # Existing backend package.json (unchanged)
```

---

### Installation (v1.5 net-new)

```bash
# Backend additions (in project root)
npm install @fastify/static @fastify/cookie

# Frontend (in admin/ workspace — separate package.json)
cd admin
npm create vite@6 . -- --template react-ts
npm install @tanstack/react-query @tanstack/react-query-devtools
npm install zustand
npm install -D tailwindcss@4 @tailwindcss/vite

# shadcn/ui (run after Tailwind setup)
npx shadcn@latest init
# Then add components as needed:
npx shadcn@latest add table button input badge dialog sheet
```

---

### Configuration Requirements (v1.5)

New environment variables needed:

```
# Admin UI JWT signing secret (short-lived session tokens)
ADMIN_JWT_SECRET=<random 32+ byte hex string>

# Admin JWT TTL (e.g. 8 hours)
ADMIN_JWT_TTL=28800

# Cookie settings (set secure=true in production)
ADMIN_COOKIE_SECURE=true
```

The `PLATFORM_ADMIN_KEY` is assumed to be an existing env var (a raw secret that serves as the platform admin password). The login route validates this directly.

---

### Version Verification (2026-03-13)

| Package | Verified Version | Status |
|---------|-----------------|--------|
| @fastify/static | 9.0.0 | VERIFIED via npm search (published 2 months ago, Fastify 5 compatible) |
| React | 19.2.3 | VERIFIED via github.com/facebook/react releases (Dec 2025) |
| Vite | 6.x (still active LTS) | VERIFIED — Vite 6 receives security patches; Vite 7/8 are newer but Vite 6 is stable default |
| @tanstack/react-query | 5.90.21 | VERIFIED via npm (published ~1 month ago) |
| Zustand | 5.0.12 | VERIFIED — v5.0.12 on npm (2026-03-16) |
| shadcn/ui | CLI-based (no version pin) | HIGH confidence — most popular React UI library in 2025 |
| Tailwind CSS | 4.x | HIGH confidence — Tailwind 4 released Jan 2025 |

---

## Full Stack Diagram (v2.0 — current)

```
Browser (admin user)
      |
      | HTTP (same origin)
      v
Fastify (existing server) ← Docker container
      |
      +---> /v1/* (existing SIS API — unchanged)
      |       - API key auth (Argon2 lookup)
      |       - Pass CRUD, bulk ops, cert alerts
      |
      +---> /admin/api/* (existing admin REST API)
      |       - POST /auth/login → httpOnly JWT cookie
      |       - preHandler hook: verify JWT cookie → req.adminUser
      |       - Tenant CRUD, pass list, credential mgmt, job monitoring
      |       - PATCH /tenants/:id/themes/:themeId  ← NEW v2.0
      |       - POST /passes/:passId/push           ← NEW v2.0
      |
      +---> /admin/* (@fastify/static → admin/dist/)
              - React 19 SPA (TanStack Router, TanStack Query, Zustand)
              - shadcn/ui + Tailwind CSS components
              - @uiw/react-codemirror (JSON editor)         ← NEW v2.0
              - react-hook-form + zod (theme form editor)   ← NEW v2.0
              - PassPreview components (custom, no library) ← NEW v2.0
              - SPA fallback: unknown paths → index.html

admin/ (separate npm workspace — NOT in Docker image at runtime)
      - Vite 6 build tool
      - Outputs to admin/dist/ which IS included in Docker image
```

---

## v1.1 Stack Additions (Bulk Operations + Cert Alerting)

This section covers the NEW libraries required for v1.1. Existing validated v1.0 stack is below.

### New Libraries for v1.1

| Library | Version | Purpose | Why | Confidence |
|---------|---------|---------|-----|------------|
| pg-boss | ^10.x | Async job queue for bulk pass operations | PostgreSQL-native queue using SKIP LOCKED for exactly-once delivery. No Redis needed. Built-in TypeScript types. v10 requires Node.js >=20 (v12 requires >=22.12 — see version note). | MEDIUM (version pinning needs verification) |
| nodemailer | ^8.0 | Email notifications for cert expiration alerts | Industry standard Node.js mailer. Supports any SMTP. Works in ESM. No Fastify plugin needed — use directly. v8 is the current major. | HIGH (verified: 8.0.1 on npm) |
| @types/nodemailer | ^7.0 | TypeScript types for nodemailer | Community-maintained DefinitelyTyped package. Current: 7.0.11. | HIGH (verified: 7.0.11 on npm) |

**What NOT to add:**

| Library | Why Excluded |
|---------|-------------|
| Redis / BullMQ | Adds infra dependency (Redis server) for a load that PostgreSQL handles adequately. Bulk pass operations are low-frequency (hundreds per batch, not thousands/second). pg-boss eliminates this. |
| @fastify/schedule | Project already has node-cron 4.2.1. @fastify/schedule (toad-scheduler) provides no advantage over direct node-cron usage for once-daily cert checks. |
| node-cron (new install) | Already present in package.json at ^4.2.1 with @types/node-cron ^3.0.11. No change needed. |
| node-forge (new install) | Already present in package.json at ^1.3.3. Use `forge.pki.certificateFromPem().validity.notAfter` for cert expiry extraction. No new library needed. |

### How the v1.1 Libraries Integrate with Existing Stack

**Bulk pass operations (pg-boss):**
- pg-boss manages its own schema in a separate `pgboss` PostgreSQL schema within the same database.
- Connect pg-boss using the same PostgreSQL connection string as Drizzle — no second database needed.
- pg-boss uses the `pg` client internally (same driver underlying Drizzle's `postgres` package).
- Worker processes fetch jobs from pg-boss queue, call the existing `pass.service.ts` for each pass in the batch.
- Fastify route handler enqueues the batch job and returns a `202 Accepted` with a job ID immediately.
- Clients poll `GET /v1/jobs/:jobId` for status (pg-boss provides job state: created, active, completed, failed).

**Certificate expiration alerting (node-cron + node-forge + nodemailer):**
- node-cron 4.2.1 schedules a daily check (already installed).
- The checker queries the `credentials` table for all tenants, decrypts Apple p12 with existing AES-256-GCM logic, then uses `node-forge` `forge.pki.certificateFromPem()` to read `cert.validity.notAfter`.
- Days until expiry = `Math.floor((notAfter.getTime() - Date.now()) / 86_400_000)`.
- At 60, 30, and 7 day thresholds, send email via nodemailer to the tenant's `contact_email`.
- Alert state stored in a new `cert_alerts` database table (tracks last alert sent per threshold to avoid duplicates).

### Version Note: pg-boss Node.js Requirement

pg-boss v12 (current latest at 12.14.0) requires Node.js >=22.12.0. pg-boss v10 requires Node.js >=20. The project targets Node 22 (per STACK.md v1.0), but the exact patch version of Node 22 used in the Docker image matters:

- If Docker base image is `node:22-alpine` (which pulls 22.x.x latest), verify it is >=22.12.0 before using pg-boss v12.
- If uncertain, pin to pg-boss ^10.x — it is fully capable for this use case and stable.
- pg-boss v10 API is essentially the same as v12 for queue/worker/fetch patterns.

**Recommendation:** Start with pg-boss ^10.x. Upgrade to ^12 once the Node 22.12+ base image is confirmed in the Dockerfile.

### Installation (v1.1 additions only)

```bash
# Job queue (no Redis required)
npm install pg-boss@^10

# Email notifications
npm install nodemailer
npm install -D @types/nodemailer
```

### Configuration Requirements (v1.1)

New environment variables needed:

```
# Email (for cert expiration alerts)
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_USER=alerts@example.com
SMTP_PASS=...
SMTP_FROM="WalletStudentID Alerts <alerts@example.com>"

# Job queue (reuses existing DATABASE_URL — no new var needed)
# pg-boss auto-creates its schema on first start
```

---

## v1.0 Stack (Validated)

### Runtime & Language

| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| Node.js | 22 LTS | Runtime | Best wallet pass library ecosystem (passkit-generator is Node-native). Async I/O ideal for an API that does file signing and HTTP calls to Google. TypeScript support excellent. | HIGH |
| TypeScript | ~5.5+ | Language | Type safety critical for multi-tenant credential handling and complex pass schema mapping. Prevents class of bugs around pass field mapping. | HIGH |

**Why not Python:** Python wallet pass libraries (wallet-py3, edutap.wallet_*) are less mature, fewer downloads, and smaller community. Django/Flask add overhead for what is fundamentally a stateless API.

**Why not Go:** Go has no established wallet pass library. You would need to implement .pkpass ZIP signing from scratch (doable but unnecessary work). The ecosystem just is not there.

**Why not Rust:** Same problem as Go but worse -- zero wallet pass ecosystem. Overkill for an API that is I/O bound, not CPU bound.

### Core Framework

| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| Fastify | 5.7.x | HTTP framework | Faster than Express, built-in schema validation (Ajv), first-class TypeScript, plugin architecture maps cleanly to multi-tenant middleware. Excellent for APIs that never serve HTML. | HIGH (verified: 5.7.4 on npm) |

**Why not Express:** Express 5 has been in beta for years. Fastify is the modern Node.js API framework -- faster, better TypeScript support, built-in validation, structured plugin system. Express is legacy for new projects in 2025/2026.

**Why not NestJS:** Too much abstraction for this project. NestJS shines for large teams and complex domain models. WalletStudentID is a focused API -- Fastify's plugin system provides enough structure without the decorator/module ceremony.

**Why not Hono:** Hono is excellent for edge/serverless. This project needs long-running processes (Apple push notifications) and Docker deployment -- Fastify is the better fit for traditional server deployments.

### Apple Wallet (.pkpass Generation)

| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| passkit-generator | 3.5.x | .pkpass creation and signing | The dominant Node.js library for Apple Wallet passes. Handles the full .pkpass spec: JSON manifest, SHA hashing, PKCS#7 signing, ZIP bundling. Supports all pass types including generic (needed for student IDs). Actively maintained. API: `new PKPass(buffers, certificates, props)` with `.getAsBuffer()` export. | HIGH (verified: 3.5.7 on npm) |

**Critical notes on passkit-generator:**
- Handles the complex .pkpass signing flow: creates manifest.json with SHA-1 hashes, signs with your Pass Type ID certificate using PKCS#7/CMS, bundles into .pkpass ZIP
- Supports pass personalization (NFC, relevant for future)
- Requires node-forge or openssl bindings internally for certificate operations
- Pass model templates can be defined as directories or in-memory -- supports the theme system naturally
- Supports Web Service API (device registration, pass updates) which maps to the callback endpoint requirement

**Why not do-it-yourself:** The .pkpass format involves precise ZIP structure, SHA-1 manifest hashing, DER-encoded PKCS#7 signatures using Apple's WWDR intermediate cert. Getting this wrong produces passes that silently fail to install. Use the battle-tested library.

**Why not @nicklason/apple-wallet:** Less maintained, fewer features, smaller community.

### Google Wallet

| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| googleapis (google-auth-library + custom HTTP) | ~140.x+ | Google Wallet API integration | Google Wallet does not have a dedicated npm package for pass operations. You use their REST API directly. The google-auth-library handles service account JWT auth. The actual pass creation is HTTP calls to the Google Wallet API. | MEDIUM |

**Google Wallet approach:**
- Google Wallet uses a fundamentally different model than Apple: you create a Pass Class (template) and Pass Objects (instances) via REST API calls
- Authentication: Service account JSON key -> JWT -> access token via google-auth-library
- Pass creation: POST to `https://walletobjects.googleapis.com/walletobjects/v1/genericObject`
- Save links: Generate JWT-signed "Add to Google Wallet" links using the service account key
- No .pkpass-like file generation -- it is all API-driven
- Pass updates: PATCH/PUT to the same REST API
- Callbacks: Google sends callback events to your configured endpoint
- **CRITICAL (verified 2026-03-03):** Student IDs contain PII (name, birthdate). Google requires the "Generic Private Pass" type for PII-containing passes. This requires **pre-approval from Google** via the Google Pay & Wallet Console. The implementation model may differ from standard generic passes (JWT-distributed). Design for this from the start.
- Class IDs: `ISSUER_ID.CLASS_ID`, Object IDs: `ISSUER_ID.OBJECT_ID` -- objects CANNOT be deleted once created, only de-linked from users
- Class updates propagate automatically to all linked Objects

**Why not a wrapper library:** There is no well-maintained Google Wallet specific npm wrapper. The official Google samples use direct REST calls with googleapis auth. This is the intended approach.

**RESOLVED ISSUE (from MEMORY.md):** `google.walletobjects()` does not attach the Authorization header in ESM context. Workaround: `JWT.authorize()` -> `credentials.access_token` -> direct `fetch()` calls.

### Database

| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| PostgreSQL | 17 (docker-compose) | Primary database | Row-level security for multi-tenancy. JSONB for flexible pass field storage and theme data. Excellent TypeScript ORM support. Battle-tested for credential storage. The standard choice for multi-tenant SaaS. | HIGH |
| Drizzle ORM | 0.45.x | Database ORM | Type-safe SQL with zero runtime overhead. Schema defined in TypeScript. Excellent migration system. Lighter than Prisma (no query engine binary), more type-safe than Knex. Maps well to explicit SQL which matters for RLS policies. | HIGH (verified: 0.45.1 on npm) |

### Authentication & Security

| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| @node-rs/argon2 | ^2.0 | API key hashing | Argon2id for storing hashed API keys. Native bindings via @node-rs for performance. | HIGH |
| @fastify/rate-limit | ~10.x | Rate limiting | Prevent abuse of pass generation endpoint. Per-tenant rate limits. | HIGH |
| @fastify/helmet | ~13.x | Security headers | Standard HTTP security headers. Low effort, high value. | HIGH |
| nanoid | ~5.x | API key / link token generation | Cryptographically secure, URL-safe, configurable length. | HIGH |

### Supporting Libraries (v1.0)

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| node-forge | ^1.3.3 | P12/PKCS#12 parsing for Apple certs | Extracting private key + certificate from tenant's p12 upload. Also used for cert expiry parsing in v1.1. |
| @parse/node-apn | ^7.1.0 | Apple Push Notification Service | Sending pass update pushes to registered Apple devices. |
| jsonwebtoken | ^9.0.3 | JWT signing for Google Wallet save links | Generating "Add to Google Wallet" JWT links. Reused in v1.5 for admin session JWTs. |
| node-cron | ^4.2.1 | Scheduled task execution | Daily certificate expiration checks (v1.1). Already installed. |
| @fastify/multipart | ^9.4.0 | File upload handling | Receiving p12 certificate uploads from tenants. |
| @fastify/env | ^5.0.3 | Environment variable management | Type-safe env var loading with JSON Schema validation. |
| @fastify/swagger | ^9.7.0 | API documentation | Auto-generates OpenAPI spec from Fastify route schemas. |
| @scalar/fastify-api-reference | ^1.48.0 | API docs UI | Modern API reference UI over the OpenAPI spec. |

### Testing

| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| Vitest | ^4.0 | Test runner | Fast, native TypeScript/ESM support, Jest-compatible API. | HIGH (verified: 4.0.18 on npm) |

### Build & Development

| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| tsx | ~4.x | Development runner | Run TypeScript directly in development. | HIGH |
| tsup | ~8.x | Production build | Bundle TypeScript to JavaScript for production. ESBuild under the hood. | HIGH |

---

## Alternatives Considered (v1.5 specific)

| Category | Recommended | Alternative | Why Not |
|----------|-------------|-------------|---------|
| Static serving | @fastify/static | @fastify/vite | @fastify/vite is for SSR integration; SPA just needs file serving. |
| Static serving | @fastify/static | Reverse proxy (nginx) | Docker complexity with no benefit for a single-container deployment. |
| UI components | shadcn/ui + Tailwind | Ant Design | 1.2MB+ bundle, hard to customize, enterprise aesthetic mismatch. |
| UI components | shadcn/ui + Tailwind | Mantine | Adds a version-locked dependency; shadcn/ui's copy-paste model is more future-proof. |
| Server state | TanStack Query v5 | SWR | TanStack Query has better devtools, more features, larger ecosystem in 2025. |
| Client state | Zustand v5 | Redux Toolkit | Admin UI has minimal client state — Redux is massive overkill. |
| Routing | TanStack Router v1 | React Router v7 | TanStack Router already installed; type-safe file-based routing already working. |
| Auth storage | httpOnly cookie | localStorage Bearer | localStorage is XSS-vulnerable; httpOnly cookie is not readable by JS. |
| JWT for admin sessions | jsonwebtoken (existing) | @fastify/jwt | jsonwebtoken is already in package.json. No reason to add @fastify/jwt as a wrapper. |

---

## Sources

- [@monaco-editor/react npm](https://www.npmjs.com/package/@monaco-editor/react) — v4.7.0 stable (React 19 not listed as peer); v4.7.0-rc.0 adds React 19 peer dep (pre-release only)
- [suren-atoyan/monaco-react releases](https://github.com/suren-atoyan/monaco-react/releases) — React 19 RC-only status confirmed (2026-03-16)
- [@uiw/react-codemirror npm](https://www.npmjs.com/package/@uiw/react-codemirror) — v4.25.8, published 5 days ago (2026-03-16)
- [@codemirror/lang-json npm](https://www.npmjs.com/package/@codemirror/lang-json) — v6.0.2 stable (2026-03-16)
- [Sourcegraph: Migrating Monaco to CodeMirror](https://sourcegraph.com/blog/migrating-monaco-codemirror) — 43% JS download reduction, real-world bundle comparison
- [Replit: Betting on CodeMirror](https://blog.replit.com/codemirror) — CodeMirror 6 ESM, tree-shaking, modular architecture
- [CodeMirror bundling example](https://codemirror.net/examples/bundle/) — 250KB gzipped minimum, 75KB gzipped minimal setup
- [react-hook-form npm](https://www.npmjs.com/package/react-hook-form) — v7.71.2, published 24 days ago (2026-03-16)
- [@hookform/resolvers npm](https://www.npmjs.com/package/@hookform/resolvers) — v5.2.2, Zod v3+v4 auto-detect (2026-03-16)
- [zod npm / zod.dev/v4](https://zod.dev/v4) — v4.3.6 stable, 14x faster string parsing vs v3 (2026-03-16)
- [shadcn/ui forms docs](https://ui.shadcn.com/docs/forms/react-hook-form) — react-hook-form + Field component integration, October 2025 update
- [@fastify/static npm](https://www.npmjs.com/package/@fastify/static) — v9.0.0, Fastify 5 compatible (2026-03-13)
- [Vite releases](https://vite.dev/releases) — Vite 6 active LTS, Vite 7/8 available but Vite 6 is stable default
- [React versions](https://react.dev/versions) — React 19.2.3 stable (Dec 2025)
- [@tanstack/react-query npm](https://www.npmjs.com/package/@tanstack/react-query) — v5.90.21 (2026-03-13)
- [Zustand npm](https://www.npmjs.com/package/zustand) — v5.0.12, published 9 hours ago (2026-03-16)
- [shadcn/ui DataTable](https://ui.shadcn.com/docs/components/radix/data-table) — TanStack Table v8 integration
- [fastify-static README — wildcard: false + setNotFoundHandler pattern](https://github.com/fastify/fastify-static/blob/main/README.md)
- [pg-boss GitHub](https://github.com/timgit/pg-boss)
- [nodemailer](https://nodemailer.com/)
