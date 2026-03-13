# Phase 8: Infrastructure Plumbing - Context

**Gathered:** 2026-03-13
**Status:** Ready for planning

<domain>
## Phase Boundary

Wire a React + Vite admin SPA into the existing Fastify server: set up the admin/ npm workspace, configure Vite to build into dist/admin/, register @fastify/static to serve it at /admin, isolate the SPA from the API namespace, ensure Helmet CSP passes cleanly, create the Dockerfile, and update CI. Authentication and all admin UI screens are separate phases.

</domain>

<decisions>
## Implementation Decisions

### Admin workspace structure
- npm workspaces: root package.json declares `workspaces: ["admin"]`
- `admin/` has its own package.json (name: `walletstudentid-admin`) with Vite 6 + React deps
- Single root lockfile covers both server and admin packages
- Vite `outDir` set to `../dist/admin` — builds directly into the project's dist/ folder alongside server.js
- New root scripts:
  - `build:server` — existing tsup command
  - `build:admin` — `npm run build -w admin`
  - `build:all` — `npm run build:server && npm run build:admin`
- CI and Docker call `build:all`

### SPA namespace isolation
- Use explicit SPA routes — NOT @fastify/static wildcard
- Register `@fastify/static` for `/admin/assets` prefix only (serves static files)
- Add explicit `GET /admin` and `GET /admin/*` routes that call `reply.sendFile('index.html')`
- Admin static plugin registered **last** in app.ts — after all /v1/* routes, Apple/Google callbacks, and cron plugins
- Production-only: check if `dist/admin/index.html` exists before registering; skip silently in dev (Vite dev server handles /admin in dev)

### CSP approach
- Configure Vite so the production build emits no inline scripts — Helmet's default CSP passes as-is
- No header removal for /admin routes (unlike the /docs carve-out)
- If a CSP violation occurs, fix it in Vite config (e.g., disable modulePreload polyfill, adjust rollupOptions) — do not remove the CSP header
- Nonce-based CSP is out of scope for this phase

### Dockerfile structure
- 3-stage multi-stage build:
  1. `deps` — `npm ci` (all packages, cached layer)
  2. `build` — `npm run build:all` (server + admin SPA)
  3. `prod` — `npm ci --omit=dev` + copy `dist/` + `src/assets/`
- Base image: `node:24-alpine` (upgrade from node:22-alpine for coherence)
- EXPOSE 3000, CMD `node dist/server.js`
- `.gitlab-ci.yml` updated: base image changed to `node:24-alpine`, new `docker` stage added after `build` using `docker:27` + `docker:27-dind`, runs only on `main` and `tags`

### Claude's Discretion
- Exact Vite config options (plugins, base path, chunk splitting)
- React library choices for the admin SPA (shadcn/ui, TanStack Router, etc.)
- Whether to create a placeholder `admin/src/App.tsx` or a fully wired minimal component
- Exact `.dockerignore` contents
- Whether `src/assets/` copy in Dockerfile is needed (WWDR cert is embedded in the server build)

</decisions>

<specifics>
## Specific Ideas

- No specific product references
- The 3-stage Dockerfile (deps → build → prod) is chosen for Docker layer cache efficiency: `npm ci` only re-runs when package-lock.json changes, not on every code change

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets
- `src/plugins/error-handler.ts` — existing JSON error responses; must remain authoritative for /v1/* (SPA fallback must not intercept these)
- `onSend` hook in app.ts — existing CSP carve-out pattern for /docs; admin SPA deliberately does NOT use this pattern

### Established Patterns
- Plugin registration order in app.ts: plugins → health → /v1 routes → Apple/Google callbacks → admin routes → cron plugins. Admin static plugin goes after all of these.
- `node:22-alpine` in .gitlab-ci.yml — being upgraded to `node:24-alpine` for this phase
- tsup for server build (`src/server.ts` → `dist/server.js`) — stays unchanged
- `npm run build` currently calls tsup only; becomes `build:server` aliased by `build:all`

### Integration Points
- `app.ts` — last ~10 lines: add @fastify/static registration + /admin GET routes (conditional on dist/admin existing)
- `package.json` — add `workspaces` field, add `build:server`/`build:admin`/`build:all` scripts
- New files: `Dockerfile`, `.dockerignore`, `admin/package.json`, `admin/vite.config.ts`, `admin/index.html`, `admin/src/main.tsx`
- `.gitlab-ci.yml` — update base image, add docker stage

</code_context>

<deferred>
## Deferred Ideas

- None — discussion stayed within phase scope

</deferred>

---

*Phase: 08-infrastructure-plumbing*
*Context gathered: 2026-03-13*
