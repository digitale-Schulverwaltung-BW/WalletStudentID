# Retrospective: WalletStudentID

---

## Milestone: v1.0 MVP

**Shipped:** 2026-03-07
**Phases:** 5 | **Plans:** 19
**Timeline:** 2026-03-03 → 2026-03-06 (4 days)
**Sessions:** 3 active days (Mar 3: 48 commits, Mar 4: 12 commits, Mar 6: 45 commits)

### What Was Built

- Multi-tenant Fastify/TypeScript API with PostgreSQL RLS and AES-256-GCM credential encryption
- Abstract dual-platform theme system: JSON canonical positions (header, primary, secondary, auxiliary, back) translate to both Apple pass.json and Google PassObject without platform bias
- Apple .pkpass generation with PKCS#7 signing, SHA manifest, passkit-generator + node-forge p12 extraction
- Google Wallet pass generation via direct REST fetch calls with RS256 JWT save links
- Full Apple PassKit Web Service (5 endpoints) + APNs push notifications with per-tenant Provider lifecycle
- Pass PATCH/DELETE lifecycle with Google PATCH propagation and APNs fire-and-forget
- Google Wallet ECv2SigningOnly callback endpoint for lifecycle events

### What Worked

- **TDD wave structure**: Wave 0 test scaffolds before implementation caught interface mismatches early (Phase 5)
- **Drizzle ORM + Fastify**: Type-safe schema-to-routes flow; validation via built-in Ajv kept code clean
- **Direct fetch() for Google Wallet**: After discovering googleapis client doesn't attach Authorization headers in ESM context, switching to direct fetch() simplified the code and eliminated the mystery
- **PKPass constructor pattern**: All props in constructor third arg — avoiding the `pass.props` clone trap up front
- **Promise.allSettled for dual-platform**: Clean partial-failure pattern; one platform failing doesn't block the other

### What Was Inefficient

- **googleapis client investigation**: Spent time diagnosing why `google.walletobjects({ auth: jwtClient })` didn't attach headers in ESM — worked in standalone Node.js but not in tsx. Root cause still unclear (likely googleapis-common's `createAPIRequest` ESM interop). Should have moved to direct fetch sooner.
- **REQUIREMENTS.md checkbox sync**: Phase 4's ACALL requirements weren't checked off after completion — a state tracking gap. The verification report confirmed 17/17 passing but the requirements file wasn't updated.
- **passkit-generator props trap**: The `pass.props` getter returning a clone was a non-obvious bug. Documented now in MEMORY.md.

### Patterns Established

- All wallet credentials encrypted at rest with AES-256-GCM; decrypted only in-process at signing time
- APNs Provider instances are per-tenant, lazy-initialized, cached for reuse
- Google Class IDs: `{issuer_id}.{tenant_id}.{theme_id}` — permanent, never deleted
- Google Object IDs: `{issuer_id}.{tenant_id}_{pass_uuid}` — never derived from student data
- Apple callback URL at `/apple-wallet/v1/` (no API version prefix) — stable, baked into every .pkpass
- icon.png is mandatory for Apple Wallet — always fall back to logo_url if icon_url absent

### Key Lessons

- Check googleapis client behavior early in ESM projects — if auth isn't attaching, go direct fetch immediately
- `pass.props` in passkit-generator is a getter returning a clone — pass ALL props in the PKPass constructor
- Apple Wallet silently rejects passes without icon.png — always verify with `unzip -l` before testing on device
- ECv2SigningOnly JWT verification for Google callbacks requires fetching Google's public key bundle — cache it
- State tracking (requirement checkboxes) needs to happen at plan completion time, not deferred

### Cost Observations

- Model mix: sonnet throughout (no opus/haiku switching)
- Sessions: 3 active coding days
- Notable: 105 total commits across 4 days; 258/258 tests green at ship

---

## Milestone: v1.1 Bulk Operations + Cert Alerting

**Shipped:** 2026-03-11
**Phases:** 2 (6-7) | **Plans:** 11
**Timeline:** 2026-03-03 → 2026-03-10 (7 days, ~43 commits)

### What Was Built

- Async bulk pass operations: POST/PATCH/DELETE /v1/passes/bulk — 202 Accepted + jobId; pg-boss@12 queue fans out to createPass/updatePass/voidPass with p-limit(5) concurrency
- Per-item partial failure isolation: typed { code, message, retryable } error shape; one failure doesn't abort others
- Tenant-isolated job status: GET /v1/jobs/:jobId with PostgreSQL RLS on bulk_jobs table; 24h cleanup cron
- Apple p12 expiry alerting: checkCertificates() cross-tenant admin scan, THRESHOLDS [60,30,7], dedup via tenant credential metadata, SMTP with log.warn fallback
- GET /v1/credentials/status: authenticated single-call expiry visibility for all tenant Apple credentials

### What Worked

- **Gap-closure plan pattern**: Two gap plans (06-05, 06-06, 07-05) cleanly isolated late-stage rework without touching original plans. Final verification scores went from 11/12 → 12/12 and 6/8 → 8/8.
- **SMTP-optional design from the start**: Making createTransporter return null rather than throwing when SMTP fields are absent avoided a whole class of startup-crash bugs.
- **p-limit(5) + per-item try/catch**: Clean fan-out pattern — no inter-item coupling, typed partial failure result, composable with pg-boss.
- **jsonb_set for atomic item updates**: `UPDATE bulk_jobs SET items = jsonb_set(items, '{N}', $value)` avoids read-modify-write races during concurrent fan-out.

### What Was Inefficient

- **pg-boss named import bug (PgBoss vs { PgBoss })**: The default import vs named import issue caused TypeScript strict mode failures late in phase 6. Should have verified pg-boss import style against TypeScript declarations in plan 01.
- **job[0].data destructuring (06-06)**: pg-boss v12 queues jobs as an array; accessing `job.data` instead of `job[0].data` silently passed TypeScript but would fail at runtime. This pattern wasn't caught until the TypeScript fix pass in 06-06.
- **makeFastify test helper destructuring**: The default value pattern `{ smtpHost = 'smtp.example.com' }` swallowed an explicitly-passed `undefined`, breaking test 4 (SMTP fallback). A subtle JS footgun that required its own gap-closure plan step.
- **Double-prefix registration bug**: `credentialStatusPlugin` registered with `{ prefix: '/v1' }` despite the route already declaring the full internal path — caught only in 07-05. A pattern check against existing plugins (bulkRoutesPlugin) would have prevented this.
- **UAT caught two bugs missed by automated tests (2026-03-13):**
  - *Partial PATCH validation*: `bulkUpdateSchema` reused `studentSchema` (all fields required), so `PATCH /v1/passes/bulk` with a partial student payload failed with `VALIDATION_ERROR`. Fixed by introducing `partialStudentSchema` (no `required`, `minProperties: 1`). The service layer already handled partial merges correctly — only the schema was wrong.
  - *Tenant isolation gap in GET /v1/jobs/:jobId*: WHERE clause only filtered by `jobId`, not `tenantId`. RLS was bypassed because the DB user has `BYPASSRLS`. Tenant B could read tenant A's job. Fixed by adding explicit `eq(bulkJobs.tenantId, tenantId)` to the WHERE clause. The unit tests mocked `withTenant` and never exercised cross-tenant isolation in practice.

### Patterns Established

- pg-boss workers: always use `(job[0] as { data: T }).data` — not `job.data`; pg-boss v12 queues as array
- SMTP transporter: return `null` (not throw) when config absent; callers null-check before sending
- Bulk routes: bulk.service.ts helpers (createBulkJob, updateJobItem, finalizeJob) + separate worker fan-out in bulk.worker.ts
- App.ts plugin registration: plugins with internal full paths (e.g. `/v1/credentials/status`) must NOT receive `{ prefix: '/v1' }` option — check against bulkRoutesPlugin/passRoutesPlugin for consistency

### Key Lessons

- pg-boss v12 workers receive `job[]` (array), not `job` — always destructure `job[0].data` explicitly
- Default parameters in test helpers swallow `undefined` — use `'key' in overrides ? overrides.key : default` for explicit override-with-undefined patterns
- Verify route plugin registration style against existing plugins before writing; double-prefix is invisible until a live curl
- Gap-closure plans are effective when scoped to one problem each; 06-05 (field name), 06-06 (TS errors), 07-05 (double-prefix + test helper) each took one session

### Cost Observations

- Model mix: sonnet throughout
- Sessions: ~7 active days
- Notable: 266/266 tests green at ship; two phases each required 2 verification re-runs before passing; audit found tech_debt status (no blockers)

---

## Milestone: v1.5 Admin Web UI

**Shipped:** 2026-03-16
**Phases:** 4 (8-11) | **Plans:** 17
**Timeline:** 2026-03-13 → 2026-03-16 (3 days, 76 commits)

### What Was Built

- React 19 + Vite 6 SPA embedded in Fastify at `/admin` — CSP-safe, Docker multi-stage build, namespace-isolated from API routes via `adminSpaPlugin` registered last
- JWT session auth with two roles: platform admin (PLATFORM_ADMIN_KEY) and tenant admin (tenant API key); raw key exchanged for 8h JWT; sessionStorage only
- Platform admin frontend: tenant CRUD, credential management (Apple p12 + Google SA multipart upload), API key lifecycle with one-time reveal modal
- Cross-tenant bulk job monitoring page with 5-second TanStack Query polling (`refetchInterval: 5000`)
- Tenant admin pass list: searchable/sortable/paginated with full URL state sync via TanStack Router `validateSearch` (page, sort, dir, status, q)
- Tenant admin pass detail: dynamic studentData rendering, platform status badges, delete + reissue-links actions with clipboard modal

### What Worked

- **TanStack Router validateSearch pattern**: All 5 URL params cleanly synced with type safety; `navigate({ search: (prev) => ({ ...prev, ... }) })` pattern is clean and composable for list pages
- **Gap-closure plan 10-08**: Isolating the two Phase 10 gaps (missing GET credentials endpoint, POST api-keys rejecting empty body) into a single gap plan was effective — both fixes were small and clean
- **shadcn/ui hand-installation**: Avoiding the interactive CLI and hand-crafting component files prevented CI/CD issues and kept components editable
- **Audit-driven quality**: The `/gsd:audit-milestone` workflow caught the `{ pass }` envelope unwrap bug, Google reissue-links JWT issue, and passes.tsx Outlet routing break before milestone completion — all fixed cleanly

### What Was Inefficient

- **Three post-phase fixes on Phase 11**: Commits `67d0273` (envelope unwrap), `2011b03` (Google JWT signing), and `c822e25` (Outlet routing) were all caught after phase execution. The UAT step in 11-04 caught the visual issues, but the API contract mismatches (`{ pass }` envelope, direct googleObjectId vs JWT) should have been caught during planning by cross-checking the existing backend response format against what the frontend assumed.
- **Phase 10 SUMMARY frontmatter gaps**: Plans 10-01 through 10-06 don't include `requirements-completed` fields. This made the milestone audit's 3-source cross-reference rely entirely on VERIFICATION.md and REQUIREMENTS.md for 11 of 13 Phase 10 requirements. Not a blocker, but a consistency gap.
- **vite build before tsc -b chicken-and-egg**: This was re-discovered on every frontend plan (10-05, 10-06, 10-07, 11-03, 11-04). The pattern is now documented in key decisions but wasn't obvious enough to be pre-stated in phase plans.

### Patterns Established

- `adminSpaPlugin` always registered last in `app.ts` after all `/admin/api/*` route plugins — prevents SPA wildcard from capturing unregistered API routes
- TanStack Router `validateSearch` + `useSearch` + `navigate({ search: prev => ... })` for URL-synced list state (page/sort/dir/status/q)
- Admin API auth: `fp()` plugin with `request.url.startsWith('/admin/api/')` URL guard achieves hook scoping across Fastify encapsulation boundaries
- Run `npx vite build` before `tsc -b` when adding new file-based routes — TanStack Router Vite plugin generates `routeTree.gen.ts` during vite build; tsc needs it to compile
- Commit `routeTree.gen.ts` to git — required for `tsc -b` to succeed in CI/CD builds without a running dev server
- shadcn/ui: install manually (hand-craft component files from shadcn docs) rather than via interactive CLI to avoid CI/CD prompt issues

### Key Lessons

- Cross-check API response envelope format (e.g. `{ pass: PassDetail }` vs `PassDetail`) between backend route and frontend query during planning — not after execution
- Google Wallet save URLs require RS256 JWT signing via `buildGoogleSaveUrl`, not direct `googleObjectId` URL construction — always use the service function
- TanStack Router file-based routes need an `index.tsx` sibling when a `$param.tsx` detail route exists at the same level — otherwise the list page doesn't render on the parent route
- `fp()` + URL-prefix filter is a valid substitute for Fastify-encapsulated hook scoping when the prefix-register pattern doesn't work for sibling hooks

### Cost Observations

- Model mix: sonnet throughout
- Sessions: 3 active days
- Notable: 76 commits in 3 days; 320+ tests green at ship; audit status `tech_debt` (no blockers); 3 post-phase fixes applied before milestone close

---

## Cross-Milestone Trends

| Metric | v1.0 | v1.1 | v1.5 |
|--------|------|------|------|
| Timeline | 4 days | 7 days | 3 days |
| Phases | 5 | 2 | 4 |
| Plans | 19 | 11 | 17 |
| Tests at ship | 258/258 | 266/266 | 320+/320+ |
| Gap closure plans | 0 | 3 (06-05, 06-06, 07-05) | 1 (10-08) |
| Post-phase fixes | 0 | 0 | 3 (envelope unwrap, Google JWT, Outlet routing) |
| UAT bugs found | 0 | 2 (partial PATCH schema, tenantId WHERE clause) | 0 (all caught by audit) |
| Notable bugs | googleapis ESM auth, passkit-generator props clone, icon.png required | pg-boss array job[0].data, test helper undefined swallow, double-prefix plugin | { pass } envelope mismatch, direct googleObjectId vs JWT, passes.tsx missing Outlet |
