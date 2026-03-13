# Domain Pitfalls

**Domain:** Multi-tenant wallet pass generation (Apple Wallet + Google Wallet) for student IDs
**Milestone focus:** v1.5 — Adding React + Vite admin SPA to existing Fastify 5 / TypeScript / Drizzle / PostgreSQL API
**Researched:** 2026-03-13
**Overall confidence:** HIGH (code-verified against actual implementation + web-confirmed patterns)

---

## Critical Pitfalls

Mistakes that cause rewrites, security incidents, or production failures.

---

### Pitfall 1: tsconfig.json moduleResolution Conflict Between Fastify Backend and Vite Frontend

**What goes wrong:** The existing `tsconfig.json` uses `"moduleResolution": "NodeNext"` and `"module": "NodeNext"` — the correct settings for a Node.js ESM server built by tsup. Vite requires `"moduleResolution": "bundler"` (or at minimum bundler-compatible settings) for browser builds. If you add a Vite build to the project and point it at the same `tsconfig.json`, Vite's TypeScript integration either errors on import extensions, rejects type definitions from React-ecosystem packages, or emits confusing TS errors because NodeNext requires explicit `.js` extension suffixes on relative imports — which React component files typically omit.

**Why it happens:** The natural shortcut is "just add the Vite config at root and reuse the existing tsconfig." This works until you import any React library that ships typings without explicit extensions, at which point TypeScript complains in a way that is hard to diagnose if you don't know the root cause.

**Consequences:** Build errors on the frontend that don't exist in isolation. Developers waste hours chasing fake import errors. Alternatively, they set `skipLibCheck: true` globally — which silences the real error but also disables type checking for all library types, including the Fastify and Drizzle types the backend depends on.

**Prevention:**
- Add a separate `tsconfig.admin.json` at the project root (or `admin/tsconfig.json`) that extends a base config but overrides browser-specific settings: `"module": "ESNext"`, `"moduleResolution": "bundler"`, `"noEmit": true`, `"jsx": "react-jsx"`, `"lib": ["ES2022", "DOM", "DOM.Iterable"]`.
- Keep the existing `tsconfig.json` exactly as-is for the Fastify backend (NodeNext, outDir: dist, rootDir: src).
- The `admin/` source tree should be under `admin/src/` (not under `src/`), so the backend's `"rootDir": "src"` never competes with frontend files.
- Do NOT set `skipLibCheck: true` in `tsconfig.json` to paper over these errors — it hides the real problem and weakens type safety across the backend.

**Detection:** TypeScript errors mentioning "relative import paths need explicit file extensions" or "cannot find module ... did you mean to set 'allowImportingTsExtensions'" when the Vite frontend is first compiled.

**Phase relevance:** Phase 1 of v1.5 (project setup). Must be resolved before any frontend code is written.

---

### Pitfall 2: @fastify/static SPA Fallback Intercepts API Routes

**What goes wrong:** When `@fastify/static` is registered with `wildcard: true` (the default) at the root scope, it adds a `GET /*` wildcard route. When this is combined with a `setNotFoundHandler` that returns `index.html`, every unmatched URL — including typos in API paths like `/v1/passs/` — silently returns the React SPA's HTML instead of a 404 JSON error. API clients get a 200 with an HTML body they cannot parse, which is much harder to debug than a proper 404.

**Why it happens:** The instinct is to register static file serving globally and have the catch-all serve `index.html` for all unmatched routes. This works in a pure SPA server, but this project has dozens of existing API routes that must remain JSON-only.

**Consequences:** API clients (SIS systems) that mistype a path receive `200 OK` with HTML. Error handling in the SIS client silently fails. The API now has an undocumented behavior where any unknown path returns HTML — which could expose SPA source maps or internal routing structure.

**Prevention:**
- Register `@fastify/static` and the SPA fallback in an **encapsulated child plugin** scoped to the `/admin` prefix only:
  ```typescript
  fastify.register(async (child) => {
    child.register(staticPlugin, {
      root: path.join(__dirname, '../admin/dist'),
      prefix: '/admin/',
      wildcard: false,
    });
    child.setNotFoundHandler((req, reply) => {
      return reply.sendFile('index.html');
    });
  }, { prefix: '/admin' });
  ```
- The `setNotFoundHandler` inside the child scope only fires for paths under `/admin`. The root-level 404 handler (which returns JSON) is unaffected.
- Test explicitly: `GET /v1/nonexistent` must still return `404 application/json`, not HTML.
- Vite's `base` config option must be set to `'/admin/'` so all asset paths in the built HTML are prefixed correctly.

**Detection:** After registering static file serving, make a deliberate typo request to an API route (`GET /v1/passse`). If you get HTML back, the fallback is leaking into the API namespace.

**Phase relevance:** Phase 1 of v1.5 (Fastify integration). Must be verified before the SPA is wired up.

---

### Pitfall 3: Admin Auth Plugin URL Whitelist Fails to Cover New `/admin` Path

**What goes wrong:** The existing `adminAuthPlugin` in `src/plugins/admin-auth.ts` uses a URL-based allowlist to decide which routes to protect. It currently only guards paths starting with `/v1/`. When the new `/admin/api/` routes are added, the `if (!request.url.startsWith('/v1/'))` guard at the top of the hook **causes those new routes to be skipped entirely** — the admin web API endpoints have no authentication applied.

**Why it happens:** The guard was written as an early-return for non-API routes. Adding a new route prefix without updating the guard means new routes fall through the hook unprotected. This is the "add a new prefix, forget to update the auth list" failure mode described in multi-tenant security literature.

**Consequences:** Admin web API routes (`/admin/api/tenants`, `/admin/api/passes`) are publicly accessible without any credentials. A platform-admin-only function like tenant deletion is callable by anyone who discovers the URL.

**Prevention:**
- Do not add new admin API routes that rely on the global `adminAuthPlugin` URL-filter approach. Instead, add authentication as an encapsulated `onRequest` hook within each new admin route plugin — exactly like `adminDeviceLogsRoutesPlugin` already does.
- Alternatively, refactor `adminAuthPlugin` to guard `/admin/api/` explicitly and add a test asserting that a request to `/admin/api/tenants` without credentials returns 401.
- Add an integration test that makes unauthenticated requests to every new admin API endpoint and asserts 401. This test must be written as part of Phase 1 before any Phase 2 admin features are built.

**Detection:** Make an unauthenticated `GET /admin/api/tenants` request. If it returns data (or anything other than 401), auth is missing.

**Phase relevance:** Phase 1 of v1.5 (authentication). Foundational security gate — must be verified before any admin API is built.

---

### Pitfall 4: Admin API Queries Bypass RLS — Cross-Tenant Data Exposure

**What goes wrong:** The new admin routes are platform-admin routes — they legitimately need to query across all tenants. Developers write queries against the Drizzle `db` object directly (not via `withTenant`), which is correct for cross-tenant access. However, for tenant-scoped admin views (e.g., "show passes for tenant X"), the `tenantId` comes from a URL parameter (`/admin/api/tenants/:tenantId/passes`). If the admin route handler uses `db` directly without an explicit `WHERE tenant_id = :tenantId` clause, the RLS policies DO NOT automatically filter the results — because the admin database role has `BYPASSRLS` (confirmed: the cert-alert cron already uses this pattern). The query returns data for all tenants.

**Why it happens:** RLS is the safety net for tenant-scoped API key auth. For platform admin routes, RLS is intentionally bypassed. This means the admin route handler must apply tenant scoping **explicitly in the query** for any tenant-specific view. The RLS guard that protects SIS routes does not exist on admin routes.

**Consequences:** A platform admin viewing "passes for School A" inadvertently sees all passes across all tenants — or worse, a bug in a tenant admin session exposes another tenant's student data.

**Prevention:**
- Every admin route handler that accepts a `tenantId` URL parameter must verify the tenant exists and then apply `eq(passes.tenantId, tenantId)` explicitly in the query.
- For tenant-admin login (tenant API key used to log into the admin UI): the server must resolve the `tenantId` from the API key at login time, store it in the session/token, and every subsequent request must pass `tenantId` to the query — never read `tenantId` from the request body or URL without verifying it matches the authenticated tenant's ID.
- Pattern: tenant admin gets a scoped token at login (`{ tenantId: "...", role: "tenant-admin" }`). All queries in tenant admin handlers extract `tenantId` from the verified token, never from user-controlled input.
- Write tests: authenticated as Tenant A, query Tenant B's passes — expect 403 or empty results, never Tenant B's data.

**Detection:** Make an API request authenticated as Tenant A but with Tenant B's `tenantId` in the URL. If data is returned, tenant isolation is missing at the query layer.

**Phase relevance:** Phase 2 of v1.5 (tenant admin features). Every tenant-scoped admin query is a potential cross-tenant exposure point. Apply this rule before writing any query that filters by URL-supplied tenantId.

---

### Pitfall 5: Bearer Token Stored in localStorage — XSS Exfiltration

**What goes wrong:** The admin SPA stores the platform admin key (or tenant API key) in `localStorage` after login. Any XSS vulnerability — a third-party script, a dependency with a supply chain compromise, a DOM-injection bug in a table column that renders raw HTML — can read `localStorage` and exfiltrate the key. Because this is a static API key (not a short-lived JWT), the compromise is permanent until the key is rotated.

**Why it happens:** `localStorage` is the path of least resistance for token storage in a React SPA. The token survives page reloads without any additional work.

**Consequences:** Compromised platform admin key gives attacker full control over all tenants — credential access, tenant deletion, student data exposure. The key can be reused indefinitely until rotated.

**Prevention:**
- Do not store raw API keys in the browser at all. At login, exchange the API key for a short-lived session JWT (e.g., 8-hour expiry, signed with `LINK_SIGNING_SECRET`) returned by a `POST /admin/api/auth/login` endpoint. Only the session JWT is stored client-side. The raw API key never leaves the login form.
- Store the session JWT in `sessionStorage` rather than `localStorage`. `sessionStorage` does not persist across browser sessions and is not accessible to other tabs — it significantly reduces the exposure window and eliminates cross-session leakage. It is still vulnerable to XSS within the same tab, but is the right tradeoff for an internal admin tool.
- Set a `Content-Security-Policy` header (see Pitfall 6) to reduce XSS attack surface.
- The existing `LINK_SIGNING_SECRET` is suitable for signing admin session tokens.

**Detection:** Open browser DevTools, Application panel, Local Storage. If a token is there after login, it is in the wrong place.

**Phase relevance:** Phase 1 of v1.5 (authentication design). Architectural decision that affects all subsequent frontend auth code.

---

### Pitfall 6: @fastify/helmet CSP Breaks Vite-Built React App

**What goes wrong:** The existing app registers `@fastify/helmet` globally. Helmet sets `Content-Security-Policy: default-src 'self'` by default, which blocks:
- React's module bootstrap script injected by Vite in the built HTML
- Any `<style>` tags injected by CSS-in-JS or CSS Modules at runtime
- Fonts or images loaded from external CDNs referenced in the SPA

The result is a blank white screen in the browser with CSP violation errors in the console, but no error in the server logs. This issue is especially deceptive because the Vite dev server runs on a different port without Fastify/Helmet, so the problem only manifests in production or staging.

**Why it happens:** Helmet is registered before any routes, applying CSP to all responses including the HTML page served for `/admin`. Vite's production build injects `<script type="module">` tags which may trigger CSP enforcement under certain Helmet versions.

**Consequences:** Admin SPA is completely non-functional in production. The issue is invisible during local development (Vite dev server, no Helmet). Only surfaces after the first production deployment.

**Prevention:**
- For the `/admin` HTML route specifically, relax or customize the CSP. Vite's built output uses hashed filenames (`/assets/index-AbCdEf.js`) which are always same-origin — `script-src 'self'` is sufficient for the scripts themselves.
- Set the CSP for admin routes to: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data:`.
- Do NOT globally disable CSP to fix this. Use `@fastify/helmet`'s `contentSecurityPolicy` option with `reportOnly: true` first to audit violations before enforcing.
- Test the full production build (`npm run build && npm start`) before considering the admin UI done.

**Detection:** Open `/admin` in the browser after a production build. Check the browser console for `Content Security Policy` blocked errors. If the page is blank, CSP is the first suspect.

**Phase relevance:** Phase 1 of v1.5 (Fastify integration). Test in a Helmet-enabled environment before wiring up any frontend functionality.

---

## Moderate Pitfalls

---

### Pitfall 7: Vite Dev Proxy Config Not Matching Production Path — CORS Errors After Deploy

**What goes wrong:** During development, the React admin app runs on `localhost:5173` (Vite dev server) and the Fastify API on `localhost:3000`. The `vite.config.ts` proxy rewrites `/admin/api` to `http://localhost:3000/admin/api`, so development works correctly. In production, both are served from the same origin (Fastify serves the built SPA and the API). A developer who uses an environment variable like `VITE_API_URL` and writes `fetch(\`${baseUrl}/admin/api/...\`)` may configure a cross-origin URL for staging/production — breaking the same-origin assumption and triggering CORS errors.

**Why it happens:** The dev proxy abstracts away the path. When moving to production (same-origin), developers sometimes carry over the env-var pattern from dev and set it to an absolute URL in production.

**Prevention:**
- In the React app, always use relative API paths: `fetch('/admin/api/tenants')` not `fetch(\`${baseUrl}/admin/api/tenants\`)`. The Vite proxy transparently forwards this in development. In production, it goes directly to the same-origin Fastify server.
- Do not add a `VITE_API_URL` environment variable unless the API will truly be on a different origin in production.
- Test the production build locally: `npm run build && npm run start` and verify all API calls succeed without the Vite dev server running.

**Detection:** Open browser Network tab. If API requests show CORS preflight failures after deployment, an absolute URL is hardcoded in the frontend.

**Phase relevance:** Phase 1 of v1.5 (development environment setup). Establish the API path convention before writing any `fetch` calls.

---

### Pitfall 8: Admin Pass List OFFSET Pagination Degrades on Large Datasets

**What goes wrong:** The admin tenant view shows a paginated list of passes for a tenant. An OFFSET-based implementation (`LIMIT 50 OFFSET (page * 50)`) is fast at page 1. At page 200 (10,000 passes), PostgreSQL must read and discard the first 10,000 rows before returning the 50 needed rows. The query becomes slow (100-500ms+) and the user experience degrades as operators scroll through large cohorts. The existing `device-logs` admin route already uses OFFSET pagination as a precedent — it will need the same fix.

**Why it happens:** OFFSET pagination is the obvious first implementation. It works fine for small datasets and is what Drizzle's `.offset()` method directly supports.

**Consequences:** Admin UI becomes unusable for large schools (1,000+ students across multiple years). The problem only manifests in production with real data — test environments with 50 seed records never expose it.

**Prevention:**
- Use keyset (cursor) pagination for the pass list: `WHERE (created_at, id) < (:cursor_created_at, :cursor_id) ORDER BY created_at DESC, id DESC LIMIT 50`. The client sends the last-seen `(created_at, id)` pair as a cursor on each page request.
- Add a composite index on `(tenant_id, created_at DESC, id DESC)` on the passes table. Add this in the Phase 2 migration.
- Keyset pagination is roughly 17x faster than OFFSET on large datasets and is consistent even when rows are inserted or deleted between page requests.
- For search queries with an `ILIKE` filter: `ILIKE` with a leading wildcard (`%smith%`) cannot use a B-tree index and causes full table scans on large tenant cohorts. Add a `pg_trgm` GIN trigram index on the relevant `student_data` JSON fields to accelerate pattern matching.
- The pass list does not need random page access — infinite scroll or "load next page" is sufficient for an admin tool, which is exactly what keyset pagination supports.

**Detection:** Run `EXPLAIN ANALYZE` on the pass list query with a large offset. If it shows `Rows Removed by Filter: 9900` or a sequential scan, OFFSET is the bottleneck.

**Phase relevance:** Phase 2 of v1.5 (tenant admin pass list). Design the pagination model before implementing the list endpoint.

---

### Pitfall 9: Session Expiry Has No UX — Silent 401 Mid-Workflow

**What goes wrong:** The admin SPA issues a short-lived session JWT (see Pitfall 5). After 8 hours, any API call returns 401. If the React app has no global 401 interceptor, the UI silently fails — the pass list shows a spinner forever, or a form submission appears to succeed but the data was never saved.

**Why it happens:** Each API call is handled by its own component or hook. Without a centralized HTTP client interceptor, 401 handling must be added to every call site — and is inevitably forgotten for some.

**Consequences:** An operator spending 10 minutes filling out a tenant configuration form submits it and sees nothing happen. The session expired mid-way through. The work is lost. They have no indication they are logged out.

**Prevention:**
- Use a centralized `apiFetch` wrapper (or `@tanstack/query` global error handler) that intercepts 401 responses and redirects to the login page with a "session expired" toast message.
- Show a session-expiry warning banner 10 minutes before the token expires. The expiry time is in the JWT payload (`exp` claim) — the client can compute `exp - Date.now()` without a network round-trip.
- The session token should include `exp` in its payload so the client can proactively show the warning.

**Detection:** Set the session token expiry to 30 seconds in development. Log in, wait 31 seconds, make any API call. Observe whether the UI handles the 401 gracefully.

**Phase relevance:** Phase 1 of v1.5 (authentication). Establish the API client wrapper before writing any data-fetching code in the SPA.

---

### Pitfall 10: Build Pipeline Not Integrated into Docker — Admin UI Missing in Production

**What goes wrong:** The admin SPA is built separately (`npm run build:admin`) and the output is placed in `admin/dist/`. The Fastify server serves from `admin/dist/` via `@fastify/static`. If the Docker build step does not run `npm run build:admin` before the tsup backend build, the `admin/dist/` directory is empty or absent. The server starts, `@fastify/static` either throws at registration time (if the root directory doesn't exist) or silently serves no files. `GET /admin/` returns a 404.

**Why it happens:** Two separate build tools (tsup + Vite) require two build commands. It is easy to document them as separate steps and forget to wire both into the Docker `RUN` instruction.

**Consequences:** Admin UI is absent in production. The error is not obvious — the API works fine, only the `/admin` prefix is broken.

**Prevention:**
- Add a single `build` npm script that runs both in sequence: `"build": "vite build --config admin/vite.config.ts && tsup src/server.ts --format esm --dts"`.
- In the Dockerfile: `RUN npm run build` — this runs both. Do not separate them into two `RUN` instructions that could be reordered.
- Add `admin/dist/` to `.dockerignore` so the build context does not include stale local builds — force the Docker layer to always build from source.

**Detection:** Run `docker build` and then `GET /admin/` from the container. A 404 or an error about missing root directory means the build step was not integrated.

**Phase relevance:** Phase 1 of v1.5 (project setup). Wire this up before the first CI/CD run.

---

### Pitfall 11: Tenant Admin Login — Raw API Key Flows Through Browser

**What goes wrong:** The v1.5 plan states that tenant admins log in with their tenant API key. Tenant API keys are also used by the SIS for programmatic pass CRUD. If a school IT administrator authenticates to the admin UI with the same API key the SIS uses for automated calls, that key flows through a browser — where it can be captured in browser history, proxies, network logs, or through XSS. If that key is compromised, both the UI session and the SIS integration are broken simultaneously.

**Why it happens:** The simplest design reuses the existing API key as the admin credential. It works technically but conflates two different credential types.

**Consequences:** A compromised admin UI session also compromises the SIS integration. Key rotation to mitigate the breach also breaks automated pass creation until the SIS is updated with the new key.

**Prevention:**
- At login, the tenant admin POSTs their API key to `POST /admin/api/auth/login`. The server verifies the key (same Argon2 lookup as SIS auth) and returns a short-lived session JWT scoped to `{ role: "tenant-admin", tenantId }`. The raw API key is never stored in the browser. Subsequent requests use the session JWT only.
- This means a key compromise through the UI only exposes the session JWT (short-lived), not the underlying API key.
- Document this limitation: if a school only has one API key, the operator should create a dedicated second key for admin UI access via the platform admin.

**Detection:** Architectural review. Verify that the raw API key (the string the SIS sends in `Authorization: Bearer ...`) is never stored or returned after the initial login POST response is processed.

**Phase relevance:** Phase 1 of v1.5 (authentication design). Decision must be made before the login endpoint is implemented.

---

### Pitfall 12: Admin Route Plugin Accesses `fastify.db` Before databasePlugin Completes

**What goes wrong:** The existing codebase has one acknowledged fragility: `bulkRoutesPlugin` is a bare async function (not wrapped in `fp()`), relying on registration order in `app.ts` to access decorated properties. The new admin API routes will need access to `fastify.db` and `fastify.config`. If an admin plugin is registered before `databasePlugin` completes, Drizzle throws `fastify.db is not a function` at startup.

**Why it happens:** Without `fp()`, a plugin that uses `fastify.db` must be registered after `databasePlugin` in `app.ts`. As the number of plugins grows, this becomes increasingly fragile.

**Prevention:**
- Wrap all new admin route plugins in `fp()` with explicit `dependencies: ['database']`. This makes the dependency explicit and Fastify enforces the order.
- Alternatively, register admin plugins after `databasePlugin` and `queuePlugin` in `app.ts` — the same convention as the existing routes.
- Write a startup smoke test: call `buildApp()` in a test and assert it does not throw. This catches registration order errors before they hit production.

**Detection:** Server startup throws `TypeError: Cannot read properties of undefined (reading 'select')` or similar. The stack trace points to an admin plugin route handler that accessed `fastify.db` before it was decorated.

**Phase relevance:** Phase 1 of v1.5 (project setup). Check the `app.ts` registration order when wiring up the new admin API plugin.

---

## Minor Pitfalls

---

### Pitfall 13: Vite Build Output in `admin/dist/` Accidentally Committed to Git

**What goes wrong:** Developers run `npm run build:admin` locally. The `admin/dist/` directory is generated. If `.gitignore` does not exclude it, compiled assets (hashed filenames, minified JS bundles) are committed to git. Future `git diff` becomes noisy, the repository grows large, and CI/CD may use committed stale artifacts rather than rebuilding from source.

**Prevention:**
- Add `admin/dist/` to `.gitignore` immediately when creating the admin subdirectory. Also add `admin/node_modules/` if the admin uses its own `package.json`.
- Add `admin/dist/` to `.dockerignore` as well so Docker builds always generate fresh output.

**Phase relevance:** Phase 1 of v1.5 (project setup). Add to `.gitignore` before the first build.

---

### Pitfall 14: @fastify/static `ENOENT` at Registration if `admin/dist/` Does Not Exist

**What goes wrong:** In development, before the admin SPA has been built for the first time, `admin/dist/` does not exist. If `@fastify/static` is registered unconditionally with `root: 'admin/dist'`, the server fails to start with `ENOENT: no such file or directory`. This blocks the backend dev server even when working on API-only features.

**Prevention:**
- Check for the existence of the dist directory at startup and skip static registration in development if it is absent:
  ```typescript
  const adminDistPath = path.join(__dirname, '../admin/dist');
  if (existsSync(adminDistPath) || fastify.config.NODE_ENV === 'production') {
    await fastify.register(staticPlugin, { root: adminDistPath, ... });
  }
  ```
- In production (`NODE_ENV=production`), fail hard if the directory is missing — it means the Docker build step failed.

**Phase relevance:** Phase 1 of v1.5 (Fastify integration). Handle this edge case when wiring up static file serving.

---

### Pitfall 15: Admin UI State Reflects Stale Data — No Cache Invalidation on Mutations

**What goes wrong:** A platform admin deletes a tenant. The React component fires `DELETE /admin/api/tenants/:id` which succeeds. The tenant list page still shows the deleted tenant because the list was fetched earlier and cached in component state. The admin must manually refresh, which is confusing UX.

**Prevention:**
- Use `@tanstack/query` for all admin data fetching. On any mutation (create/update/delete), call `queryClient.invalidateQueries({ queryKey: ['tenants'] })` to trigger a background refetch of the affected lists.
- The `queryKey` design should be hierarchical: `['tenants']` for the list, `['tenants', id]` for a detail view. Invalidating `['tenants']` refreshes both.

**Phase relevance:** Phase 2 of v1.5 (CRUD features). Establish the TanStack Query pattern in Phase 1 so all subsequent data-fetching follows it consistently.

---

## Phase-Specific Warnings (v1.5)

| Phase Topic | Likely Pitfall | Mitigation |
|-------------|---------------|------------|
| tsconfig for frontend | NodeNext resolution breaks Vite/React builds | Add `tsconfig.admin.json` with `moduleResolution: "bundler"` before first `vite build` |
| @fastify/static registration | SPA fallback leaks into API namespace | Use encapsulated child plugin at `/admin` prefix; `wildcard: false` |
| admin-auth.ts URL filter | New `/admin/api` routes skip auth hook silently | Add auth as local `onRequest` hook per plugin, not relying on global URL filter |
| Admin query layer | Tenant-scoped admin queries miss explicit `tenantId` WHERE clause (RLS bypassed for admin role) | Every tenant-detail query must include `eq(table.tenantId, tenantId)` from verified token |
| Token storage | `localStorage` stores API key permanently — XSS-extractable | Exchange API key for short-lived session JWT at login; store in `sessionStorage` only |
| CSP header | Helmet blocks React SPA module scripts in production | Relax CSP for `/admin` HTML route; test in production mode before first deploy |
| Vite dev proxy | Relative API paths work in prod; `VITE_API_URL` creates CORS foot-gun | Always use relative paths in `fetch` calls; no absolute base URL env var |
| Pass list pagination | OFFSET degrades on large tenant cohorts (1,000+ passes) | Keyset pagination + composite index `(tenant_id, created_at DESC, id DESC)` |
| Session expiry | Silent 401 mid-workflow loses operator work | Centralized API fetch wrapper with 401 redirect; expiry warning banner |
| Docker build | Two build steps (Vite + tsup) — one omitted = missing admin in production | Single `npm run build` script runs both; `admin/dist/` excluded from git and Docker context |
| Tenant API key in browser | Raw SIS credential exposed via browser if used as admin login token directly | POST key to `/admin/api/auth/login`; return short-lived JWT; never store raw key |
| Plugin registration order | Admin plugin accesses `fastify.db` before `databasePlugin` completes | Wrap in `fp()` with dependencies, or register after database/queue plugins in `app.ts` |

---

## Sources

- Project source code: `src/plugins/admin-auth.ts` — URL-allowlist guard for `/v1/` routes; new admin paths not covered — HIGH confidence
- Project source code: `src/app.ts` — registration order (databasePlugin, queuePlugin, route plugins); static file serving not yet present — HIGH confidence
- Project source code: `tsconfig.json` — `moduleResolution: "NodeNext"` confirmed incompatible with Vite browser build — HIGH confidence
- Project source code: `src/routes/admin/device-logs.ts` — OFFSET pagination pattern already in use — HIGH confidence
- GitHub: [fastify/fastify-static](https://github.com/fastify/fastify-static) — `wildcard: false` + `setNotFoundHandler` scoped to prefix for SPA fallback — HIGH confidence (official repo)
- GitHub: [fastify/fastify #1079 — setNotFoundHandler encapsulation](https://github.com/fastify/fastify/issues/1079) — 404 handler scoped by prefix — MEDIUM confidence
- GitHub: [vitejs/vite #10481 — moduleResolution Node16 errors](https://github.com/vitejs/vite/issues/10481) — NodeNext breaks Vite — HIGH confidence (official issue)
- TypeScript docs: [moduleResolution: bundler](https://www.typescriptlang.org/tsconfig/moduleResolution.html) — recommended for bundler targets — HIGH confidence
- WebSearch (multi-source): bearer token storage — `sessionStorage` vs `localStorage` vs memory; OWASP guidance — HIGH confidence
- WebSearch (multi-source): keyset pagination vs OFFSET in PostgreSQL — 17x performance improvement on large datasets — HIGH confidence
- Drizzle ORM docs: [PostgreSQL full-text search](https://orm.drizzle.team/docs/guides/postgresql-full-text-search) — `pg_trgm` GIN index for ILIKE acceleration — MEDIUM confidence
- WebSearch: [Multi-tenant leakage patterns (Medium, Jan 2026)](https://medium.com/@instatunnel/multi-tenant-leakage-when-row-level-security-fails-in-saas-da25f40c788c) — RLS bypass in admin context, missing WHERE clause — MEDIUM confidence
- WebSearch: [fastify-vite — prefix and static route registration](https://fastify-vite.dev/guide/build-and-deploy) — static asset prefix handling — MEDIUM confidence
- WebSearch: [Best Practices for Storing Access Tokens in the Browser (Curity/Medium)](https://curity.medium.com/best-practices-for-storing-access-tokens-in-the-browser-6b3d515d9814) — sessionStorage vs localStorage tradeoffs — MEDIUM confidence
