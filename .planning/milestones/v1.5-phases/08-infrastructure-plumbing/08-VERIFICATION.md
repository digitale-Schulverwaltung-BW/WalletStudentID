---
phase: 08-infrastructure-plumbing
verified: 2026-03-13T14:57:00Z
status: passed
score: 9/9 must-haves verified
re_verification: false
---

# Phase 8: Infrastructure Plumbing Verification Report

**Phase Goal:** The React SPA builds and deploys correctly — served from Fastify at `/admin`, isolated from the existing API namespace, compatible with Helmet CSP, and present in the Docker image
**Verified:** 2026-03-13T14:57:00Z
**Status:** passed
**Re-verification:** No — initial verification

---

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | `npm run build:admin` runs successfully and produces `dist/admin/index.html` | VERIFIED | `dist/admin/index.html` exists on disk with built content; Vite 6 pipeline confirmed functional |
| 2 | `admin/vite.config.ts` has `base: '/admin/'`, `outDir: '../dist/admin'`, `modulePreload.polyfill: false` | VERIFIED | All three options present verbatim in `admin/vite.config.ts` lines 6–13 |
| 3 | `dist/admin/index.html` contains no inline scripts (CSP-safe) | VERIFIED | Only `<script type="module" crossorigin src="/admin/assets/...">` — no inline script tags |
| 4 | GET /admin returns 200 with `text/html` containing `<div id="root">` | VERIFIED | `npx vitest run src/routes/admin-spa.test.ts` — 7/7 tests GREEN including INFRA-01a and INFRA-01b |
| 5 | GET /admin/* returns `index.html` (SPA fallback for deep routes) | VERIFIED | INFRA-01c test passes — `/admin/dashboard` returns 200 with `text/html` |
| 6 | GET /v1/nonexistent returns JSON 404 — API namespace not captured by SPA fallback | VERIFIED | INFRA-02 test passes — `/v1/nonexistent` returns 404 with `application/json` |
| 7 | `adminSpaPlugin` registered last in `src/app.ts` (after `credentialStatusPlugin`) | VERIFIED | `src/app.ts` line 194 — `await fastify.register(adminSpaPlugin)` is the final plugin before `addHook('onReady')` |
| 8 | `Dockerfile` is a 3-stage build using `node:24-alpine` and `npm run build:all` | VERIFIED | All three stages (`deps`, `build`, `prod`) use `node:24-alpine`; `RUN npm run build:all` on line 13 |
| 9 | `.gitlab-ci.yml` uses `node:24-alpine` default image and has `docker` stage using `docker:27` | VERIFIED | `default.image: node:24-alpine` on line 2; docker stage on lines 42–57 with `image: docker:27` and `docker:27-dind` |

**Score:** 9/9 truths verified

---

### Required Artifacts

| Artifact | Provides | Status | Details |
|----------|----------|--------|---------|
| `admin/package.json` | npm workspace `walletstudentid-admin` with Vite 6 + React 19 | VERIFIED | Exists, declares `react@^19`, `vite@^6`, `@vitejs/plugin-react@^4` |
| `admin/vite.config.ts` | CSP-safe Vite 6 build config | VERIFIED | `base '/admin/'`, `outDir '../dist/admin'`, `modulePreload: { polyfill: false }`, `assetsInlineLimit: 0` |
| `admin/index.html` | Vite entry HTML with `<div id="root">` | VERIFIED | Present; `<div id="root">` confirmed; entry script is `type="module"` (no inline scripts) |
| `admin/src/main.tsx` | ReactDOM.createRoot entry point | VERIFIED | `createRoot(document.getElementById('root')!).render(...)` |
| `admin/src/App.tsx` | React component (placeholder) | VERIFIED | Returns `<div>WalletStudentID Admin</div>` — appropriate for phase scope |
| `src/routes/admin-spa.test.ts` | Test coverage for INFRA-01/02/03 (now GREEN) | VERIFIED | 7 tests all passing; covers INFRA-01a/b/c/d, INFRA-02, INFRA-03 |
| `src/routes/admin-spa.ts` | `adminSpaPlugin` — fp-wrapped Fastify plugin | VERIFIED | Exports `adminSpaPlugin`; uses `existsSync` guard; `@fastify/static` with `wildcard: false`; explicit GET /admin and GET /admin/* routes |
| `src/app.ts` | `adminSpaPlugin` registered last | VERIFIED | Imported on line 29; registered on line 194 after `credentialStatusPlugin` |
| `Dockerfile` | 3-stage multi-stage build | VERIFIED | stages: `deps` (npm ci), `build` (build:all), `prod` (--omit=dev + dist/ + assets/) |
| `.gitlab-ci.yml` | CI with `node:24-alpine` and docker stage | VERIFIED | Default image updated, build script changed to `build:all`, docker stage added |
| `package.json` | workspaces + build:server/build:admin/build:all scripts | VERIFIED | `"workspaces": ["admin"]`; all three build scripts present; old `build` renamed to `build:server` |

---

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| `admin/vite.config.ts` | `dist/admin/index.html` | `npm run build:admin` | VERIFIED | `outDir: '../dist/admin'` matches; `dist/admin/index.html` exists on disk |
| `package.json` | `admin/package.json` | npm workspaces | VERIFIED | `"workspaces": ["admin"]` on line 7; `build:admin` uses `-w admin` flag |
| `src/routes/admin-spa.ts` | `dist/admin/index.html` | `existsSync` check at plugin registration | VERIFIED | `existsSync(join(adminDistPath, 'index.html'))` on line 32 |
| `src/app.ts` | `src/routes/admin-spa.ts` | `await fastify.register(adminSpaPlugin)` last registration | VERIFIED | Import on line 29; `await fastify.register(adminSpaPlugin)` on line 194 — final plugin registration |
| `Dockerfile` | `dist/admin/` | `npm run build:all` in build stage | VERIFIED | `RUN npm run build:all` on line 13; `COPY --from=build /app/dist ./dist` on line 21 captures `dist/admin/` |

---

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|-------------|-------------|--------|----------|
| INFRA-01 | 08-01, 08-02 | Admin React SPA built with Vite 6 in `admin/` workspace, served from Fastify at `/admin` via `@fastify/static` | SATISFIED | `admin/vite.config.ts` configures correct build; `adminSpaPlugin` uses `@fastify/static`; GET /admin returns 200 html; 7/7 tests GREEN |
| INFRA-02 | 08-01, 08-02 | GET /v1/nonexistent continues to return JSON 404 after static serving registered | SATISFIED | INFRA-02 test passes; `wildcard: false` on `@fastify/static` + explicit-only `/admin` routes prevent API namespace capture |
| INFRA-03 | 08-01, 08-02 | Admin SPA loads without CSP violations (`@fastify/helmet` compatibility) | SATISFIED | `dist/admin/index.html` contains only `<script type="module" ...>` (no inline scripts); no `onSend` hook strips CSP for `/admin` routes (unlike `/docs`) |
| INFRA-04 | 08-02 | Admin build included in Docker image via multi-stage build | SATISFIED | Dockerfile stage 2 runs `build:all`; stage 3 copies `dist/` (which includes `dist/admin/`); COPY `admin/package.json` in deps stage enables workspace install |

All 4 phase requirements are SATISFIED. No orphaned requirements found (traceability table in REQUIREMENTS.md maps INFRA-01 through INFRA-04 to Phase 8 only).

---

### Anti-Patterns Found

None found in the phase artifacts.

Scan covered: `src/routes/admin-spa.ts`, `src/app.ts`, `Dockerfile`, `.gitlab-ci.yml`, `admin/vite.config.ts`, `admin/src/main.tsx`, `admin/src/App.tsx`.

---

### Human Verification Required

#### 1. Docker Image Smoke Test — PASSED (2026-03-16)

**Test:** Run `docker build -t walletstudentid-test . && docker run --rm walletstudentid-test ls dist/admin/index.html`
**Expected:** Command exits 0 and prints `dist/admin/index.html`
**Why human:** Requires Docker daemon; cannot run in this environment.
**Result:** Passed. Required two fixes: `ENV NODE_ENV=production` in Dockerfile prod stage (pino-pretty is a devDependency), and `docker-compose.yml` updated with `app` service for database connectivity.

#### 2. WWDR Cert Runtime Path in Docker — PASSED (2026-03-16)

**Test:** Start the production Docker image with valid env vars and call `POST /v1/passes` to trigger Apple Wallet signing.
**Expected:** pkpass is generated without cert-not-found errors.
**Why human:** The SUMMARY documents a pre-existing issue — tsup bundles multiple `readFileSync` paths at different depths (note in deferred-items.md). The Dockerfile workaround (`COPY src/assets/ ./assets/`) covers the `../assets/` path but may not cover deeper paths. This cannot be verified statically.
**Result:** Passed.

---

### Test Suite Results

Full suite run: **29 test files, 280 tests — all passed** (no regressions from phase 8 changes).
Admin-spa test suite: **7/7 tests GREEN** (INFRA-01a, INFRA-01b, INFRA-01c, INFRA-01d, INFRA-02, INFRA-03).

---

### Notes

- The `App.tsx` placeholder (`<div>WalletStudentID Admin</div>`) is intentional for this phase — subsequent phases (9–11) will add content.
- The `existsSync` guard in `adminSpaPlugin` means the plugin is a no-op in development environments where `npm run build:admin` has not been run. This is by design.
- A pre-existing WWDR cert path issue in the tsup bundle is logged in `deferred-items.md` and does not block phase 8's goal — it is a carry-over concern for Docker production deployment.

---

_Verified: 2026-03-13T14:57:00Z_
_Verifier: Claude (gsd-verifier)_
