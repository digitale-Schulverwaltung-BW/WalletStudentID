# Phase 9: Admin Authentication - Context

**Gathered:** 2026-03-13
**Status:** Ready for planning

<domain>
## Phase Boundary

Implement admin login: a backend `POST /admin/api/auth/login` endpoint that accepts a raw key (PLATFORM_ADMIN_KEY or tenant API key), validates it, and returns a role-scoped session JWT. Frontend: a login form in the React SPA that stores the JWT in sessionStorage, gates routes by role, and redirects unauthenticated requests to /admin/login. Pass creation, tenant management, and all other admin screens are separate phases.

</domain>

<decisions>
## Implementation Decisions

### Session persistence
- JWT stored in **sessionStorage** — survives page refresh, cleared when the tab closes
- localStorage is explicitly banned (AUTH-03); sessionStorage is allowed
- On JWT expiry: any 401 from `/admin/api/` triggers a silent redirect to `/admin/login` (no toast — just redirect)
- Explicit **logout button** clears sessionStorage and redirects to `/admin/login`

### Login UX
- **Single login form** — one key field, no role selector; backend auto-detects role from the key
- Invalid key → **inline form error** below the input field (e.g., "Invalid key" with field highlight); no toast
- Post-login landing is **role-based**:
  - Platform admin → `/admin/tenants`
  - Tenant admin → `/admin/passes`

### JWT lifetime
- **8 hours**, fixed expiry — no sliding window / token refresh
- JWT payload: `{ role, tenant_id, tenant_slug, exp }`
  - `role`: `"platform_admin"` | `"tenant_admin"`
  - `tenant_id`: null for platform admin, UUID for tenant admin
  - `tenant_slug`: null for platform admin, slug string for tenant admin (avoids extra API call on load)
  - `exp`: issued_at + 8h

### Backend endpoint shape
- Login endpoint: **`POST /admin/api/auth/login`**
  - Request body: `{ key: string }`
  - Response: `{ token: string, role: string, tenant_id: string | null, tenant_slug: string | null }`
  - Returns 401 for any invalid/unrecognized key (no role disclosure)
- JWT validation: **global `onRequest` hook scoped to the `/admin/api/` prefix plugin** — mirrors the tenantAuth pattern used on `/v1/`. All routes under `/admin/api/` except `/admin/api/auth/login` require a valid JWT.
- JWT signing secret: **`JWT_ADMIN_SECRET`** — a dedicated env var, required at startup. Independent from `PLATFORM_ADMIN_KEY` so either can be rotated without invalidating the other.

### Claude's Discretion
- Exact login form visual design (shadcn/ui components, layout, label text)
- TanStack Router configuration for role-gated routes (guards, redirect logic)
- Whether to show a loading spinner on the login button during the API call
- JWT library choice for signing/verifying (jsonwebtoken is already in the project)

</decisions>

<specifics>
## Specific Ideas

- No specific product references
- The `/admin/api/` hook-scoped pattern is intentionally consistent with how `tenantAuth` works for `/v1/` — same mental model, easier to audit

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets
- `src/plugins/tenant-auth.ts` — existing onRequest hook pattern; adminAuth plugin should follow the same structure (scoped plugin + addHook)
- `src/services/api-key.service.ts` — `verifyApiKey()` already handles tenant API key validation (LRU cache + Argon2). The login endpoint calls this for tenant admin keys; platform admin key is a direct PLATFORM_ADMIN_KEY env compare.
- `jsonwebtoken` — already in the project (used in Google Wallet JWT signing). Reuse for admin session JWT signing.
- `admin/src/App.tsx` — currently a placeholder `<div>WalletStudentID Admin</div>`. This is where TanStack Router and the login/protected route structure will be wired.

### Established Patterns
- Plugin registration order in `app.ts`: all v1 routes → admin SPA plugin. Admin API plugin (`/admin/api/`) should register before the admin SPA static plugin.
- Error response shape: `{ error: { code, message } }` — use the same shape for `/admin/api/` 401/403 responses.
- Environment variables validated at startup in `src/config.ts` — add `JWT_ADMIN_SECRET` there.

### Integration Points
- `app.ts` — register a new `adminApiPlugin` at the `/admin/api` prefix (before adminSpaPlugin)
- `src/config.ts` — add `JWT_ADMIN_SECRET` and confirm `PLATFORM_ADMIN_KEY` is exposed
- `admin/src/App.tsx` — replace placeholder with TanStack Router + route tree (login route, platform admin routes, tenant admin routes)
- `admin/` workspace — add TanStack Router, shadcn/ui, and an HTTP client (likely TanStack Query + fetch)

</code_context>

<deferred>
## Deferred Ideas

- None — discussion stayed within phase scope

</deferred>

---

*Phase: 09-admin-authentication*
*Context gathered: 2026-03-13*
