# Phase 11: Tenant Admin Features - Context

**Gathered:** 2026-03-15
**Status:** Ready for planning

<domain>
## Phase Boundary

A tenant admin can find any pass, inspect its details, and take corrective action — delete a voided pass or reissue download links — entirely from the UI. This covers the backend admin API routes for pass listing/detail/delete/reissue and the frontend screens under the `_tenant` shell. Platform admin features and auth are in prior phases.

</domain>

<decisions>
## Implementation Decisions

### Pass list columns

- Each row shows: **first_name + last_name**, **student_shortcode**, **status badge**, **created_at**, **valid_until**
- Status badge reuses the existing `badge.tsx` component
- Clicking a row navigates to `/passes/:passId` (full-page detail, URL shareable)

### Search

- Search box searches **first_name, last_name, student_shortcode** from the `studentData` JSONB
- Implementation: `ILIKE '%term%'` on `studentData->>'first_name'`, `studentData->>'last_name'`, `studentData->>'student_shortcode'` with OR
- No external_id search (admins think in student names, not SIS IDs)

### Status filter

- **Tabs above the table**: "All | Active | Voided | Expired"
- Tab selection maps to `?status=active|voided|expired|` in the URL
- "All" tab omits the status filter entirely

### Pagination

- **Offset pagination**: `?page=1&limit=25` in the URL (default 25 per page)
- Full URL sync for all list state: `?page=2&sort=created_at&dir=desc&status=active&q=smith`
- TanStack Router search params handle URL ↔ state sync (PASS-04)
- Sortable columns: **name** (last_name), **status**, **created_at**, **valid_until** (PASS-03)

### Pass detail page

- **Single scrollable page** at `/passes/:passId` — no tabs
- Page sections (in order):
  1. Student fields — all fields from `studentData` JSONB (first_name, last_name, shortcode, birthdate, school_name, etc.)
  2. Platform status — `appleStatus` + `googleStatus` with success/failed/pending badges
  3. Timestamps — created_at, voided_at, apple_downloaded_at, google_installed_at
  4. Action buttons — **Reissue Links** and **Delete** buttons visible inline on the detail page

### Reissue download links

- "Reissue Links" button opens a **modal** (reuses `dialog.tsx`)
- Backend regenerates HMAC/JWT URLs fresh and returns both Apple + Google URLs in a single response
- Modal shows: Apple link (Copy button) + Google link (Copy button)
- New links **replace old ones** — regeneration uses a new timestamp, making old links expired
- Dedicated admin endpoint: `POST /admin/api/passes/:id/reissue-links` (admin JWT auth, not tenant API key)

### Delete

- Confirmation dialog before delete (reuses `dialog.tsx` — same pattern as delete tenant in Phase 10)
- On confirm: calls `DELETE /admin/api/passes/:id`, redirects back to list on success

### Backend endpoints needed

- `GET /admin/api/passes` — tenant-scoped pass list (search, filter by status, sort, paginate); tenant_id from JWT
- `GET /admin/api/passes/:id` — pass detail; student fields + platform statuses + timestamps
- `DELETE /admin/api/passes/:id` — void/delete pass; tenant_id from JWT
- `POST /admin/api/passes/:id/reissue-links` — regenerate and return fresh Apple + Google download URLs

### Claude's Discretion

- Exact table component composition (shadcn/ui table or a div-based approach)
- Sort indicator arrows in table headers
- Empty state design for no passes / no results
- Exact JSONB query implementation for multi-field search
- Loading skeleton or spinner during data fetch
- Error handling for failed link regeneration

</decisions>

<specifics>
## Specific Ideas

- No specific product references
- The tab pattern (All | Active | Voided | Expired) above the table is intentional — mirrors common admin list patterns (GitHub Issues, Linear)
- Reissue links modal is consistent with the API key reveal modal pattern from Phase 10 ("copy now" single-use modal feel)

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets

- `admin/src/lib/api-client.ts` — `apiFetch<T>()` with auth header + 401 redirect; use for all admin API calls
- `admin/src/components/ui/badge.tsx` — status badges (reuse for pass status, appleStatus, googleStatus)
- `admin/src/components/ui/button.tsx`, `dialog.tsx`, `input.tsx` — all built; compose for search, modals, confirmations
- `admin/src/routes/_tenant.tsx` — tenant shell layout (nav + logout); `_tenant/passes.tsx` is the placeholder to replace
- `src/routes/admin-api/tenants.ts` — pattern to follow for new admin route files (admin JWT auth, error shape)
- `src/services/pass.service.ts` — existing pass operations (createPass, updatePass, voidPass); extend or query directly for admin list/detail

### Established Patterns

- Admin API routes in `src/routes/admin-api/` — new files: `passes.ts`
- Admin JWT auth: global `onRequest` hook already in place; new routes under `/admin/api/` inherit it automatically
- Error response shape: `{ error: { code, message } }` — use for all `/admin/api/` errors
- TanStack Query `useQuery` + `apiFetch` for data fetching (established in Phase 9/10)
- TanStack Router search params for URL state sync (established pattern in Phase 10 for jobs route)
- `dialog.tsx` for modal actions — same pattern as delete tenant (Phase 10) and key reveal modal (Phase 10)
- `passes` table: `status` column (`active|voided|expired`), `studentData` JSONB, `createdAt`, `voidedAt`, `appleStatus`, `googleStatus`

### Integration Points

- `src/routes/admin-api/passes.ts` — new file; register in the admin API plugin
- `admin/src/routes/_tenant/passes.tsx` — replace placeholder with full list page
- `admin/src/routes/_tenant/passes.$passId.tsx` — new file for detail page
- `src/lib/link-tokens.ts` — `buildAppleDownloadUrl()` for Apple HMAC link regeneration; Google JWT already in google.signer.ts

</code_context>

<deferred>
## Deferred Ideas

- None — discussion stayed within phase scope

</deferred>

---

*Phase: 11-tenant-admin-features*
*Context gathered: 2026-03-15*
