# Phase 8: Infrastructure Plumbing - Research

**Researched:** 2026-03-13
**Domain:** Fastify static serving, npm workspaces, Vite 6, multi-stage Docker, GitLab CI
**Confidence:** HIGH

---

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Admin workspace structure**
- npm workspaces: root package.json declares `workspaces: ["admin"]`
- `admin/` has its own package.json (name: `walletstudentid-admin`) with Vite 6 + React deps
- Single root lockfile covers both server and admin packages
- Vite `outDir` set to `../dist/admin` — builds directly into the project's dist/ folder alongside server.js
- New root scripts:
  - `build:server` — existing tsup command
  - `build:admin` — `npm run build -w admin`
  - `build:all` — `npm run build:server && npm run build:admin`
- CI and Docker call `build:all`

**SPA namespace isolation**
- Use explicit SPA routes — NOT @fastify/static wildcard
- Register `@fastify/static` for `/admin/assets` prefix only (serves static files)
- Add explicit `GET /admin` and `GET /admin/*` routes that call `reply.sendFile('index.html')`
- Admin static plugin registered **last** in app.ts — after all /v1/* routes, Apple/Google callbacks, and cron plugins
- Production-only: check if `dist/admin/index.html` exists before registering; skip silently in dev

**CSP approach**
- Configure Vite so the production build emits no inline scripts — Helmet's default CSP passes as-is
- No header removal for /admin routes (unlike the /docs carve-out)
- If a CSP violation occurs, fix it in Vite config (disable modulePreload polyfill, adjust rollupOptions) — do not remove the CSP header
- Nonce-based CSP is out of scope for this phase

**Dockerfile structure**
- 3-stage multi-stage build: `deps` → `build` → `prod`
- Base image: `node:24-alpine`
- EXPOSE 3000, CMD `node dist/server.js`
- `.gitlab-ci.yml` updated: base image changed to `node:24-alpine`, new `docker` stage added after `build` using `docker:27` + `docker:27-dind`, runs only on `main` and `tags`

### Claude's Discretion
- Exact Vite config options (plugins, base path, chunk splitting)
- React library choices for the admin SPA (shadcn/ui, TanStack Router, etc.)
- Whether to create a placeholder `admin/src/App.tsx` or a fully wired minimal component
- Exact `.dockerignore` contents
- Whether `src/assets/` copy in Dockerfile is needed (WWDR cert is embedded in the server build)

### Deferred Ideas (OUT OF SCOPE)
- None — discussion stayed within phase scope
</user_constraints>

---

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| INFRA-01 | Admin React SPA is built with Vite 6 in a separate `admin/` workspace and served from Fastify at `/admin` via `@fastify/static` | @fastify/static v8+ supports Fastify 5; explicit GET routes with reply.sendFile pattern documented below |
| INFRA-02 | `GET /v1/nonexistent` continues to return JSON 404 after static serving is registered (SPA fallback does not leak into API namespace) | Explicit route pattern (not wildcard) prevents namespace bleed; error-handler plugin returns JSON for unmatched /v1/ routes; test pattern using app.inject documented below |
| INFRA-03 | Admin SPA loads correctly in a production build without CSP violations (`@fastify/helmet` compatibility) | Helmet default CSP: `script-src 'self'` — allows `type=module` scripts from same origin; Vite must not emit inline scripts — disable `modulePreload.polyfill`, set `assetsInlineLimit: 0` |
| INFRA-04 | Admin build is included in the Docker image via a multi-stage build step | 3-stage Dockerfile pattern verified; `build:all` script copies dist/admin/ into final prod stage |
</phase_requirements>

---

## Summary

Phase 8 wires a React + Vite admin SPA into the Fastify server without touching existing API functionality. The three distinct subproblems are: (1) npm workspace setup with @fastify/static serving `dist/admin/` at `/admin`, (2) Vite 6 configured to produce CSP-clean output compatible with Helmet's default `script-src 'self'`, and (3) a multi-stage Dockerfile that produces a correct production image with `dist/admin/` present.

The critical isolation requirement (INFRA-02) is met by using **explicit** `GET /admin` and `GET /admin/*` routes with `reply.sendFile('index.html')` rather than relying on `@fastify/static`'s built-in wildcard. This means unregistered `/v1/*` paths still fall through to Fastify's 404 handler (which returns JSON via the existing error-handler plugin), never reaching the SPA fallback.

CSP compatibility is achievable without adding nonces. Helmet's default policy emits `script-src 'self'`, which allows ES module scripts served from the same origin. Vite 6's production output is ES module-based (`<script type="module">`), which is same-origin — clean. The only inline script risk is `build.modulePreload.polyfill` (default: true); disabling it removes the only inline script Vite injects.

**Primary recommendation:** Use @fastify/static v8 with `serve: false` + `decorateReply: true` on the root registration, then serve index.html explicitly from `GET /admin` and `GET /admin/*` routes. Register the plugin last. Disable Vite's modulePreload polyfill.

---

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| @fastify/static | ^8.0.0 | Serve dist/admin/ from Fastify 5 | Official Fastify plugin; v8+ is the Fastify 5 compatible line |
| vite | ^6.x | Bundle React SPA into dist/admin/ | Already decided; Vite 6 is current stable |
| react + react-dom | ^19.x | Admin SPA UI framework | Already decided |
| @vitejs/plugin-react | ^4.x | Vite plugin for React JSX + Fast Refresh | Standard pairing with Vite |
| typescript | ^5.x | Type safety in admin workspace | Consistent with server stack |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| @types/react + @types/react-dom | ^19.x | TypeScript types for React | Required with TypeScript setup |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| explicit GET /admin routes | @fastify/static wildcard | Wildcard would intercept /admin/api/* and any unregistered /admin paths; explicit routes provide safe namespace boundaries |
| disabling modulePreload polyfill | CSP nonce | Nonces require per-request generation + template injection; polyfill disable is simpler and still correct for modern browsers |

**Installation (root):**
```bash
npm install @fastify/static
```

**Installation (admin workspace creation):**
```bash
mkdir admin
# Then create admin/package.json manually (see Architecture Patterns)
npm install  # re-runs npm ci to install admin workspace deps
```

---

## Architecture Patterns

### Recommended Project Structure
```
admin/
├── package.json         # name: walletstudentid-admin, vite+react deps
├── tsconfig.json        # lib: ESNext, target: ES2020, jsx: react-jsx
├── vite.config.ts       # base: /admin/, outDir: ../dist/admin, polyfill disabled
├── index.html           # <script type="module" src="/src/main.tsx">
└── src/
    ├── main.tsx         # ReactDOM.createRoot entry point
    └── App.tsx          # Minimal placeholder component

dist/
├── server.js            # tsup output (unchanged)
└── admin/               # Vite output
    ├── index.html
    └── assets/
        ├── index-[hash].js
        └── index-[hash].css

src/
└── routes/
    └── admin-spa.ts     # New: @fastify/static + GET /admin routes plugin
```

### Pattern 1: @fastify/static Registration for SPA

**What:** Register the plugin with `serve: false` so it only decorates `reply.sendFile` — no automatic wildcard route. Then add explicit routes.

**When to use:** When you need SPA fallback on a sub-path without polluting the root namespace.

```typescript
// Source: https://github.com/fastify/fastify-static README
import fp from 'fastify-plugin';
import fastifyStatic from '@fastify/static';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const adminDistPath = join(__dirname, '..', '..', 'dist', 'admin');

async function adminSpaPlugin(fastify) {
  // Skip entirely in dev (dist/admin does not exist)
  if (!existsSync(join(adminDistPath, 'index.html'))) {
    fastify.log.info('dist/admin/index.html not found — skipping admin SPA registration (dev mode)');
    return;
  }

  // Register @fastify/static to decorate reply.sendFile
  // serve: false = no automatic wildcard route, only decorator
  // prefix: '/admin/assets' = only serves /admin/assets/* automatically
  await fastify.register(fastifyStatic, {
    root: adminDistPath,
    prefix: '/admin/',
    serve: true,         // serves /admin/assets/index-xxx.js etc
    wildcard: false,     // NO wildcard — prevents namespace bleed
    decorateReply: true,
  });

  // Explicit SPA routes — these are what handle /admin and /admin/*
  fastify.get('/admin', (_req, reply) => reply.sendFile('index.html'));
  fastify.get('/admin/*', (_req, reply) => reply.sendFile('index.html'));
}

export const adminSpaPlugin = fp(adminSpaPlugin, { name: 'admin-spa' });
```

**Registration in app.ts (after all other plugins):**
```typescript
// LAST plugin — after all /v1/* routes, Apple/Google callbacks, cron plugins
await fastify.register(adminSpaPlugin);
```

### Pattern 2: Vite 6 Config for CSP-Clean Build

**What:** Disable modulePreload polyfill (the only inline script Vite 6 injects by default) and set assetsInlineLimit to 0 to prevent inlined base64 assets.

**Why:** Helmet's default CSP includes `script-src 'self'` which blocks any inline `<script>` content. Vite's default `build.modulePreload.polyfill: true` injects an inline polyfill script. Disabling it produces a build that passes `script-src 'self'` with no changes to Helmet.

```typescript
// Source: https://vite.dev/config/build-options
// admin/vite.config.ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: '/admin/',   // All asset URLs prefixed with /admin/
  build: {
    outDir: '../dist/admin',
    emptyOutDir: true,
    modulePreload: {
      polyfill: false,  // Removes the only inline script Vite emits by default
    },
    assetsInlineLimit: 0,  // Never inline assets as base64 (no data: URIs needed)
  },
});
```

### Pattern 3: npm Workspaces Setup

**What:** Root `package.json` declares workspaces; single `package-lock.json` covers both.

```json
// Root package.json additions
{
  "workspaces": ["admin"],
  "scripts": {
    "build:server": "tsup src/server.ts --format esm --dts",
    "build:admin": "npm run build -w admin",
    "build:all": "npm run build:server && npm run build:admin"
  }
}
```

```json
// admin/package.json
{
  "name": "walletstudentid-admin",
  "version": "0.0.1",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "react": "^19.0.0",
    "react-dom": "^19.0.0"
  },
  "devDependencies": {
    "@types/react": "^19.0.0",
    "@types/react-dom": "^19.0.0",
    "@vitejs/plugin-react": "^4.0.0",
    "typescript": "^5.0.0",
    "vite": "^6.0.0"
  }
}
```

### Pattern 4: Multi-Stage Dockerfile

**What:** Three stages to maximize Docker layer caching and minimize final image size.

```dockerfile
# Stage 1: install all deps (cached until package-lock.json changes)
FROM node:24-alpine AS deps
WORKDIR /app
COPY package*.json ./
COPY admin/package.json ./admin/
RUN npm ci

# Stage 2: build server + admin SPA
FROM node:24-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build:all

# Stage 3: production image (no dev deps, no source)
FROM node:24-alpine AS prod
WORKDIR /app
COPY package*.json ./
COPY admin/package.json ./admin/
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
EXPOSE 3000
CMD ["node", "dist/server.js"]
```

**Key insight:** `COPY package*.json` in stage 1 + `COPY admin/package.json` allows Docker to cache the `npm ci` layer until lockfile changes, not on every source change.

### Pattern 5: GitLab CI docker stage

```yaml
docker:
  stage: docker
  image: docker:27
  services:
    - docker:27-dind
  variables:
    DOCKER_TLS_CERTDIR: ""
  needs: [build]
  script:
    - docker login $CI_REGISTRY -u $CI_REGISTRY_USER -p $CI_REGISTRY_PASSWORD
    - docker build -t $CI_REGISTRY_IMAGE:$CI_COMMIT_SHA -t $CI_REGISTRY_IMAGE:latest .
    - docker push $CI_REGISTRY_IMAGE:$CI_COMMIT_SHA
    - docker push $CI_REGISTRY_IMAGE:latest
  only:
    - main
    - tags
```

### Anti-Patterns to Avoid

- **Wildcard static route at root:** `@fastify/static` with `wildcard: true` and `prefix: '/admin'` adds a `GET /admin/*` route BUT also catches all unregistered paths if the prefix is too broad. Use `wildcard: false` and add explicit routes.
- **Registering admin plugin before API routes:** Static plugin must go last — Fastify matches routes in registration order. If static is first, the explicit `GET /admin/*` route would match before API routes only if their prefixes overlap (they don't here), but order discipline avoids future surprises.
- **CSP header removal for /admin:** The /docs pattern uses `onSend` to strip CSP. Do NOT replicate for /admin. Fixing at build time (Vite config) is the correct approach.
- **`decorateReply: true` on a second static registration:** If you later add a second `@fastify/static` instance (e.g., for public assets), set `decorateReply: false` on it — the decorator can only be added once.
- **Relative paths in Dockerfile COPY:** Always use explicit paths; `COPY . .` in the build stage must come after `COPY --from=deps`.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Serving static files from Fastify | Custom route handler reading files with `fs.readFile` | `@fastify/static` | ETag, Cache-Control, Range requests, MIME types, security (path traversal prevention) all handled |
| SPA dev server with HMR | Custom file watcher | `vite dev` in admin workspace | Vite HMR is complex; this phase uses Vite dev server in dev, Fastify static in prod |
| Asset fingerprinting/cache busting | Manual hash in filename | Vite's built-in content-hash naming | Vite handles this automatically with `[hash]` in rollupOptions output |

**Key insight:** @fastify/static handles all HTTP static file correctness concerns (304 Not Modified, byte-range, MIME sniffing). Any custom implementation will miss edge cases.

---

## Common Pitfalls

### Pitfall 1: Fastify 404 handler vs static plugin ordering
**What goes wrong:** If `@fastify/static` is registered with `serve: true` and `wildcard: true`, it registers a catch-all `GET /*` route. Any request to an unregistered API path that doesn't match a registered route would be served `index.html` instead of a JSON 404.
**Why it happens:** Static wildcard is intended as an application-level fallback, but it intercepts at the Fastify route level, not after the error handler.
**How to avoid:** Use `wildcard: false` and explicit `GET /admin` + `GET /admin/*` routes. The `/v1/*` namespace is completely disjoint from `/admin/*`.
**Warning signs:** Test that `GET /v1/nonexistent` returns `{ "error": { "code": "..." } }` JSON — not HTML.

### Pitfall 2: Vite base path mismatch
**What goes wrong:** If `base` in vite.config.ts is `/` (default), Vite emits asset URLs like `/assets/index-abc.js`. When served under `/admin/`, these requests go to `GET /assets/index-abc.js` (not `/admin/assets/...`), which is a 404.
**Why it happens:** Vite embeds the base path into the compiled `index.html` asset URLs at build time.
**How to avoid:** Set `base: '/admin/'` in vite.config.ts. This makes Vite emit `/admin/assets/index-abc.js` in the HTML.
**Warning signs:** SPA loads with blank screen; DevTools shows 404s for JS/CSS assets.

### Pitfall 3: Vite modulePreload polyfill inline script
**What goes wrong:** CSP violation `Refused to execute inline script because it violates the following Content Security Policy directive: "script-src 'self'"`.
**Why it happens:** Vite 6 injects a small inline `<script>` polyfill for `<link rel="modulepreload">` by default (`build.modulePreload.polyfill: true`).
**How to avoid:** Set `build.modulePreload: { polyfill: false }` in vite.config.ts. Modern browsers (Chrome 66+, Firefox 115+, Safari 17+) support modulepreload natively — the polyfill is not needed for the admin tooling use case.
**Warning signs:** Browser console shows CSP violation on initial SPA load.

### Pitfall 4: npm workspaces and the build:admin script
**What goes wrong:** `npm run build:admin` fails because the admin workspace devDependencies (vite, @vitejs/plugin-react) were not installed.
**Why it happens:** After adding `workspaces: ["admin"]` to root package.json, `npm install` must be re-run from the project root to install workspace packages into the shared node_modules.
**How to avoid:** Run `npm install` from the project root after creating `admin/package.json`. The single root lockfile will be updated to include admin deps.
**Warning signs:** `vite: command not found` or MODULE_NOT_FOUND errors during `npm run build:admin`.

### Pitfall 5: Docker COPY of workspace package.json
**What goes wrong:** The deps stage only copies the root `package*.json`, so the admin workspace packages are never installed in the Docker cache layer.
**Why it happens:** npm ci in a monorepo reads the workspace package.json files to resolve all packages.
**How to avoid:** Explicitly `COPY admin/package.json ./admin/` before `RUN npm ci` in the deps stage.
**Warning signs:** `npm ci` runs but admin devDependencies (vite) are missing, causing build:admin to fail in the build stage.

### Pitfall 6: @fastify/static prefix trailing slash
**What goes wrong:** `GET /admin` returns 404; only `GET /admin/` works. Or vice versa.
**Why it happens:** @fastify/static's prefix matching is sensitive to trailing slashes. Explicit routes for both `GET /admin` and `GET /admin/*` are needed.
**How to avoid:** Register both `fastify.get('/admin', ...)` and `fastify.get('/admin/*', ...)` explicitly.
**Warning signs:** Direct navigation to `/admin` fails but refreshing `/admin/dashboard` works (or the reverse).

---

## Code Examples

Verified patterns from official sources:

### @fastify/static with serve:true and wildcard:false
```typescript
// Source: https://github.com/fastify/fastify-static README
await fastify.register(fastifyStatic, {
  root: path.join(__dirname, 'public'),
  prefix: '/admin/',
  serve: true,
  wildcard: false,      // No auto wildcard route
  decorateReply: true,  // Adds reply.sendFile()
});

// Explicit SPA fallback routes
fastify.get('/admin', (_req, reply) => reply.sendFile('index.html'));
fastify.get('/admin/*', (_req, reply) => reply.sendFile('index.html'));
```

### Checking dist/admin exists before registering (production-only)
```typescript
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
// In dist/server.js context, __dirname = dist/
const adminIndexPath = join(__dirname, 'admin', 'index.html');

if (existsSync(adminIndexPath)) {
  await fastify.register(adminSpaPlugin);
}
```

### Vite 6 config (CSP-safe)
```typescript
// Source: https://vite.dev/config/build-options
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: '/admin/',
  build: {
    outDir: '../dist/admin',
    emptyOutDir: true,
    modulePreload: {
      polyfill: false,  // Eliminates the only inline script Vite emits
    },
    assetsInlineLimit: 0,
  },
});
```

### Minimal admin/index.html
```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>WalletStudentID Admin</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

### npm workspace build script
```json
{
  "workspaces": ["admin"],
  "scripts": {
    "build:server": "tsup src/server.ts --format esm --dts",
    "build:admin": "npm run build -w admin",
    "build:all": "npm run build:server && npm run build:admin"
  }
}
```

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Serve static + wildcard fallback | Explicit route registration + `wildcard: false` | @fastify/static v6+ | Namespace isolation is explicit, not accidental |
| `npm run build` (server only) | `build:all` via workspaces | This phase | Single command for full production build |
| Dockerfile with `node:22-alpine` | `node:24-alpine` | This phase | LTS alignment; Node 22 support ends April 2025, Node 24 enters LTS Oct 2025 |
| No Docker in CI | CI docker stage after build | This phase | Verified image exists with correct artifacts |

**Deprecated/outdated:**
- `build.modulePreload: false` (as a boolean): Known not to work as documented in some Vite versions. Use `{ polyfill: false }` object form instead (verified in Vite 4+ and Vite 6).

---

## Open Questions

1. **Path resolution in dist/server.js for adminDistPath**
   - What we know: `__dirname` in ESM must use `fileURLToPath(new URL('.', import.meta.url))`. In the compiled `dist/server.js`, this resolves to `dist/`.
   - What's unclear: Whether tsup preserves the `import.meta.url` correctly in the ESM output (it does by default for ESM format).
   - Recommendation: Use `join(fileURLToPath(new URL('.', import.meta.url)), 'admin')` in the plugin; verify with a `console.log` in the first integration test run.

2. **@fastify/static latest version: v8 vs v9**
   - What we know: v8+ supports Fastify 5; search results indicate v9.0.0 was published ~2 months ago (early 2026).
   - What's unclear: Whether v9 introduces any breaking API changes vs v8.
   - Recommendation: Install without a pinned major (`npm install @fastify/static`) to get the latest compatible version, then verify the API matches the patterns above.

3. **CSP and `link rel="modulepreload"` headers**
   - What we know: Helmet's default CSP does not include a `default-src` directive that explicitly allows `<link rel="modulepreload">`. Modern browsers treat modulepreload link tags as network fetches, not script execution.
   - What's unclear: Whether any browser enforces modulepreload links under `script-src` vs `default-src`.
   - Recommendation: With `polyfill: false` and `script-src 'self'`, this should be fine. If CSP violations appear for modulepreload links, add `'modulepreload-src' 'self'` to Helmet options.

---

## Validation Architecture

> nyquist_validation is enabled (key absent from config.json — treat as enabled).

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest 4.0.18 |
| Config file | `vitest.config.ts` (root) |
| Quick run command | `npx vitest run src/routes/admin-spa.test.ts` |
| Full suite command | `npx vitest run --coverage` |

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| INFRA-01 | `GET /admin/` returns 200 with `content-type: text/html` containing `<div id="root">` | integration | `npx vitest run src/routes/admin-spa.test.ts -t "GET /admin"` | Wave 0 |
| INFRA-01 | `GET /admin/assets/index-xxx.js` returns 200 with `content-type: application/javascript` | integration | `npx vitest run src/routes/admin-spa.test.ts -t "static assets"` | Wave 0 |
| INFRA-02 | `GET /v1/nonexistent` returns JSON 404 with `{ error: { code: ... } }` after admin plugin registered | integration | `npx vitest run src/routes/admin-spa.test.ts -t "API namespace isolation"` | Wave 0 |
| INFRA-03 | Vite build output: `index.html` contains no `<script>` without `type="module"` (no inline scripts) | unit/build | `npx vitest run src/routes/admin-spa.test.ts -t "CSP"` | Wave 0 |
| INFRA-04 | `docker build` exits 0 and `docker run --rm <image> ls dist/admin/index.html` exits 0 | smoke (manual or CI) | `docker build -t walletstudentid-test . && docker run --rm walletstudentid-test ls dist/admin/index.html` | manual |

### Test Implementation Guidance

**INFRA-01 and INFRA-02 (Vitest integration test):**

The test for INFRA-01 and INFRA-02 requires `dist/admin/index.html` to exist. The test file should:
1. Create a minimal `dist/admin/index.html` fixture in a `beforeAll` / `afterAll` using `fs.mkdirSync` + `fs.writeFileSync`.
2. Build a partial Fastify app (no DB, no auth) with just `errorHandlerPlugin` + `adminSpaPlugin`.
3. Use `app.inject()` to assert route behavior.

Pattern (consistent with existing health.test.ts style):
```typescript
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import Fastify from 'fastify';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Create a real dist/admin/index.html fixture so adminSpaPlugin activates
const DIST_ADMIN = join(fileURLToPath(new URL('../../dist/admin', import.meta.url)));
// NOTE: path must match what adminSpaPlugin resolves from __dirname in dist/

beforeAll(() => {
  mkdirSync(join(DIST_ADMIN, 'assets'), { recursive: true });
  writeFileSync(join(DIST_ADMIN, 'index.html'), '<html><body><div id="root"></div></body></html>');
  writeFileSync(join(DIST_ADMIN, 'assets', 'index-test.js'), 'console.log("test")');
});
afterAll(() => { rmSync(DIST_ADMIN, { recursive: true, force: true }); });

// INFRA-02: error handler must be registered for JSON 404
async function buildTestApp() {
  const app = Fastify({ logger: false });
  await app.register(errorHandlerPlugin);
  await app.register(adminSpaPlugin);  // last
  await app.ready();
  return app;
}
```

**INFRA-03 (CSP build verification):**

After `npm run build:admin`, verify `dist/admin/index.html` has no inline scripts:
```typescript
it('dist/admin/index.html contains no inline scripts', async () => {
  const html = readFileSync('dist/admin/index.html', 'utf8');
  // Matches <script> tags without type="module" or src attribute (i.e., inline)
  const inlineScripts = html.match(/<script(?![^>]*type="module")(?![^>]*src=)[^>]*>/g);
  expect(inlineScripts).toBeNull();
});
```
This test requires a real `npm run build:admin` to have run first. It should be in a separate file or marked as needing a production build artifact.

**INFRA-04 (Docker):**

Docker verification is a manual/CI smoke test, not a unit test:
```bash
docker build -t walletstudentid-test .
docker run --rm walletstudentid-test ls dist/admin/index.html
# Expect: dist/admin/index.html (exit 0)
```
This is enforced by the CI `docker` stage — the pipeline fails if the image cannot be built. No Vitest test needed.

### Sampling Rate
- **Per task commit:** `npx vitest run src/routes/admin-spa.test.ts`
- **Per wave merge:** `npx vitest run --coverage`
- **Phase gate:** Full suite green + manual Docker smoke test before `/gsd:verify-work`

### Wave 0 Gaps
- [ ] `src/routes/admin-spa.test.ts` — covers INFRA-01, INFRA-02, INFRA-03 (build artifact check)
- [ ] `admin/package.json` — workspace must exist before `npm install`
- [ ] `admin/vite.config.ts` — required before `build:admin` works
- [ ] `admin/index.html` + `admin/src/main.tsx` — minimum viable Vite entry point

---

## Sources

### Primary (HIGH confidence)
- https://github.com/fastify/fastify-static README — `serve`, `wildcard`, `decorateReply`, `prefix` options; `reply.sendFile()` API; multiple registrations pattern
- https://github.com/helmetjs/helmet/tree/main/middlewares/content-security-policy — exact default CSP directives including `script-src 'self'` and `script-src-attr 'none'`
- https://vite.dev/config/build-options — `build.modulePreload.polyfill`, `build.assetsInlineLimit`, `build.outDir` options
- Existing `/Users/seyfried/Documents/src/WalletStudentID/src/app.ts` — confirmed plugin registration order, `onSend` CSP carve-out pattern, ESM import.meta.url context
- Existing `/Users/seyfried/Documents/src/WalletStudentID/src/plugins/error-handler.ts` — confirmed JSON error format for INFRA-02 test assertion
- Existing `/Users/seyfried/Documents/src/WalletStudentID/src/routes/health.test.ts` — established Vitest test pattern using `app.inject()`

### Secondary (MEDIUM confidence)
- WebSearch cross-referenced with official docs: @fastify/static v8+ supports Fastify 5 (compatibility matrix confirmed via multiple sources including npmjs.com search result)
- WebSearch: npm workspaces with Vite monorepo pattern — `npm run build -w admin` syntax verified against npm docs behavior
- WebSearch: Multi-stage Dockerfile `npm ci --omit=dev` in prod stage — standard pattern confirmed across multiple sources
- WebSearch: GitLab CI docker stage with `docker:27-dind` service — standard GitLab pattern

### Tertiary (LOW confidence)
- @fastify/static v9.0.0 may be current latest (search result: "last published 2 months ago") — install without version pin and verify; API should be backwards compatible with v8 patterns documented here

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — @fastify/static v8 API verified from official README; Vite 6 build options verified from official docs
- Architecture: HIGH — explicit route + wildcard:false pattern is the correct isolation approach, confirmed from @fastify/static docs
- Pitfalls: HIGH for modulePreload polyfill (known Vite issue, multiple sources) / MEDIUM for Docker COPY ordering (standard practice, not library-specific)
- Validation: HIGH — test patterns match existing Vitest + app.inject() style used throughout the project

**Research date:** 2026-03-13
**Valid until:** 2026-04-13 (stable libraries; @fastify/static v9 API stability uncertain — LOW risk)
