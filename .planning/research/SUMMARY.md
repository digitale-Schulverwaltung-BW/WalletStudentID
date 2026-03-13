# Project Research Summary

**Project:** WalletStudentID
**Domain:** Admin Web UI for multi-tenant Apple Wallet + Google Wallet pass management (v1.5 milestone)
**Researched:** 2026-03-13
**Confidence:** HIGH

## Executive Summary

WalletStudentID v1.5 adds a React + Vite admin SPA to an already-complete Fastify 5 / TypeScript / Drizzle / PostgreSQL API. The existing backend (v1.0 pass generation, v1.1 bulk jobs and cert alerting) requires zero new backend features for the admin UI — only a new login endpoint and a handful of cross-tenant query adaptations. The recommended approach is a separate `admin/` npm workspace that builds to `dist/admin/`, served by `@fastify/static` under the existing Fastify process. This keeps frontend tooling out of the production Docker image and avoids introducing a second server process. The React stack is well-established and version-verified: React 19.2.3, Vite 6, TanStack Query v5.90, Zustand v5, shadcn/ui + Tailwind 4, React Router v7.

The most important architectural constraint is Fastify's plugin encapsulation model. The admin SPA fallback (`setNotFoundHandler` returning `index.html`) and the admin API auth hook must both live inside encapsulated child plugins (not fp()-wrapped) scoped to the `/admin` prefix. Violating this causes the SPA's HTML 200 response to leak into the existing `/v1/` API namespace — a silent failure that returns HTML to JSON API clients. The auth design also requires careful treatment: tenant API keys (used by SIS systems for automated calls) must never be stored raw in the browser; the login endpoint exchanges the raw key for a short-lived session JWT, which is then stored in memory (React context) only.

The primary risks are all in the integration seams, not in the feature logic. Phase 1 must validate three things before any UI feature is built: (1) `GET /v1/nonexistent` still returns JSON 404 after static serving is registered, (2) unauthenticated `GET /admin/api/tenants` returns 401, and (3) `GET /admin/` in a production build with Helmet active returns a functional HTML page without CSP violations. The backend RLS policy bypasses for admin queries mean that tenant-scoped admin views must apply explicit `WHERE tenant_id = ?` clauses in every query — RLS does not provide the safety net it does on the SIS API routes.

---

## Key Findings

### Recommended Stack

See `.planning/research/STACK.md` for full alternatives considered, version verification, and installation commands.

The backend stack is unchanged from v1.1. Two net-new server packages are added: `@fastify/static` v9.0.0 (verified on npm, Fastify 5 compatible) for SPA file serving, and `@fastify/cookie` for httpOnly cookie support if the auth design moves away from in-memory bearer. The existing `jsonwebtoken` package is reused for session JWT signing — no new auth library is needed.

**Core technologies:**

- **React 19.2.3** — UI framework; `useActionState` reduces form boilerplate; compatible with TanStack Query v5 and shadcn/ui
- **Vite 6** — build tool; chosen over Vite 7/8 for maximum ecosystem compatibility; Vite 6 is the stable community baseline for shadcn/ui scaffolding and TanStack docs
- **TanStack Query v5.90** — server state management; handles caching, background refetch, pagination, and `refetchInterval` for bulk job polling
- **Zustand v5** — minimal client state (auth token, role); Redux/Toolkit is overkill for this surface area
- **shadcn/ui + Tailwind CSS 4** — copy-paste model means no dependency drift; ships DataTable on TanStack Table v8 for the paginated pass list
- **React Router v7** — SPA routing with `basename="/admin"`; TanStack Router's type-generation overhead is not justified for 5-8 routes
- **@fastify/static v9** — SPA file serving inside an encapsulated Fastify plugin at prefix `/admin`
- **@fastify/cookie** — required if httpOnly cookie storage is chosen for admin session JWT

### Expected Features

See `.planning/research/FEATURES.md` for the full feature table with complexity ratings and the MVP priority order.

**Must have (table stakes):**
- Login form with role detection (platform admin vs tenant admin) and in-memory token storage
- Tenant list with cert health badge (green/yellow/red) and active pass count — primary platform admin view
- Credential upload (Apple p12 + passphrase, Google service account JSON) with days-remaining indicator
- API key list, generate, and revoke; show full key value once after generation, masked thereafter
- Paginated pass list with server-side search, sort, and filter; URL-synced state (`?page=&sort=&status=`)
- Pass detail view with download link reissue and single-pass delete with confirmation
- Bulk job monitoring with auto-refresh via `refetchInterval` while job status is active

**Should have (differentiators):**
- Cert expiry timeline across all tenants ("which schools need attention this month?")
- Progress bar for active bulk jobs (succeeded + failed / total)
- API key labels and last-used timestamps

**Defer to v2+:**
- CSV export of filtered pass list
- Dark mode (shadcn/ui supports it trivially; no UX requirement identified)
- Bulk select + bulk delete from pass list view
- Tenant impersonation / login-as-tenant

**Confirmed backend gaps to resolve before UI build starts:**
1. `POST /admin/api/auth/login` does not exist yet — new endpoint required in Phase 2
2. Does `GET /v1/jobs` support cross-tenant access for platform admin role?
3. Does `GET /v1/credentials/status` return server-computed days-remaining, or raw dates?
4. Is there a tenant summary endpoint returning aggregated cert health + pass count, or must the UI make multiple calls?

### Architecture Approach

See `.planning/research/ARCHITECTURE.md` for full component diagrams, data flow sequences, and the integration point analysis against the existing codebase.

The integration follows Fastify's plugin encapsulation model throughout. `adminSpaPlugin` is a plain async function (not fp()-wrapped) registered at prefix `/admin` — this scopes `setNotFoundHandler` to `/admin` paths only. `adminApiPlugin` is similarly encapsulated at prefix `/admin/api` with its own `onRequest` auth hook that verifies either `PLATFORM_ADMIN_KEY` or a tenant API key via the existing `verifyApiKey` service. Neither plugin interferes with `/v1/` routes. In development, Vite runs on port 5173 with a proxy to Fastify on port 3000; in production, Fastify serves both the API and static assets from the same origin, eliminating all CORS complexity.

**Major components:**

1. **`src/plugins/admin-spa.ts`** (new) — registers `@fastify/static` at `/admin/`, `wildcard: false`, with SPA fallback `setNotFoundHandler`; extends the existing Helmet CSP-strip `onSend` hook to cover `/admin` paths
2. **`src/routes/admin/api/index.ts`** (new) — encapsulated admin API plugin with Bearer/JWT auth hook; mounts auth, tenant, credential, API key, pass, and job sub-routes
3. **`admin/` workspace** (new) — React 19 SPA; `AuthContext` for in-memory JWT; TanStack Query for all server state; Zustand for auth/UI state; React Router with `basename="/admin"`

### Critical Pitfalls

See `.planning/research/PITFALLS.md` for all 15 pitfalls with detection strategies and a phase-specific warning matrix.

1. **`@fastify/static` SPA fallback leaks into API namespace** — Registering static serving or `setNotFoundHandler` outside an encapsulated plugin causes `/v1/nonexistent` to return HTML 200 instead of JSON 404. Prevention: always register `adminSpaPlugin` as a plain async function with `wildcard: false`; verify with a deliberate typo API request before writing any UI code.

2. **Admin API routes unprotected by the existing `adminAuthPlugin`** — The global auth hook only guards paths starting with `/v1/`. New `/admin/api/` routes get no auth unless explicitly added. Prevention: add auth as a local `onRequest` hook inside `adminApiPlugin`; write an unauthenticated smoke test for every admin endpoint in Phase 1.

3. **Tenant-scoped admin queries expose cross-tenant data (RLS bypassed for admin DB role)** — The admin DB role has `BYPASSRLS`. Every admin route that filters by `tenantId` must include an explicit `WHERE tenant_id = :tenantId` derived from the verified session token, never from user-controlled URL input. Prevention: write cross-tenant isolation tests before any tenant admin feature ships.

4. **Raw API key stored in browser (localStorage)** — Tenant API keys are long-lived SIS credentials permanently extractable via XSS if stored in localStorage. Prevention: exchange the raw key for a short-lived session JWT at login; store only the JWT in React context (in-memory); the raw key is never stored in the browser.

5. **Helmet CSP blocks Vite-built React app in production** — Helmet's default CSP breaks module scripts in a way that is invisible during development (no Helmet on Vite dev server) and only appears after the first production deploy. Prevention: extend the existing CSP-strip `onSend` hook to cover `/admin` paths; test with a full production build before considering Phase 1 done.

---

## Implications for Roadmap

V1.5 decomposes cleanly into 6 sequential phases. The sequencing comes directly from ARCHITECTURE.md's `Build Order for Phases` section, grounded in the integration risks identified in PITFALLS.md.

### Phase 1: Infrastructure Plumbing

**Rationale:** Three integration risks (SPA fallback leak, auth gap, CSP breakage) can only be detected once the static serving wiring exists. Discovering them mid-feature doubles the cost to fix. Phase 1 is validation-first.
**Delivers:** A buildable admin workspace; `GET /admin/` serves `index.html` in production; `GET /v1/nonexistent` returns JSON 404; Helmet does not break the admin page; `.gitignore` updated (admin/dist, admin/node_modules); Dockerfile build pipeline wired; dev-mode ENOENT guard for missing dist directory.
**Avoids:** Pitfalls 2 (SPA fallback leak), 6 (CSP breakage), 10 (missing Docker build step), 13 (dist committed to git), 14 (ENOENT on dev server start)

### Phase 2: Admin API Authentication

**Rationale:** Auth is the dependency for every admin API route. Building features before auth is stable means rewriting them when auth changes. This phase also establishes the centralized `apiFetch` wrapper that handles 401 redirects — a pattern all subsequent data-fetching code inherits.
**Delivers:** `POST /admin/api/auth/login` (validates raw key, returns role-scoped short-lived JWT); `adminApiPlugin` encapsulated auth hook; unauthenticated 401 tests for all future admin endpoint paths; centralized `apiFetch` wrapper with 401 redirect and session-expiry warning logic.
**Uses:** `jsonwebtoken` (existing), `verifyApiKey` service (existing), `LINK_SIGNING_SECRET` or new `ADMIN_JWT_SECRET` for signing
**Avoids:** Pitfalls 3 (unprotected routes), 5 (localStorage token), 9 (silent 401 mid-workflow), 11 (raw API key in browser)

### Phase 3: React Login Flow

**Rationale:** Depends on the Phase 2 auth endpoint. No other screen can render without a working login flow and role-based routing in place.
**Delivers:** Login page (key entry form, inline error on 401); role-based redirect after login (platform admin to tenant list, tenant admin to pass list); `ProtectedRoute` component enforcing redirect for unauthenticated access; `AuthContext` provider.
**Implements:** `LoginPage`, `ProtectedRoute`, `AuthContext`, `Layout` components

### Phase 4: Platform Admin Features

**Rationale:** Platform admin features share the same auth role and have no dependencies on Phase 5 tenant admin features. They can be built as a cohesive group. Must apply explicit tenant WHERE clauses in all tenant-detail queries since RLS is bypassed for the admin DB role.
**Delivers:** Tenant list + create + edit + deactivate/delete with confirmation modal; credential upload (p12 + passphrase, Google JSON) with expiry badge; API key list/generate/revoke (show full value once); bulk job monitoring with `refetchInterval` auto-refresh.
**Addresses:** Feature areas 2, 3, 4, 7 from FEATURES.md
**Avoids:** Pitfall 4 (cross-tenant data exposure — tenantId must come from verified JWT token, not URL param); Pitfall 15 (TanStack Query `invalidateQueries` on all mutations)

### Phase 5: Tenant Admin Features

**Rationale:** Depends on Phase 2 (tenant role JWT) and Phase 3 (routing). Independent of Phase 4 platform features — can begin in parallel if two workstreams are available. Keyset pagination must be designed before writing the list endpoint to avoid a subsequent migration.
**Delivers:** Paginated pass list (server-side search/sort/filter, URL-synced state); pass detail view (all fields, status history, platform links); delete pass with confirmation; reissue download links modal with copy-to-clipboard.
**Addresses:** Feature areas 5, 6 from FEATURES.md
**Avoids:** Pitfall 8 (OFFSET pagination — use keyset pagination with composite index `(tenant_id, created_at DESC, id DESC)` from day one); Pitfall 4 (tenant isolation verified by JWT, never by URL param)

### Phase 6: Polish and Production Hardening

**Rationale:** Final integration verification. Addresses concerns that only manifest in a production build: Docker multi-stage correctness, CSP hardening, and Vite proxy vs same-origin path validation.
**Delivers:** Multi-stage Dockerfile with admin build stage outputting to `dist/admin/`; production CSP hardening for `/admin` routes (replace header removal with explicit `script-src 'self'`); local production build smoke test passing; session expiry warning banner if not completed in Phase 2.
**Avoids:** Pitfall 7 (CORS from wrong API base URL if `VITE_API_URL` is introduced), Pitfall 10 (missing admin in Docker image)

### Phase Ordering Rationale

- Phase 1 first: all three most dangerous pitfalls can only be exercised once static serving is wired up; finding them in Phase 3 or 4 means rewriting tested code.
- Phase 2 before Phase 3: the React login form POSTs to the auth endpoint; meaningful testing is impossible without a real endpoint.
- Phase 4 and Phase 5 can overlap: they share no code paths — platform admin vs tenant admin are fully separated at the API auth layer.
- Phase 6 last: production hardening (Docker, CSP) depends on all feature work being stable.

### Research Flags

Phases needing careful validation during planning or implementation:

- **Phase 1:** The `wildcard: false` + `setNotFoundHandler` pattern is confirmed in @fastify/static docs but the exact TypeScript plugin signature needs implementation-time verification. Also verify whether any other route already uses `@fastify/static` — `decorateReply: false` is required if it does.
- **Phase 2:** Token storage strategy requires a decision before the login endpoint is written. ARCHITECTURE.md recommends in-memory React context; PITFALLS.md recommends `sessionStorage` as a slightly safer alternative. Both are acceptable; the choice affects whether page refresh logs the user out (in-memory: yes; sessionStorage: no).
- **Phase 4:** Confirm backend gap 4 (tenant summary endpoint) before building the tenant list — a missing endpoint may require a backend addition that is not currently scoped.
- **Phase 5:** Verify the current `passes` table index structure before writing the list endpoint; the keyset pagination composite index may require a migration that needs to be planned.

Phases with standard patterns (skip research-phase):

- **Phase 3 (React login):** Standard React context + protected route pattern; thoroughly documented in every React auth guide.
- **Phase 4 platform CRUD** and **Phase 5 tenant CRUD:** Standard TanStack Query mutation + `invalidateQueries` pattern; shadcn/ui DataTable handles list views; no novel implementation challenges.
- **Phase 6 (Docker/Polish):** Multi-stage Dockerfile for Node + Vite is a well-documented pattern with abundant community examples.

---

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | All frontend versions web-verified 2026-03-13; backend stack unchanged from proven v1.1; only @fastify/static and @fastify/cookie are net-new server dependencies |
| Features | HIGH | Admin UI patterns are well-established; feature scope is tightly bounded by the existing backend API surface; four backend gaps identified and documented |
| Architecture | HIGH | Based directly on existing codebase (admin-auth.ts, app.ts, device-logs.ts read and analyzed); Fastify encapsulation behavior is documented core behavior; only `wildcard: false` + setNotFoundHandler TypeScript shape is MEDIUM |
| Pitfalls | HIGH | Majority of pitfalls verified against actual project source code; RLS bypass and plugin registration order issues are code-confirmed; fastify-static SPA pattern is MEDIUM (docs-confirmed, not yet exercised in this codebase) |

**Overall confidence:** HIGH

### Gaps to Address

- **Token storage strategy (in-memory vs sessionStorage):** Align before Phase 2 implementation. In-memory: page refresh requires re-login (acceptable for internal tool). sessionStorage: survives DevTools state clear, tab-scoped, not cross-session. Both are significantly safer than localStorage. The decision affects UX (session persistence) more than security.
- **Backend tenant summary endpoint:** Unclear if a single endpoint returns cert health + pass count aggregated per tenant. Confirm against the existing API before Phase 4 begins; a missing endpoint requires a backend addition.
- **`POST /admin/api/auth/login` is net-new:** Phase 2 must create this endpoint as its first deliverable before the React login form can be tested end-to-end.
- **pg-boss v10 vs v12:** Verify the Node 22 patch version in the current Docker base image. If confirmed >= 22.12.0, upgrade pg-boss from ^10 to ^12. No urgency — the v10 API is functionally identical for all queue/worker patterns in use.

---

## Sources

### Primary (HIGH confidence)

- Project source: `src/plugins/admin-auth.ts` — URL allowlist guards only `/v1/`; new admin API paths unprotected by default (code-verified)
- Project source: `src/app.ts` — registration order, Helmet CSP strip hook, existing plugin structure (code-verified)
- Project source: `tsconfig.json` — `moduleResolution: "NodeNext"` confirmed incompatible with Vite browser build (code-verified)
- Project source: `src/routes/admin/device-logs.ts` — OFFSET pagination already in use; confirms the pattern to avoid (code-verified)
- [npmjs.com: @fastify/static 9.0.0](https://www.npmjs.com/package/@fastify/static) — Fastify 5 compatible, published 2 months ago
- [github.com/facebook/react releases](https://github.com/facebook/react) — React 19.2.3 stable (Dec 2025)
- [npmjs.com: @tanstack/react-query 5.90.21](https://www.npmjs.com/package/@tanstack/react-query) — verified current (2026-03-13)
- [fastify.dev/docs/latest/Reference/Plugins](https://fastify.dev/docs/latest/Reference/Plugins/) — `setNotFoundHandler` encapsulation behavior; fp() breaks encapsulation
- [auth0.com: token storage guidance](https://auth0.com/docs/secure/security-guidance/data-security/token-storage) — in-memory recommended for admin tools without refresh token infrastructure

### Secondary (MEDIUM confidence)

- [github.com/fastify/fastify-static README](https://github.com/fastify/fastify-static) — `wildcard: false` + `setNotFoundHandler` SPA pattern; TypeScript shape needs implementation verification
- [github.com/timgit/pg-boss](https://github.com/timgit/pg-boss) — v10 vs v12 Node version requirements
- [vite.dev/config](https://vite.dev/config/) — `base`, `build.outDir`, `server.proxy` options
- [reactrouter.com](https://reactrouter.com/) — `basename` prop on BrowserRouter for sub-path serving
- [curity.medium.com: access token storage](https://curity.medium.com/best-practices-for-storing-access-tokens-in-the-browser-6b3d515d9814) — sessionStorage vs in-memory tradeoffs
- Multi-source: keyset pagination vs OFFSET in PostgreSQL — 17x performance advantage on large datasets confirmed across multiple sources

### Tertiary (LOW confidence)

- None — all significant findings have MEDIUM or HIGH confidence backing.

---

*Research completed: 2026-03-13*
*Ready for roadmap: yes*
