# Architecture Patterns

**Domain:** Admin Web UI embedded in Fastify 5 — React + Vite SPA
**Researched:** 2026-03-13
**Scope:** Integration architecture for v1.5 admin UI into the existing Fastify 5 / TypeScript / Drizzle server

---

## Context: What Exists and Must Be Preserved

| Existing component | Location | v1.5 impact |
|---|---|---|
| `adminAuthPlugin` — global `onRequest` hook, guards `/v1/` paths | `src/plugins/admin-auth.ts` | Must be amended or scoped to exclude `/admin/api/` from its blanket `/v1/` check — OR admin API lives outside `/v1/` entirely |
| `tenantAuth` — fp() plugin, used per route group | `src/plugins/tenant-auth.ts` | Reusable for tenant-scoped admin API endpoints |
| `@fastify/helmet` — registered globally, strips CSP for `/docs` | `src/app.ts` lines 104-113 | Same pattern needed for `/admin` to allow React's inline scripts |
| `@fastify/rate-limit` — per-IP or per-tenant keying | `src/app.ts` lines 115-129 | Admin UI traffic should be excluded from tenant-scoped rate limiting |
| `src/routes/admin/device-logs.ts` — existing admin route at `/admin/device-logs` | `src/routes/admin/` | Route collision risk: new admin API must not re-register `/admin/` paths |
| Fastify `type: module` (ESM), tsup build, tsx dev | `package.json` | Vite build must output CJS-compatible static files — no issue, it outputs plain HTML/JS/CSS |
| `@fastify/swagger` + Scalar at `/docs` | `src/app.ts` lines 70-101 | Admin API routes should be tagged separately or excluded from swagger |

**Key constraint from `admin-auth.ts`:** The global `adminAuthPlugin` only guards requests where `request.url.startsWith('/v1/')`. Admin UI API routes MUST use a different prefix (`/admin/api/`) to avoid the global hook treating them as platform admin actions. The existing `/admin/device-logs` route handles its own auth inline — a pattern the new admin API should formalize into a plugin.

---

## Recommended Architecture for v1.5

### Overview

```
Browser
  |
  |-- GET /admin             → Fastify: redirect to /admin/
  |-- GET /admin/            → Fastify: serve dist/admin/index.html
  |-- GET /admin/assets/*    → Fastify: serve dist/admin/assets/* (hashed filenames)
  |-- GET /admin/tenants     → Fastify: serve dist/admin/index.html  (React Router)
  |-- GET /admin/*           → Fastify: serve dist/admin/index.html  (React Router catch-all)
  |
  |-- POST /admin/api/auth/login       → Fastify: validate key, return token
  |-- GET  /admin/api/tenants          → Fastify: platform admin or tenant admin data
  |-- GET  /admin/api/passes           → Fastify: tenant-scoped pass list
  |-- ...
  |
  |-- GET /v1/...            → Existing SIS API (unchanged)
  |-- GET /apple-wallet/...  → Existing Apple callbacks (unchanged)
  |-- GET /google-wallet/... → Existing Google callbacks (unchanged)
  |-- GET /admin/device-logs → Existing admin debug endpoint (unchanged)
```

### Component Boundaries

| Component | Responsibility | Location |
|---|---|---|
| `adminSpaPlugin` | Register @fastify/static for `dist/admin/`, set wildcard:false, add /admin/* not-found handler serving index.html, strip CSP for /admin routes | `src/plugins/admin-spa.ts` (new) |
| `adminApiPlugin` | Encapsulated plugin registered at prefix `/admin/api`, contains auth hook that validates PLATFORM_ADMIN_KEY or tenant API key, mounts all admin API route sub-plugins | `src/routes/admin/api/index.ts` (new) |
| `admin-api/auth.ts` | POST /admin/api/auth/login — accepts key, determines role (platform vs tenant), returns a session token (the raw key echoed as bearer, or a short-lived signed token) | `src/routes/admin/api/auth.ts` (new) |
| `admin-api/tenants.ts` | Platform-admin-only CRUD for tenants | `src/routes/admin/api/tenants.ts` (new) |
| `admin-api/passes.ts` | Tenant-admin-scoped paginated pass list, delete, reissue | `src/routes/admin/api/passes.ts` (new) |
| `admin/` (React SPA) | Vite + React + React Router project at repo root, builds to `dist/admin/` | `admin/` (new workspace) |

### Data Flow

#### Static File Serving

```
1. Browser: GET /admin/tenants
2. Fastify adminSpaPlugin: no static file matches → setNotFoundHandler fires
3. Handler: reply.sendFile('index.html')  (from dist/admin/)
4. Browser receives index.html, loads /admin/assets/index-[hash].js
5. React Router renders <TenantListPage> for route /admin/tenants
```

#### Admin API Login

```
1. Browser: POST /admin/api/auth/login  { key: "sk_..." }
2. adminApiPlugin onRequest hook: this is the /login endpoint itself — skip auth
3. auth.ts handler:
   a. Try PLATFORM_ADMIN_KEY comparison (timingSafeEqual) → role: 'platform'
   b. Else try verifyApiKey(db, key) → role: 'tenant', tenantId
   c. If neither matches → 401
4. Return: { role: 'platform'|'tenant', tenantId?: string, token: key }
   (The key IS the token — bearer auth on subsequent calls)
5. Browser: store token in React state / context (in-memory, NOT localStorage)
```

#### Admin API Data Request

```
1. Browser: GET /admin/api/tenants  (Authorization: Bearer <key>)
2. adminApiPlugin onRequest hook:
   a. Extract bearer token
   b. Compare to PLATFORM_ADMIN_KEY → role: 'platform'
   c. OR call verifyApiKey → role: 'tenant', tenantId
   d. Set request.adminRole and request.tenantId
3. Route handler checks request.adminRole — returns 403 if tenant tries platform endpoint
4. Data fetched from DB, returned as JSON
```

---

## Integration Points with Existing Server

### 1. @fastify/static — SPA Serving

The SPA serving must be wrapped in an **encapsulated plugin** (not fp()-wrapped) registered at the `/admin` prefix. This is critical: `setNotFoundHandler` is scoped per encapsulation boundary. An fp()-wrapped plugin's not-found handler would apply globally.

```typescript
// src/plugins/admin-spa.ts
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fastifyStatic from '@fastify/static';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distAdmin = path.join(__dirname, '../../dist/admin');

// NOT wrapped with fp() — encapsulation required for scoped setNotFoundHandler
async function adminSpaPlugin(fastify: FastifyInstance): Promise<void> {
  await fastify.register(fastifyStatic, {
    root: distAdmin,
    prefix: '/admin/',
    wildcard: false,   // glob filesystem on startup, not wildcard route
    index: ['index.html'],
    decorateReply: false,  // avoid conflict if @fastify/static registered elsewhere
  });

  // Catch all /admin/* paths not matched by static files → serve index.html
  fastify.setNotFoundHandler((_request, reply) => {
    return reply.type('text/html').sendFile('index.html');
  });
}

// Register in app.ts with prefix:
// await fastify.register(adminSpaPlugin, { prefix: '/admin' });
```

**Why `wildcard: false`:** With `wildcard: true`, @fastify/static adds a catch-all route which conflicts with the ability to use `setNotFoundHandler` within the encapsulated context. With `wildcard: false`, it registers discrete routes for known files; unknown paths fall through to the not-found handler, which returns `index.html` — the correct SPA behavior.

**Confidence:** MEDIUM — the `wildcard: false` + `setNotFoundHandler` pattern is confirmed by the @fastify/static README and Fastify help issues; exact TypeScript shape requires verification during implementation.

### 2. Helmet CSP — Relaxing for /admin

React's Vite-built bundles do not require inline scripts (they use module scripts with hashed filenames). However, React DevTools and some Vite dev-mode features inject inline scripts. The existing pattern in `app.ts` removes CSP for `/docs` routes. The same pattern applies to `/admin`.

```typescript
// In app.ts — extend the existing onSend hook:
fastify.addHook('onSend', async (request, reply) => {
  if (request.url.startsWith('/docs') || request.url.startsWith('/admin')) {
    reply.raw.removeHeader('content-security-policy');
  }
});
```

In production, a narrower CSP is preferable. After the initial implementation stabilises, replace the header removal with an explicit CSP that allows `self` and the hashed asset filenames. For v1.5 scope, removing CSP for `/admin` is acceptable.

**Confidence:** HIGH — existing `/docs` pattern in app.ts is identical; confirmed working.

### 3. Route Namespace: /admin/api/ vs /v1/

The existing `adminAuthPlugin` globally hooks `onRequest` and only acts on paths starting with `/v1/`. Admin API routes at `/admin/api/` are therefore NOT guarded by that existing plugin — they need their own auth hook.

The new `adminApiPlugin` is registered as an encapsulated plugin at prefix `/admin/api`. It installs its own `onRequest` hook inside the encapsulation. This hook runs for all `/admin/api/*` routes only.

```typescript
// src/routes/admin/api/index.ts
async function adminApiPlugin(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('onRequest', async (request, reply) => {
    // Skip auth for the login endpoint itself
    if (request.url === '/admin/api/auth/login') return;

    const authHeader = request.headers['authorization'];
    if (!authHeader?.startsWith('Bearer ')) {
      return reply.code(401).send({ error: 'Unauthorized' });
    }
    const key = authHeader.slice(7);

    // Check platform admin key first
    const adminBuf = Buffer.from(fastify.config.PLATFORM_ADMIN_KEY, 'utf8');
    const keyBuf = Buffer.from(key, 'utf8');
    if (adminBuf.length === keyBuf.length && timingSafeEqual(adminBuf, keyBuf)) {
      (request as AdminRequest).adminRole = 'platform';
      return;
    }

    // Check tenant API key
    const tenant = await verifyApiKey(fastify.db, key);
    if (tenant) {
      (request as AdminRequest).adminRole = 'tenant';
      request.tenantId = tenant.tenantId;
      return;
    }

    return reply.code(401).send({ error: 'Unauthorized' });
  });

  await fastify.register(authRoutes);
  await fastify.register(tenantAdminRoutes);
  await fastify.register(passAdminRoutes);
  // ...
}

// Register in app.ts:
// await fastify.register(adminApiPlugin, { prefix: '/admin/api' });
```

**Important:** Do NOT wrap `adminApiPlugin` with fp(). fp() breaks encapsulation, causing the hook to apply globally. This is consistent with the existing `bulkRoutesPlugin` (which is also not fp()-wrapped).

**Existing `/admin/device-logs` conflict:** The existing route at `/admin/device-logs` uses a bare async function with inline auth. It will continue to work unchanged. The new `/admin/api/*` namespace avoids collision. No changes needed to the existing device-logs route.

**Confidence:** HIGH — Fastify prefix encapsulation is documented behavior; the fp() encapsulation break is explicitly noted in fastify-plugin docs.

### 4. Auth Strategy: Token in Memory

The admin UI uses the API key (PLATFORM_ADMIN_KEY or tenant API key) directly as the bearer token. There is no JWT generation or refresh token infrastructure needed — the raw key is the credential.

**Storage decision: in-memory React state (React Context), NOT localStorage.**

Rationale for this project:
- The admin UI is an internal operational tool, not a public-facing app. Risk surface is lower.
- The keys are long-lived (PLATFORM_ADMIN_KEY is a static env var; tenant API keys are DB-stored). There is no token expiry mechanism, so a refresh token pattern adds no security benefit.
- Storing in memory means the session is lost on page refresh. For an internal admin tool used by operators, this tradeoff is acceptable. The operator re-enters their key on each session.
- XSS risk in localStorage is real and there is no benefit (no refresh token to protect).

**Token persistence across React re-renders:** Store in a React Context provider at the app root. On page refresh, the context is lost — show the login form again.

```typescript
// admin/src/contexts/AuthContext.tsx
interface AuthState {
  token: string | null;
  role: 'platform' | 'tenant' | null;
  tenantId: string | null;
}

// Axios/fetch interceptor injects token:
// Authorization: Bearer ${authState.token}
```

**Confidence:** HIGH — in-memory storage is Auth0's documented recommendation for admin tools without refresh token infrastructure.

### 5. Vite Configuration

The SPA lives in an `admin/` subdirectory at the repo root. It is a separate Vite project — not part of the Fastify TypeScript compilation.

```
walletstudentid/
  admin/                  ← new: React + Vite SPA
    src/
      main.tsx
      App.tsx
      pages/
      components/
      contexts/
        AuthContext.tsx
    index.html
    vite.config.ts
    package.json
    tsconfig.json
  src/                    ← existing Fastify server
  dist/
    admin/                ← Vite build output (new)
    server.js             ← tsup build output (existing)
  package.json            ← root package (Fastify server)
```

The Vite `base` path must be `/admin/` to ensure all asset URLs are rooted correctly.

```typescript
// admin/vite.config.ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],

  base: '/admin/',   // Critical: all asset URLs become /admin/assets/...

  build: {
    outDir: '../dist/admin',   // Output into server's dist/ directory
    emptyOutDir: true,
  },

  server: {
    port: 5173,
    proxy: {
      // In dev: proxy /admin/api/* to Fastify running on port 3000
      '/admin/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
});
```

**React Router configuration:** Because the base path is `/admin/`, React Router's `<BrowserRouter>` needs `basename="/admin"`:

```tsx
// admin/src/main.tsx
import { BrowserRouter } from 'react-router-dom';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <BrowserRouter basename="/admin">
    <App />
  </BrowserRouter>
);
```

With `basename="/admin"`, React Router generates links as `/admin/tenants` (absolute) but matches against the path relative to basename internally. This aligns with Fastify serving `index.html` for all `/admin/*` paths.

**Confidence:** HIGH — `base` in Vite config is documented; `basename` in BrowserRouter is documented React Router v6+ behavior.

### 6. Build Pipeline Integration

Add a build script to the root `package.json` that runs both builds:

```json
{
  "scripts": {
    "build:admin": "cd admin && npm run build",
    "build": "npm run build:admin && tsup src/server.ts --format esm --dts",
    "dev:server": "tsx watch src/server.ts",
    "dev:admin": "cd admin && vite",
    "dev": "concurrently \"npm run dev:server\" \"npm run dev:admin\""
  }
}
```

In Docker:
```dockerfile
# Stage 1: build admin SPA
FROM node:22-alpine AS admin-builder
WORKDIR /app/admin
COPY admin/package*.json ./
RUN npm ci
COPY admin/ ./
RUN npm run build          # outputs to ../dist/admin (mapped to /app/dist/admin)

# Stage 2: build server
FROM node:22-alpine AS server-builder
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY src/ ./src/
COPY tsconfig.json ./
COPY --from=admin-builder /app/dist/admin ./dist/admin
RUN npm run build:server    # tsup produces dist/server.js

# Stage 3: runtime
FROM node:22-alpine
WORKDIR /app
COPY --from=server-builder /app/dist ./dist
COPY --from=server-builder /app/node_modules ./node_modules
CMD ["node", "dist/server.js"]
```

---

## New vs Modified Files

### New Files

```
admin/                           — new Vite workspace
  package.json
  tsconfig.json
  vite.config.ts
  index.html
  src/
    main.tsx
    App.tsx
    contexts/AuthContext.tsx
    pages/
      LoginPage.tsx
      TenantsPage.tsx        (platform admin)
      TenantDetailPage.tsx   (platform admin)
      PassesPage.tsx         (tenant admin)
      PassDetailPage.tsx     (tenant admin)
    components/
      Layout.tsx
      ProtectedRoute.tsx

src/plugins/admin-spa.ts         — @fastify/static plugin for /admin/
src/routes/admin/api/index.ts    — encapsulated admin API plugin (not fp())
src/routes/admin/api/auth.ts     — POST /admin/api/auth/login
src/routes/admin/api/tenants.ts  — tenant CRUD (platform admin)
src/routes/admin/api/credentials.ts  — credential management (platform admin)
src/routes/admin/api/api-keys.ts     — API key management (platform admin)
src/routes/admin/api/passes.ts       — pass list / delete / reissue (tenant admin)
src/routes/admin/api/jobs.ts         — bulk job monitoring (platform admin)
```

### Modified Files

```
src/app.ts
  — Register adminSpaPlugin (before API routes, with prefix: '/admin')
  — Register adminApiPlugin (with prefix: '/admin/api')
  — Extend onSend CSP-strip hook to cover /admin paths

src/config.ts
  — No changes needed (PLATFORM_ADMIN_KEY already exists)

package.json (root)
  — Add build:admin script
  — Add concurrently dev dependency for parallel dev mode

.gitignore
  — Add admin/node_modules, dist/admin

Dockerfile (if exists)
  — Add admin build stage
```

### Untouched Files

```
src/plugins/admin-auth.ts    — guards /v1/ only; no changes needed
src/routes/admin/device-logs.ts  — existing endpoint; namespace doesn't collide
src/services/pass.service.ts     — reused by admin API passes.ts
src/services/api-key.service.ts  — verifyApiKey reused by admin auth hook
src/db/schema.ts                 — no schema changes needed for v1.5 base features
```

---

## Patterns to Follow

### Pattern 1: Encapsulated Plugin Without fp() for Scoped Hooks

**What:** Admin SPA plugin and admin API plugin are registered as plain async functions (not wrapped with fp()). This preserves Fastify's encapsulation boundary, which is required for `setNotFoundHandler` to apply only to `/admin` paths.

**Why:** fp() exports the plugin's decorators/hooks to the parent scope, breaking the isolation needed for a scoped not-found handler. The existing `bulkRoutesPlugin` uses this same approach.

**When to use fp():** Only when the plugin must share decorators with the rest of the application (e.g., `databasePlugin` shares `fastify.db`). Auth plugins that work by side-effecting request lifecycle hooks within a scope should NOT use fp().

### Pattern 2: Reuse verifyApiKey for Admin Auth

**What:** The admin API auth hook calls `verifyApiKey(fastify.db, key)` from the existing `api-key.service.ts`, which handles LRU cache + Argon2 verification.

**Why:** Avoids duplicating the key verification logic and benefits from the LRU cache. The cache hit means the UI's per-request auth overhead is negligible after the first request.

### Pattern 3: Vite Proxy in Dev, Static Serving in Prod

**What:** During development, the Vite dev server runs on port 5173 and proxies `/admin/api/*` to the Fastify server on port 3000. In production, Fastify serves both the static SPA files and the API from the same origin.

**Why:** This avoids CORS issues in development (same origin proxied) and in production (truly same origin). No CORS configuration needed on the Fastify server for the admin UI.

**Implementation note:** This is only possible because `base: '/admin/'` means the dev server and prod server use identical absolute URL paths. The Vite proxy transparently bridges the dev gap.

### Pattern 4: Role-Based Guard at the Route Handler Level

**What:** The admin API auth hook sets `request.adminRole = 'platform' | 'tenant'`. Individual route handlers check this and return 403 if the role is insufficient.

**Why:** A tenant admin logging in with a tenant API key should be able to access `/admin/api/passes` but not `/admin/api/tenants`. The hook establishes identity; the route enforces authorization.

---

## Anti-Patterns to Avoid

### Anti-Pattern 1: Wrapping adminSpaPlugin with fp()

**What goes wrong:** `setNotFoundHandler` inside the plugin leaks to the global scope, causing ALL 404s on the server (including `/v1/nonexistent`) to return `index.html` as HTML instead of a JSON 404.

**Why it happens:** fp() breaks encapsulation by design. When a plugin is fp()-wrapped, Fastify treats it as if registered in the parent context.

**Instead:** Register `adminSpaPlugin` as a plain async function. Accept that Fastify's encapsulation is the correct mechanism here.

### Anti-Pattern 2: Using /admin/api/v1/ as the Admin API Namespace

**What goes wrong:** The path `/admin/api/v1/` is visually similar to `/v1/` and causes confusion. More critically, if a future refactor moves things under `/v1/`, the global `adminAuthPlugin` would catch it.

**Instead:** Use `/admin/api/` (no version segment). The admin UI is internal tooling — API versioning is not needed. If breaking changes occur, increment the SPA and API together.

### Anti-Pattern 3: Storing the Admin Token in localStorage

**What goes wrong:** Any XSS vulnerability in the React app (including from npm dependencies) gives the attacker permanent access to the PLATFORM_ADMIN_KEY or a tenant API key. These are long-lived credentials without expiry.

**Instead:** Store in React Context (in-memory). The operator re-authenticates on each page load. This is acceptable for an internal operational tool.

### Anti-Pattern 4: Registering @fastify/static Globally for /admin

**What goes wrong:** If `@fastify/static` is registered at the root with `prefix: '/admin/'` but NOT in an encapsulated plugin, the `setNotFoundHandler` must be global, conflicting with the existing JSON 404 handler for API routes.

**Instead:** Always register the SPA static plugin inside an encapsulated child context via `fastify.register(adminSpaPlugin, { prefix: '/admin' })`. The prefix option on `fastify.register` creates the encapsulation boundary.

### Anti-Pattern 5: Building Admin UI into src/public/ Inside the Server Workspace

**What goes wrong:** Mixing React/Vite build tooling into the Fastify TypeScript workspace forces tsup or tsc to deal with `.tsx` files, JSX transforms, and Vite-specific imports. It also bloats the server's `node_modules` with React + Vite + hundreds of frontend-only packages.

**Instead:** Keep the admin SPA in its own `admin/` directory with its own `package.json`. The only coupling point is the `dist/admin/` output directory.

---

## Scalability Considerations

| Concern | Current (v1.5) | Future |
|---|---|---|
| Static file serving | @fastify/static serves from disk; fine for a single Docker replica | If replicated across nodes, dist/admin/ must be part of the container image (it is — same Docker image) |
| Admin API concurrency | Admin UI has 1-2 concurrent users (operators, not end users) | Not a scalability concern; existing DB pool handles it trivially |
| SPA bundle size | Vite tree-shakes; expected < 500KB gzipped for admin tool scope | Code-split routes with React.lazy() if bundle grows beyond ~2MB |
| CSP in production | CSP stripped for /admin in v1.5 | Harden post-stabilisation: explicit CSP with script-src 'self' and integrity hashes |

---

## Build Order for Phases

```
Phase 1: Infrastructure
  1a. Create admin/ Vite workspace (vite.config.ts, package.json, tsconfig.json)
      Empty SPA that renders "WalletStudentID Admin"
      Verify dist/admin/ is produced by npm run build
  1b. src/plugins/admin-spa.ts — register @fastify/static at /admin
      Verify: GET /admin/ returns index.html in dev (tsx) and prod (dist/)
      Verify: GET /admin/any-path returns index.html (not 404)
      Verify: GET /v1/nonexistent returns JSON 404 (not index.html)
  1c. Extend onSend CSP hook in app.ts
      Verify: /admin routes have no CSP header; /v1/ routes still have CSP

Phase 2: Admin API Authentication
  2a. src/routes/admin/api/index.ts — encapsulated plugin with auth hook
  2b. src/routes/admin/api/auth.ts — POST /admin/api/auth/login
      Unit test: PLATFORM_ADMIN_KEY → role: platform; tenant key → role: tenant; bad key → 401
  2c. Verify: hook does NOT interfere with /v1/ routes or /admin/ static serving

Phase 3: React Login Flow
  3a. admin/src/contexts/AuthContext.tsx — token storage in memory
  3b. admin/src/pages/LoginPage.tsx — key entry form, POST to /admin/api/auth/login
  3c. admin/src/components/ProtectedRoute.tsx — redirect unauthenticated users to /admin/login

Phase 4: Platform Admin Features (depends on Phase 2 + 3)
  4a. Tenant list + create + edit + delete → GET/POST/PATCH/DELETE /admin/api/tenants
  4b. Credential management → GET/POST /admin/api/credentials
  4c. API key management → GET/POST/DELETE /admin/api/api-keys
  4d. Cert health summary → GET /admin/api/credentials (reuse, add health field)
  4e. Bulk job monitoring → GET /admin/api/jobs

Phase 5: Tenant Admin Features (depends on Phase 2 + 3)
  5a. Pass list (paginated, sortable, searchable) → GET /admin/api/passes
  5b. Pass detail view → GET /admin/api/passes/:id
  5c. Delete pass → DELETE /admin/api/passes/:id
  5d. Reissue download links → POST /admin/api/passes/:id/reissue-links

Phase 6: Polish + Docker
  6a. Dockerfile multi-stage build (admin build stage + server build stage)
  6b. Build script integration in root package.json
  6c. Production CSP hardening for /admin routes
```

**Rationale for this order:**
- Phase 1 first: verify the serving plumbing works before building UI features. Discovering that `setNotFoundHandler` leaks globally is a blocking issue — find it early.
- Phase 2 before Phase 3: admin API auth must be stable before the UI can interact with it.
- Phase 4 and 5 in parallel after Phase 3: they share the auth infrastructure but are independent feature areas.

---

## Sources

- Existing codebase (HIGH confidence — read directly):
  - `src/app.ts` — plugin registration sequence, CSP strip hook, helmet setup
  - `src/plugins/admin-auth.ts` — confirms global hook guards `/v1/` only; namespace constraint
  - `src/plugins/tenant-auth.ts` — fp() wrapped; reusable verifyApiKey pattern
  - `src/plugins/database.ts` — (not re-read but known) withTenant wrapper
  - `src/routes/admin/device-logs.ts` — existing `/admin/*` route; no collision with `/admin/api/`
  - `src/config.ts` — PLATFORM_ADMIN_KEY already defined; no new env vars needed
  - `package.json` — type: module (ESM); no @fastify/static in current deps (needs adding)

- @fastify/static README (MEDIUM confidence — web search + search result summaries):
  - `wildcard: false` + `setNotFoundHandler` pattern confirmed for SPA index.html fallback
  - `prefix` option on `fastify.register()` creates encapsulation boundary
  - Source: https://github.com/fastify/fastify-static

- Fastify encapsulation docs (HIGH confidence — documented core behavior):
  - `setNotFoundHandler` is scoped per encapsulation boundary
  - fp() breaks encapsulation — decorators and hooks escape to parent
  - Source: https://fastify.dev/docs/latest/Reference/Plugins/

- Vite configuration (HIGH confidence — official docs):
  - `base` config option controls asset URL prefix
  - `server.proxy` for dev-time API proxying
  - `build.outDir` for output location
  - Source: https://vite.dev/config/

- React Router v6+ BrowserRouter `basename` (HIGH confidence — official docs):
  - `basename="/admin"` required when app is served from a non-root path
  - Source: https://reactrouter.com/

- Token storage (HIGH confidence — Auth0 official guidance + multiple security sources):
  - In-memory (React Context) is recommended for admin tools without refresh tokens
  - localStorage is vulnerable to XSS; no advantage for long-lived API keys
  - Source: https://auth0.com/docs/secure/security-guidance/data-security/token-storage
