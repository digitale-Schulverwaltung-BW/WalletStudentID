# Roadmap: WalletStudentID

## Milestones

- ✅ **v1.0 MVP** — Phases 1-5 (shipped 2026-03-07)
- ✅ **v1.1 Bulk Operations + Cert Alerting** — Phases 6-7 (shipped 2026-03-11)
- 🚧 **v1.5 Admin Web UI** — Phases 8-11 (in progress)

## Phases

<details>
<summary>✅ v1.0 MVP (Phases 1-5) — SHIPPED 2026-03-07</summary>

- [x] Phase 1: Multi-Tenant API Foundation (4/4 plans) — completed 2026-03-03
- [x] Phase 2: Theme System (4/4 plans) — completed 2026-03-03
- [x] Phase 3: Dual-Platform Pass Generation (5/5 plans) — completed 2026-03-06
- [x] Phase 4: Apple Callback Web Service (3/3 plans) — completed 2026-03-06
- [x] Phase 5: Pass Lifecycle + Google Callbacks (3/3 plans) — completed 2026-03-06

Full phase details: .planning/milestones/v1.0-ROADMAP.md

</details>

<details>
<summary>✅ v1.1 Bulk Operations + Cert Alerting (Phases 6-7) — SHIPPED 2026-03-11</summary>

- [x] Phase 6: Bulk Pass Operations (6/6 plans) — completed 2026-03-09
- [x] Phase 7: Certificate Expiration Alerting (5/5 plans) — completed 2026-03-10

Full phase details: .planning/milestones/v1.1-ROADMAP.md

</details>

### 🚧 v1.5 Admin Web UI (In Progress)

**Milestone Goal:** Operational admin web UI embedded in the Fastify server — platform admins manage tenants and credentials, tenant admins manage their passes.

- [x] **Phase 8: Infrastructure Plumbing** - Wire React SPA into Fastify with correct namespace isolation, CSP compatibility, and Docker build pipeline (completed 2026-03-13)
- [x] **Phase 9: Admin Authentication** - Login endpoint + session JWT issuance + role-gated routing in the SPA (planned 2026-03-13) (completed 2026-03-13)
- [x] **Phase 10: Platform Admin Features** - Tenant CRUD, credential management, API key management, bulk job monitoring (completed 2026-03-14)
- [x] **Phase 11: Tenant Admin Features** - Searchable paginated pass list with detail view, delete, and reissue actions (completed 2026-03-16)

## Phase Details

### Phase 8: Infrastructure Plumbing
**Goal**: The React SPA builds and deploys correctly — served from Fastify at `/admin`, isolated from the existing API namespace, compatible with Helmet CSP, and present in the Docker image
**Depends on**: Nothing (first v1.5 phase)
**Requirements**: INFRA-01, INFRA-02, INFRA-03, INFRA-04
**Success Criteria** (what must be TRUE):
  1. `GET /admin/` returns the React SPA `index.html` in a production build
  2. `GET /v1/nonexistent` returns a JSON 404 — not HTML — after static serving is registered
  3. The admin SPA loads without CSP violations when Helmet is active (production build)
  4. Running `docker build` produces an image that includes the compiled `dist/admin/` output
**Plans**: 2 plans

Plans:
- [ ] 08-01-PLAN.md — Admin workspace setup: Vite 6 + React 19 npm workspace, CSP-safe build config, test stubs (RED)
- [ ] 08-02-PLAN.md — Fastify integration + Docker/CI: adminSpaPlugin, app.ts wiring, Dockerfile, GitLab CI update

### Phase 9: Admin Authentication
**Goal**: Admins can log in — platform admin with `PLATFORM_ADMIN_KEY`, tenant admin with a tenant API key — and receive a role-scoped session JWT that gates which screens they can access
**Depends on**: Phase 8
**Requirements**: AUTH-01, AUTH-02, AUTH-03, AUTH-04, AUTH-05
**Success Criteria** (what must be TRUE):
  1. Platform admin can enter `PLATFORM_ADMIN_KEY` in the login form and land on the platform admin dashboard
  2. Tenant admin can enter a tenant API key and land on the pass list (not the tenant management screen)
  3. Unauthenticated requests to `/admin/api/` return 401 — no admin data is accessible without a valid session JWT
  4. A raw API key typed into the login form is never written to `localStorage` or any browser storage — only the resulting JWT is retained (in memory)
  5. Visiting a platform-admin-only screen as a tenant admin redirects to the tenant admin view
**Plans**: 3 plans

Plans:
- [ ] 09-01-PLAN.md — Wave 0: failing test stubs for backend auth (RED)
- [ ] 09-02-PLAN.md — Backend: admin-session plugin + login route + config + app.ts wiring
- [ ] 09-03-PLAN.md — Frontend: TanStack Router + auth helpers + login form + role-gated shells

### Phase 10: Platform Admin Features
**Goal**: A platform admin can manage every operational concern across all tenants from the UI — tenant lifecycle, credentials, API keys, and bulk job monitoring
**Depends on**: Phase 9
**Requirements**: PLAT-01, PLAT-02, PLAT-03, PLAT-04, CRED-01, CRED-02, CRED-03, CRED-04, KEYS-01, KEYS-02, KEYS-03, JOBS-01, JOBS-02
**Success Criteria** (what must be TRUE):
  1. Platform admin can see all tenants with active pass count and a cert health badge (green / yellow / red) on the tenant list page
  2. Platform admin can create, rename, and delete a tenant entirely from the UI (delete requires a confirmation step)
  3. Platform admin can upload an Apple p12 (with passphrase) or Google service account JSON for any tenant and see days-remaining until Apple cert expiry
  4. Platform admin can generate a new API key for any tenant (full value shown once, masked thereafter) and revoke existing keys
  5. Platform admin can view recent bulk jobs across all tenants; active jobs auto-refresh without a manual page reload
**Plans**: 8 plans

Plans:
- [ ] 10-01-PLAN.md — Wave 0: test stubs (RED) + DB migration (key_last4) + missing service functions
- [ ] 10-02-PLAN.md — Backend: tenant CRUD routes (GET/POST/PATCH/DELETE /admin/api/tenants)
- [ ] 10-03-PLAN.md — Backend: credential upload/toggle + API key list/create/revoke routes
- [ ] 10-04-PLAN.md — Backend: cross-tenant bulk jobs route
- [ ] 10-05-PLAN.md — Frontend: UI components (Dialog/Tabs/Badge) + sidebar nav + tenants list page
- [ ] 10-06-PLAN.md — Frontend: tenant detail page (Overview / Credentials / API Keys tabs)
- [ ] 10-07-PLAN.md — Frontend: bulk jobs page + full suite verification + human verify
- [ ] 10-08-PLAN.md — Gap closure: GET credentials endpoint + api-keys name optional (closes CRED-01/02/03 + KEYS-02)

### Phase 11: Tenant Admin Features
**Goal**: A tenant admin can find any pass, inspect its details, and take corrective action — delete a voided pass or reissue download links — entirely from the UI
**Depends on**: Phase 9
**Requirements**: PASS-01, PASS-02, PASS-03, PASS-04, PASS-05, PASS-06, PASS-07
**Success Criteria** (what must be TRUE):
  1. Tenant admin can search passes by student name/identifier, filter by status, and sort by name, status, created date, or valid-until date
  2. URL reflects current page, sort, filter, and search state — sharing the URL reproduces the same view
  3. Tenant admin can click a pass to see full student fields, status, and timestamps on a detail page
  4. Tenant admin can delete a pass (with confirmation) and reissue download links for a pass (copy-to-clipboard modal)
**Plans**: 4 plans

Plans:
- [ ] 11-01-PLAN.md — Wave 0: failing test stubs for backend passes API (RED)
- [ ] 11-02-PLAN.md — Backend: all 4 admin passes routes + app.ts registration
- [ ] 11-03-PLAN.md — Frontend: pass list page (search, tabs, sort, pagination, URL sync)
- [ ] 11-04-PLAN.md — Frontend: pass detail page (student fields, status, timestamps, delete, reissue) + human verify

## Progress

| Phase | Milestone | Plans Complete | Status | Completed |
|-------|-----------|----------------|--------|-----------|
| 1. Multi-Tenant API Foundation | v1.0 | 4/4 | Complete | 2026-03-03 |
| 2. Theme System | v1.0 | 4/4 | Complete | 2026-03-03 |
| 3. Dual-Platform Pass Generation | v1.0 | 5/5 | Complete | 2026-03-06 |
| 4. Apple Callback Web Service | v1.0 | 3/3 | Complete | 2026-03-06 |
| 5. Pass Lifecycle + Google Callbacks | v1.0 | 3/3 | Complete | 2026-03-06 |
| 6. Bulk Pass Operations | v1.1 | 6/6 | Complete | 2026-03-09 |
| 7. Certificate Expiration Alerting | v1.1 | 5/5 | Complete | 2026-03-10 |
| 8. Infrastructure Plumbing | 2/2 | Complete    | 2026-03-13 | - |
| 9. Admin Authentication | 3/3 | Complete   | 2026-03-13 | - |
| 10. Platform Admin Features | 8/8 | Complete    | 2026-03-15 | - |
| 11. Tenant Admin Features | 4/4 | Complete    | 2026-03-16 | - |
