# Phase 10: Platform Admin Features - Context

**Gathered:** 2026-03-14
**Status:** Ready for planning

<domain>
## Phase Boundary

A platform admin can manage every operational concern across all tenants from the UI — tenant lifecycle (CRUD), credential management (Apple p12 + Google SA JSON), API key management (create/revoke), and bulk job monitoring. This includes both backend admin API routes and the frontend screens. Tenant admin pass management is Phase 11.

</domain>

<decisions>
## Implementation Decisions

### Page structure & navigation

- Sidebar nav for the platform admin shell has **two items**: Tenants and Bulk Jobs
- Credentials and API Keys are **not** top-level nav items — they are tabs inside the tenant detail page
- Clicking a tenant from the list navigates to `/tenants/:tenantId` with three tabs: **Overview**, **Credentials**, **API Keys**
  - Overview: pass count, cert health summary for the tenant
  - Credentials: Apple + Google credential management
  - API Keys: list, create, revoke
- Bulk Jobs is a **separate top-level page** at `/jobs` — cross-tenant, not scoped to a single tenant

### Tenant list display

- Each tenant row shows: tenant name, active pass count, cert health badges
- Cert health: **colored badge + days remaining** per platform (e.g. "Apple • 42d" in yellow)
- Badge colors map to Phase 7 alert thresholds: green (>60d), yellow (30–60d), red (<30d)
- No cert uploaded → "No cert" in a neutral badge

### Credential upload UX

- Apple p12: "Upload Apple Certificate" button opens a **modal** with a file picker input + passphrase text field; submits as `multipart/form-data`
- Google SA JSON: same modal pattern with a file picker only (no passphrase); consistent with p12 UX
- Credentials tab shows per credential: platform name, status badge (Active/Inactive), days remaining until expiry (Apple only), **activate/deactivate toggle**, and an "Upload new" button to replace

### API key reveal & masking

- New key creation: a **modal** appears after creation with the message "Copy your key now — it won't be shown again", the full key in a read-only monospace input, and a Copy button
- Existing keys in the list: displayed as **prefix + masked suffix**, e.g. `sk_a1b2c3***ef12` (first 6 chars + `***` + last 4 chars)
- No label required at creation — key only; masked prefix is sufficient to distinguish keys
- Revoke button per key row (with confirmation)

### Bulk job monitoring

- `/jobs` page shows the last 50 jobs across all tenants, **newest first**
- Each row: tenant name, job ID (truncated), status badge (pending/running/completed/failed), total/processed/failed item counts, created_at timestamp
- Active jobs **auto-refresh** via TanStack Query `refetchInterval: 5000` — no manual reload needed
- Completed/failed jobs are shown in history (not filtered out)

### Backend endpoint strategy

- `GET /admin/api/tenants` — returns all tenants with pass count and cert health pre-computed in a **single summary endpoint** (new backend work)
- `POST /admin/api/tenants` — create tenant (name, slug)
- `PATCH /admin/api/tenants/:tenantId` — rename tenant
- `DELETE /admin/api/tenants/:tenantId` — delete tenant
- `GET /admin/api/tenants/:tenantId/credentials` — list credentials for tenant
- `POST /admin/api/tenants/:tenantId/credentials` — upload credential (`multipart/form-data` via @fastify/multipart)
- `PATCH /admin/api/tenants/:tenantId/credentials/:credentialId` — activate/deactivate
- `GET /admin/api/tenants/:tenantId/api-keys` — list API keys (masked values)
- `POST /admin/api/tenants/:tenantId/api-keys` — create new key (full value in response, once only)
- `DELETE /admin/api/tenants/:tenantId/api-keys/:keyId` — revoke key
- `GET /admin/api/jobs` — recent bulk jobs across all tenants (last 50, newest first)

### Claude's Discretion

- Exact shadcn/ui component composition for each page (tables, cards, modals)
- Tab implementation inside tenant detail (shadcn Tabs component or TanStack Router nested routes)
- Exact polling interval for jobs page (5s suggested but Claude can tune)
- Confirmation dialog pattern for destructive actions (delete tenant, revoke key)
- Empty state designs for each section (no tenants, no credentials, no keys, no jobs)

</decisions>

<specifics>
## Specific Ideas

- No specific product references
- Modal pattern for uploads/reveals is preferred for infrequent admin operations — consistent with GitHub/Stripe key management patterns
- Cert health badge color thresholds intentionally match Phase 7 cert-alert thresholds (60/30/7 days) for conceptual consistency

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets

- `admin/src/lib/api-client.ts` — `apiFetch<T>()` handles auth header + 401 redirect; use for all admin API calls
- `admin/src/components/ui/` — button, card, input, label already exist; compose from these
- `admin/src/routes/_platform.tsx` — platform shell layout with logout; already wired; add sidebar nav here
- `admin/src/routes/_platform/tenants.tsx` — placeholder `<div>Tenants (Phase 10)</div>`; replace with full page
- `src/services/tenant.service.ts` — tenant CRUD; extend or query directly for admin endpoints
- `src/services/credential.service.ts` — credential operations; use for upload/activate/deactivate
- `src/services/api-key.service.ts` — `verifyApiKey()`, key creation/revocation already implemented
- `src/services/bulk.service.ts` — bulk job queries; use for `/admin/api/jobs`
- `jsonwebtoken` — already in project for signing; admin JWT verification in `src/routes/admin-api/auth.ts`

### Established Patterns

- Admin API plugin registered at `/admin/api` prefix in `app.ts` before adminSpaPlugin
- Admin JWT auth: global `onRequest` hook in the `/admin/api/` prefix plugin — all routes except `/auth/login` are protected; new routes inherit this automatically
- Error response shape: `{ error: { code, message } }` — use for all `/admin/api/` error responses
- `src/routes/admin-api/auth.ts` — the only existing admin API route; new files go in the same directory
- TanStack Query `useQuery` + `apiFetch` pattern established in Phase 9 frontend

### Integration Points

- `src/routes/admin/` or `src/routes/admin-api/` — add new route files: `tenants.ts`, `credentials.ts`, `api-keys.ts`, `jobs.ts`
- `admin/src/routes/_platform/` — add `tenants.$tenantId.tsx` (or nested route dir), `jobs.tsx`
- `_platform.tsx` shell — add sidebar with "Tenants" and "Jobs" links
- `@fastify/multipart` — needs to be added as a dependency for file upload handling

</code_context>

<deferred>
## Deferred Ideas

- None — discussion stayed within phase scope

</deferred>

---

*Phase: 10-platform-admin-features*
*Context gathered: 2026-03-14*
