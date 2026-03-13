# Feature Landscape

**Domain:** Admin Web UI — multi-tenant wallet pass management system (v1.5 milestone)
**Project:** WalletStudentID — React + Vite SPA served at /admin
**Researched:** 2026-03-13
**Overall confidence:** HIGH (admin UI patterns are well-established; this is not novel territory)

---

## Scope

This file covers **v1.5 admin UI features only**. The backend API (v1.0 + v1.1) is complete and
provides the data layer. The UI is a consumer of existing REST endpoints — no new backend features
are required to ship v1.5 unless explicitly noted.

Two distinct user roles exist:
- **Platform admin** — authenticated via `PLATFORM_ADMIN_KEY`; full cross-tenant access
- **Tenant admin** — authenticated via tenant API key; scoped to one tenant's passes only

---

## Feature Area 1: Authentication (Session via Bearer Token)

### Table Stakes

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Login form (key input + submit) | Entry point to the entire app | Low | No username field; just an API key value |
| Token stored in React context (in-memory) | Security standard for SPA auth tokens | Low | Token disappears on page refresh — this is acceptable for an internal admin tool |
| Role detection on login response | UI must branch on platform admin vs tenant admin | Low | Backend returns role info; store alongside token in context |
| Redirect to login on 401 response | Session expiry / invalid key must not leave users on broken screens | Low | Axios/fetch interceptor clears context and redirects |
| Logout action | Clears in-memory token; returns to login screen | Low | No server-side call needed (stateless API key auth) |
| Loading/error feedback on login | User must know if the key was rejected | Low | Show inline error message on 401; spinner during request |

### Anti-Features

| Anti-Feature | Why Avoid | What to Do Instead |
|--------------|-----------|-------------------|
| localStorage / sessionStorage for the bearer token | XSS vulnerability; token readable by any injected script | Store token in React context (in-memory only); accept that refresh requires re-login |
| Remember me / persistent session | Adds complexity (HttpOnly cookie, refresh token flow); not needed for an internal admin tool used deliberately | Require re-entry of API key after page refresh |
| OAuth/SSO integration | Out of scope per PROJECT.md; API keys are the auth mechanism | Use API key login form only |
| JWT decode to show user info | The token IS the API key — a high-entropy opaque string, not a JWT | Show the tenant name returned by the backend on login, not parsed token claims |

**Note on security trade-off:** In-memory storage means page refresh logs the user out. For an
internal operational tool used deliberately (not a consumer app), this is the correct trade-off.
The alternative (localStorage) introduces XSS risk that is not acceptable for a page that can
delete passes and upload certificates.

---

## Feature Area 2: Platform Admin — Tenant Management

### Table Stakes

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Tenant list view — name, status, pass count, cert health | Platform admin's primary overview screen | Medium | Server-side paginated; shows cert health indicator (red/yellow/green) inline |
| Create tenant form | Onboard a new school | Low | Fields: name, slug/identifier; backend assigns ID |
| Edit tenant form | Update tenant name or status | Low | Inline edit or modal; PUT /v1/tenants/:id |
| Deactivate / reactivate tenant | Disable a school without deleting data | Low | Toggle status field; reflected immediately in list |
| Tenant detail page | Drill-down: see credentials, API keys, pass count, cert health | Medium | Aggregates data from multiple endpoints |
| Delete tenant (with confirmation modal) | Hard delete for off-boarded schools | Medium | Destructive; require explicit confirmation text input ("type name to confirm") |

### Differentiators

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Cert health badge in tenant list | Instantly see which schools have expiring certs without drilling down | Low | Color-coded badge: green (>30 days), yellow (7-30 days), red (<7 days or expired) |
| Active pass count in tenant list | Quick operational sense of each school's scale | Low | Read from backend summary endpoint or aggregate query |
| Bulk job count in tenant list | See if a school has pending/running jobs | Low | Shows count of non-completed jobs per tenant |

### Anti-Features

| Anti-Feature | Why Avoid | What to Do Instead |
|--------------|-----------|-------------------|
| Tenant usage analytics / charts | Scope creep for v1; data visualization adds significant build time | Show scalar counts (pass count, job count) as plain numbers |
| Per-tenant billing management | Out of scope for this product | Omit entirely |
| Tenant impersonation (log in as tenant) | Complex to implement securely; not needed if platform admin can view tenant data directly | Platform admin sees all tenant data with a tenant filter in the URL |

---

## Feature Area 3: Platform Admin — Credential Management

### Table Stakes

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| View Apple p12 status per tenant | Know if credential is uploaded and when it expires | Low | Show expiry date + days-remaining badge; never expose private key |
| Upload Apple p12 (file + passphrase input) | Onboard or rotate a school's signing cert | Medium | File input (accept .p12) + password field; POST multipart or base64 body |
| Upload Google service account JSON | Onboard or rotate a school's Google credential | Medium | File input (accept .json); POST body; validate format client-side before submit |
| Delete credential with confirmation | Remove stale or compromised credentials | Low | Confirmation modal; explain consequences (all pass generation for this platform breaks) |
| Days-remaining indicator for Apple cert | Cert expiry is the most operationally critical status | Low | Visual badge matching the cert alerting thresholds: green/yellow/red |

### Differentiators

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Cert expiry timeline across all tenants | "Which schools need attention this month?" in one view | Medium | Sorted list of all Apple certs by days-remaining; links to tenant detail |
| Google service account age indicator | Rotational hygiene without cryptographic expiry | Low | Show upload date + elapsed days; flag if over policy threshold |
| Validate p12 before upload | Catch wrong file / wrong passphrase before it reaches the server | Medium | Not feasible in pure browser (no node-forge in browser context); defer to server validation with clear error messages |

### Anti-Features

| Anti-Feature | Why Avoid | What to Do Instead |
|--------------|-----------|-------------------|
| Display private key material or passphrase | Security disaster | Never show; server must redact; client must never request |
| In-browser p12 parsing / validation | node-forge is a Node.js library; browser port exists but is large and complex | Let the server validate; return actionable errors (wrong password, invalid format) |
| Automated cert renewal | Requires Apple Developer access outside system scope | Show expiry prominently; require human to upload replacement |

---

## Feature Area 4: Platform Admin — API Key Management

### Table Stakes

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| List API keys per tenant (masked) | See how many keys a school has and which are active | Low | Show last 4 chars only; creation date; active/revoked status |
| Generate new API key | Issue a key for a new school integration | Low | POST /v1/tenants/:id/keys; show full value ONCE in a modal (then mask forever) |
| Revoke API key with confirmation | Disable a compromised or decommissioned key | Low | Confirmation modal; sets key status to revoked |

### Differentiators

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Key label / description field | Multiple active keys need human-readable names | Low | "SIS integration", "bulk job runner", etc. |
| Last used timestamp | Detect keys that haven't been used and can be safely revoked | Low | Backend provides this if tracked; show in list |

### Anti-Features

| Anti-Feature | Why Avoid | What to Do Instead |
|--------------|-----------|-------------------|
| Show full API key after creation | Key material should only be visible once, immediately after generation | Show once in a modal with copy-to-clipboard; mask on all subsequent views |
| Edit API key value | Keys are high-entropy random strings; editing implies re-hashing complexity | Generate new key; revoke old key |

---

## Feature Area 5: Tenant Admin — Pass List View

This is the primary screen for tenant admin users (school IT staff managing their own passes).

### Table Stakes

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Paginated table of passes | Required for any collection with >20 records | Medium | Server-side pagination; default 25 rows per page |
| Columns: student name/ID, status, created date, updated date | Minimum information to identify a pass | Low | Status should be a readable badge (created, installed, expired, voided) |
| Sort by any column | Expected UX in any admin data table | Low | Click column header; toggle asc/desc; URL-synced |
| Text search (external_id or student name) | Find a specific student's pass quickly | Medium | Debounced input; server-side search; URL-synced |
| Filter by status | See only voided passes, only installed passes, etc. | Low | Dropdown or button group; URL-synced |
| Pass count display | "Showing 1-25 of 483 passes" | Low | Required for pagination to be meaningful |
| URL-synced state (sort/filter/page) | Bookmarkable; survives page refresh without re-entry | Medium | Query params: ?page=2&sort=created_at&order=desc&status=installed |

### Differentiators

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Date range filter (created between) | Find passes created during a semester | Medium | Two date inputs; server-side filter |
| Bulk select + bulk delete | Remove a graduated cohort without individual deletes | Medium | Checkbox per row + header checkbox; confirm modal showing count |
| Export filtered list to CSV | School IT may need to report on pass counts | Medium | Defer to v2; add only if explicitly requested |

### Anti-Features

| Anti-Feature | Why Avoid | What to Do Instead |
|--------------|-----------|-------------------|
| Client-side pagination/sort/filter | Breaks on large datasets; loads all passes into browser memory | Always server-side; API already supports pagination params |
| Infinite scroll | Loss of position on navigation away; harder to reason about "where am I" | Standard paginated table with page controls |
| Real-time auto-refresh | Adds polling complexity; passes don't change frequently enough to justify | Manual refresh button or re-query on action completion |
| Advanced query builder (multi-field AND/OR) | Significant complexity; not needed for operational pass lookup | Simple search + status filter covers 95% of use cases |

---

## Feature Area 6: Tenant Admin — Pass Detail View

### Table Stakes

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| All student fields (name, ID, expiry, etc.) | Full record inspection | Low | Read-only display; field names from theme config |
| Pass status + status history timeline | Know what happened to a pass | Low | "Created 2025-09-01 → Downloaded 2025-09-03 → Installed 2025-09-03" |
| Platform links (Apple, Google) | Quick confirmation both platforms have the pass | Low | Show Apple passTypeIdentifier, Google objectId |
| Reissue download links button | Regenerate time-limited links without changing the pass | Low | POST /v1/passes/:id/links; show new links in modal with copy buttons |
| Delete pass button with confirmation | Void and remove a pass | Low | Confirmation modal; redirect to list after delete |

### Differentiators

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Copy download links to clipboard | Paste into email to resend to a student | Low | One-click copy for Apple link and Google link separately |
| View raw pass.json (collapsible) | Debugging aid for pass generation issues | Low | JSON formatted; collapsible section at bottom of detail view |

### Anti-Features

| Anti-Feature | Why Avoid | What to Do Instead |
|--------------|-----------|-------------------|
| Edit pass fields in the UI | SIS owns student data; the admin UI is for operations, not data entry | Editing must happen in the SIS and propagate via API PATCH |
| Live preview of the wallet pass visual | Significant complexity; requires rendering Apple/Google pass formats in browser | Out of scope; operator can install the pass to verify visually |
| Send download link directly to student from UI | Requires email infrastructure in the admin tool | Provide copy-to-clipboard; let school staff paste into their communication tool |

---

## Feature Area 7: Platform Admin — Bulk Job Monitoring

### Table Stakes

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| List of bulk jobs across all tenants | Platform admin needs operational visibility | Medium | Paginated; columns: tenant, job type, status, total/succeeded/failed, submitted time |
| Filter by tenant or status | Focus on running or failed jobs | Low | Dropdown filters |
| Job detail view — per-item results | Debug which items in a batch failed and why | Medium | Expandable or detail page; show error codes per failed item |
| Auto-refresh while job is running | Bulk jobs run for seconds to minutes; progress must be visible | Medium | Poll every 3-5 seconds when status is `processing` or `queued`; stop when `completed` |

### Differentiators

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Progress bar during processing | Visual sense of "how far along is this job" | Low | (succeeded + failed) / total as percentage |
| Download failed items as CSV | Resubmit failed rows to the SIS easily | Medium | Defer to v2 unless explicitly requested |
| Retry failed job trigger | Re-run a job that failed at the infrastructure level | Medium | Only useful for `status: "failed"` (infrastructure crash, not item-level failures); rare |

### Anti-Features

| Anti-Feature | Why Avoid | What to Do Instead |
|--------------|-----------|-------------------|
| WebSocket / SSE for live job updates | Complex infrastructure for modest benefit | Poll every 3-5 seconds with TanStack Query's `refetchInterval`; stop when job completes |
| Show all job items in the list view | Thousands of items per job in a flat list is unusable | Show summary counts in list; expand per-item in detail view only |
| Real-time queue depth metrics | Requires direct pg-boss introspection not exposed via current API | Show job status and counts from existing job endpoints |

---

## Feature Dependencies on Existing Backend

All admin UI features depend on the existing v1.0/v1.1 API. No new backend endpoints are needed
for v1.5 except the login endpoint and any missing read endpoints.

```
Auth login                  → New: POST /admin/auth/login (returns role + scoped token or confirms key type)
Tenant list/CRUD            → Existing: GET/POST/PUT/DELETE /v1/tenants
Credential management       → Existing: POST /v1/tenants/:id/credentials, GET /v1/credentials/status
API key management          → Existing: GET/POST/DELETE /v1/tenants/:id/keys
Pass list with filters      → Existing: GET /v1/passes?status=&search=&page=&sort=&order=
Pass detail                 → Existing: GET /v1/passes/:id
Pass delete                 → Existing: DELETE /v1/passes/:id
Reissue download links      → Existing: POST /v1/passes/:id/links (may need to add)
Bulk job list               → Existing: GET /v1/jobs (may need ?tenantId= for platform admin)
Bulk job detail             → Existing: GET /v1/jobs/:jobId
```

**Backend gaps to confirm before UI build starts:**
1. Is there a `/admin/auth/login` or equivalent endpoint that accepts a key and returns role + tenant scope?
2. Does `GET /v1/jobs` support cross-tenant access for platform admin role?
3. Does `GET /v1/credentials/status` return days-remaining calculated server-side, or raw dates?
4. Is there a tenant summary endpoint (pass count + cert health) or will the UI need to make multiple calls?

---

## MVP Recommendation

**Priority order for v1.5:**

1. **Auth (login form + in-memory token + role routing)** — nothing else works without this; 1-2 days
2. **Tenant list + tenant detail (platform admin)** — first useful screen after login; enables onboarding workflow
3. **Credential upload and status** — operationally critical; cert expiry visibility is a key feature
4. **Pass list with search/filter/pagination (tenant admin)** — primary daily-use screen for school IT staff
5. **Pass detail with reissue links and delete** — completes the pass management workflow
6. **API key management** — less frequent but required for onboarding
7. **Bulk job monitoring** — useful but bulk ops already have a status API; UI is polish

**Defer to v2.0:**
- Cert expiry cross-tenant timeline view: useful but not blocking
- Bulk select + bulk delete from list view: API supports it; add when operators ask
- CSV export: add only if schools request it
- Dark mode: nice-to-have; shadcn/ui supports it trivially but no UX requirement yet
- Tenant admin themes/live preview: explicitly deferred in PROJECT.md

---

## Complexity Assessment Summary

| Feature Area | Complexity | Key Risk |
|-------------|------------|----------|
| Auth (in-memory token + role routing) | Low | Role detection must work before any other screen renders |
| Tenant list + CRUD | Medium | Requires aggregated data (cert health + pass count) — may need backend summary endpoint |
| Credential upload (file input) | Medium | UX for file input + passphrase together is awkward; error messages from backend must be actionable |
| API key management | Low | Standard list/create/revoke pattern |
| Pass list (server-side search/sort/filter/page) | Medium | URL-synced state with TanStack Query requires careful implementation |
| Pass detail + reissue links | Low | Mostly read-only display |
| Bulk job monitoring with polling | Medium | Auto-refresh lifecycle (start/stop based on job status) is the tricky part |
| React context auth + role-based routing | Low | Standard React pattern; well-documented |

---

## Sources

- [React Stack Patterns 2026 — patterns.dev](https://www.patterns.dev/react/react-2026/) — HIGH confidence (current year)
- [Building Enterprise-Level React App with TanStack Router + Query + shadcn/ui](https://onebyzero.substack.com/p/building-an-enterprise-level-react-app) — HIGH confidence
- [How to Build an Admin Dashboard with shadcn/ui and TanStack Start — freeCodeCamp](https://www.freecodecamp.org/news/build-an-admin-dashboard-with-shadcnui-and-tanstack-start/) — MEDIUM confidence
- [UI Patterns for Async Workflows, Background Jobs — LogRocket](https://blog.logrocket.com/ui-patterns-for-async-workflows-background-jobs-and-data-pipelines) — HIGH confidence
- [Bulk Action UX: 8 Design Guidelines — eleken.co](https://www.eleken.co/blog-posts/bulk-actions-ux) — MEDIUM confidence
- [Handling JWT in Admin Apps the Right Way — marmelab](https://marmelab.com/blog/2020/07/02/manage-your-jwt-react-admin-authentication-in-memory.html) — HIGH confidence
- [Token Storage — Auth0 Docs](https://auth0.com/docs/secure/security-guidance/data-security/token-storage) — HIGH confidence (official Auth0)
- [JWT Storage in React: Local Storage vs Cookies Security — cybersierra.co](https://cybersierra.co/blog/react-jwt-storage-guide/) — MEDIUM confidence
- [Efficient Server-Side Pagination with TanStack — Medium](https://medium.com/@kirankumal714/efficient-server-side-pagination-with-advanced-searching-and-sorting-techniques-in-react-ee598822c564) — MEDIUM confidence
- [React-admin Filtering Tutorial — marmelab](https://marmelab.com/react-admin/FilteringTutorial.html) — HIGH confidence (official docs)
- [Build a Multi-Tenant SaaS Application — Logto Blog](https://blog.logto.io/build-multi-tenant-saas-application) — MEDIUM confidence
- [Avoiding UI Pitfalls: Anti-Patterns — numberanalytics.com](https://www.numberanalytics.com/blog/avoiding-ui-pitfalls-anti-patterns) — MEDIUM confidence
