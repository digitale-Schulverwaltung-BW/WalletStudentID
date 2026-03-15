# Phase 11: Tenant Admin Features - Research

**Researched:** 2026-03-15
**Domain:** Fastify admin API routes + TanStack Router/Query frontend with JSONB search, offset pagination, and URL state sync
**Confidence:** HIGH

## Summary

Phase 11 adds four backend admin API routes and two frontend screens for tenant admin users. The backend routes live under `src/routes/admin-api/passes.ts` and use `fastify.db` directly with Drizzle ORM — no `withTenant()` RLS wrapper is needed because admin queries use explicit `WHERE tenant_id = <from JWT>` guards. The admin JWT auth hook (`adminSessionPlugin`) is already in place; new routes registered under `/admin/api/` prefix inherit it automatically.

The JSONB search for student fields uses Drizzle's `sql` template literal to reach into the `studentData` column with PostgreSQL's `->>` operator, combined with `ilike` via the `or()` Drizzle helper. Offset pagination (`LIMIT`/`OFFSET`) is straightforward with Drizzle's `.limit()` and `.offset()`. Both `ilike` and `or` are exported from `drizzle-orm` v0.45.1 and available in the project.

The frontend uses TanStack Router v1.166.8. URL state sync (`?page`, `?sort`, `?dir`, `?status`, `?q`) is implemented via `validateSearch` in `createFileRoute()`, using plain JavaScript coercion (no Zod — it is not installed in the admin workspace). The established pattern from the jobs route and tenant detail tabs confirms: `useQuery` + `apiFetch`, `useMutation` for write actions, `dialog.tsx` for modals, and `badge.tsx` for status display.

**Primary recommendation:** Follow the `src/routes/admin-api/tenants.ts` pattern for backend and the `_platform/jobs.tsx` + `_platform/tenants.$tenantId.tsx` pattern for frontend. The only new technique is `validateSearch` for URL-synced search params on the passes list route.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Pass list columns:** Each row shows first_name + last_name, student_shortcode, status badge, created_at, valid_until. Status badge reuses badge.tsx. Clicking a row navigates to `/passes/:passId`.

**Search:** ILIKE '%term%' on studentData->>'first_name', studentData->>'last_name', studentData->>'student_shortcode' with OR. No external_id search.

**Status filter:** Tabs above the table: "All | Active | Voided | Expired". Tab selection maps to `?status=active|voided|expired|` in the URL. "All" omits the status filter.

**Pagination:** Offset pagination `?page=1&limit=25`. Full URL sync: `?page=2&sort=created_at&dir=desc&status=active&q=smith`. TanStack Router search params handle URL state sync. Sortable columns: name (last_name), status, created_at, valid_until.

**Pass detail page:** Single scrollable page at `/passes/:passId`. Sections in order: (1) student fields from studentData JSONB, (2) platform status — appleStatus + googleStatus with badges, (3) timestamps — created_at, voided_at, apple_downloaded_at, google_installed_at, (4) action buttons — Reissue Links and Delete inline.

**Reissue download links:** "Reissue Links" button opens a modal (reuses dialog.tsx). Backend regenerates HMAC/JWT URLs fresh. Modal shows Apple link (Copy) + Google link (Copy). New links replace old ones. Dedicated admin endpoint: `POST /admin/api/passes/:id/reissue-links`.

**Delete:** Confirmation dialog before delete (reuses dialog.tsx). Calls `DELETE /admin/api/passes/:id`, redirects back to list on success.

**Backend endpoints:**
- `GET /admin/api/passes` — tenant-scoped pass list (search, filter, sort, paginate); tenant_id from JWT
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

### Deferred Ideas (OUT OF SCOPE)

None — discussion stayed within phase scope
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| PASS-01 | Tenant admin can view a paginated, searchable list of their passes | GET /admin/api/passes with LIMIT/OFFSET, ILIKE JSONB search on studentData |
| PASS-02 | Tenant admin can filter passes by status | WHERE status = ? using eq() on passes.status; tabs map to URL param |
| PASS-03 | Tenant admin can sort the pass list by name, status, created_at, valid_until | orderBy() with asc()/desc(); name sorts on studentData->>'last_name' via sql`` |
| PASS-04 | Pass list page/sort/filter/search state is URL-synced | TanStack Router validateSearch with plain coercion; useSearch() + useNavigate() |
| PASS-05 | Tenant admin can view a pass detail page (student fields, status, timestamps) | GET /admin/api/passes/:id returns full row; single scrollable frontend page |
| PASS-06 | Tenant admin can delete a pass (with confirmation) | DELETE /admin/api/passes/:id calls voidPass(); AlertDialog for confirmation |
| PASS-07 | Tenant admin can reissue download links (regenerate HMAC/JWT URLs, copy-to-clipboard) | POST /admin/api/passes/:id/reissue-links uses buildAppleDownloadUrl() + JWT re-sign from pass.service.ts pattern |
</phase_requirements>

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| drizzle-orm | 0.45.1 | DB queries: ilike, or, asc, desc, sql, eq, and, count, offset/limit | Already in project; all required operators confirmed present |
| @tanstack/react-router | 1.166.8 | File-based routing + URL search param sync via validateSearch | Already installed; routeTree.gen.ts committed to git |
| @tanstack/react-query | 5.90.21 | Data fetching with useQuery + useMutation | Already installed; consistent with Phase 9/10 patterns |
| lucide-react | 0.577.0 | Sort indicator icons (ChevronUp/ChevronDown) | Already installed in admin workspace |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| jsonwebtoken | 9.0.3 | Re-sign Google save URL JWT | Reissue links — same pattern as getPass() in pass.service.ts |
| google-auth-library | 9.15.1 | JWT.authorize() for Google access token | Reissue links if Google status=success |
| class-variance-authority + clsx | project | Tailwind class merging | All button/badge states |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| div-based table | shadcn/ui Table component | No Table component exists yet — div table is consistent with jobs.tsx and avoids adding new component |
| Plain coercion in validateSearch | Zod schema | Zod not installed in admin workspace; plain coercion is sufficient and consistent |
| withTenant() wrapper | Direct db.select() with explicit WHERE | Admin role bypasses RLS — explicit WHERE tenant_id is correct; withTenant() sets RLS config, unnecessary and potentially misleading here |

**Installation:** No new packages needed. All required libraries are already installed.

## Architecture Patterns

### Recommended Project Structure
```
src/routes/admin-api/
└── passes.ts               # New: all 4 admin pass endpoints

admin/src/routes/_tenant/
├── passes.tsx              # Replace placeholder with full list page
└── passes.$passId.tsx      # New: detail page
```

### Pattern 1: Admin API Route File
**What:** Fastify plugin that guards with `tenant_admin` role check, queries `fastify.db` directly with explicit `WHERE tenant_id` from `request.adminSession.tenant_id`.
**When to use:** All four `/admin/api/passes` endpoints.
**Example:**
```typescript
// Source: src/routes/admin-api/tenants.ts (existing pattern)
export async function adminApiPassesRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('onRequest', async (request, reply) => {
    if (request.adminSession?.role !== 'tenant_admin') {
      return reply.code(403).send({ error: { code: 'FORBIDDEN', message: 'Tenant admin required' } });
    }
  });

  fastify.get('/passes', async (request, reply) => {
    const tenantId = request.adminSession!.tenant_id!;
    // ...query with explicit WHERE passes.tenantId = tenantId
  });
}
```

### Pattern 2: JSONB Multi-Field ILIKE Search
**What:** PostgreSQL's `->>` operator extracts text from JSONB; combined with Drizzle's `ilike` and `or`.
**When to use:** The `?q=` search param on `GET /admin/api/passes`.
**Example:**
```typescript
// Source: drizzle-orm 0.45.1 exports: ilike, or confirmed in project
import { ilike, or, sql } from 'drizzle-orm';

const searchCondition = q
  ? or(
      ilike(sql`${passes.studentData}->>'first_name'`, `%${q}%`),
      ilike(sql`${passes.studentData}->>'last_name'`, `%${q}%`),
      ilike(sql`${passes.studentData}->>'student_shortcode'`, `%${q}%`),
    )
  : undefined;
```

### Pattern 3: Offset Pagination + Dynamic Sort
**What:** Drizzle `.limit()`, `.offset()`, `asc()`/`desc()` with column selection at runtime.
**When to use:** `GET /admin/api/passes` list endpoint.
**Example:**
```typescript
import { asc, desc, sql } from 'drizzle-orm';

const sortColumn =
  sort === 'name'       ? sql`${passes.studentData}->>'last_name'`
  : sort === 'status'   ? passes.status
  : sort === 'valid_until' ? sql`${passes.studentData}->>'valid_until'`
  : passes.createdAt;

const orderFn = dir === 'asc' ? asc : desc;

const rows = await fastify.db
  .select({ ... })
  .from(passes)
  .where(and(eq(passes.tenantId, tenantId), ...conditions))
  .orderBy(orderFn(sortColumn))
  .limit(limit)
  .offset((page - 1) * limit);
```

### Pattern 4: TanStack Router URL Search Params (validateSearch)
**What:** `createFileRoute` accepts a `validateSearch` function that normalizes raw URLSearchParams into typed state. `Route.useSearch()` reads it; `useNavigate()` + `router.navigate()` writes it.
**When to use:** The passes list page (`_tenant/passes.tsx`) for `?page`, `?sort`, `?dir`, `?status`, `?q`.
**Example:**
```typescript
// Source: TanStack Router v1.166.8 docs; no Zod needed
export const Route = createFileRoute('/_tenant/passes')({
  validateSearch: (search: Record<string, unknown>) => ({
    page:   typeof search.page   === 'number' ? search.page   : 1,
    sort:   typeof search.sort   === 'string' ? search.sort   : 'created_at',
    dir:    search.dir === 'asc' || search.dir === 'desc' ? search.dir : 'desc',
    status: typeof search.status === 'string' ? search.status : '',
    q:      typeof search.q      === 'string' ? search.q      : '',
  }),
  component: PassesPage,
});

// In component:
const { page, sort, dir, status, q } = Route.useSearch();
const navigate = useNavigate({ from: Route.fullPath });

// To update a single param:
void navigate({ search: (prev) => ({ ...prev, page: 2 }) });
```

### Pattern 5: Reissue Links — Backend
**What:** Re-run the same link generation logic from `pass.service.ts` `getPass()`. Apple: `buildAppleDownloadUrl()`. Google: load credentials, sign JWT with existing `googleObjectId`.
**When to use:** `POST /admin/api/passes/:id/reissue-links`.
**Example:**
```typescript
// Source: src/services/pass.service.ts getPass() and createPass() idempotency block
import { buildAppleDownloadUrl } from '../../lib/link-tokens.js';
import jwt from 'jsonwebtoken';
import { JWT } from 'google-auth-library';

// Apple — identical to existing getPass() logic
const appleUrl = pass.appleStatus === 'success'
  ? buildAppleDownloadUrl(pass.id, fastify.config.BASE_URL, fastify.config.LINK_SIGNING_SECRET)
  : null;

// Google — identical to existing getPass() JWT re-sign pattern
if (pass.googleStatus === 'success' && pass.googleObjectId) {
  // load googleCreds via loadGoogleCredentials (private to pass.service — duplicate or extract)
  const claims = { iss, aud: 'google', typ: 'savetowallet', iat, origins: [], payload: { genericObjects: [{ id: pass.googleObjectId }] } };
  const token = jwt.sign(claims, googleCreds.serviceAccountPrivateKey, { algorithm: 'RS256' });
  googleUrl = `https://pay.google.com/gp/v/save/${token}`;
}
```

### Pattern 6: Delete (void) Pass — Backend
**What:** The existing `voidPass()` in `pass.service.ts` already does what DELETE needs: sets `status=voided`, fires Google INACTIVE patch. Use it.
**When to use:** `DELETE /admin/api/passes/:id`.
**Example:**
```typescript
// Source: src/services/pass.service.ts voidPass()
import { voidPass } from '../../services/pass.service.js';

fastify.delete('/passes/:id', async (request, reply) => {
  const { id } = request.params as { id: string };
  const tenantId = request.adminSession!.tenant_id!;
  await voidPass(fastify.db, id, tenantId, fastify.config);
  return reply.code(204).send();
});
```

### Pattern 7: Frontend Modal (Reissue Links)
**What:** Reuse `dialog.tsx` with copy-to-clipboard. Established in Phase 10 for the API key reveal modal.
**When to use:** Reissue Links modal showing Apple URL + Google URL each with a Copy button.
**Example:**
```typescript
// Source: admin/src/routes/_platform/tenants.$tenantId.tsx ApiKeysTab reveal modal
<Dialog open={open} onOpenChange={setOpen}>
  <DialogContent>
    <DialogHeader><DialogTitle>Download Links</DialogTitle></DialogHeader>
    <div className="grid gap-3 py-2">
      <div>
        <p className="text-xs text-muted-foreground mb-1">Apple Wallet</p>
        <input readOnly value={appleUrl ?? '—'} className="w-full font-mono text-xs ..." />
        <button onClick={() => void navigator.clipboard.writeText(appleUrl!)}>Copy</button>
      </div>
      {/* Google URL same pattern */}
    </div>
  </DialogContent>
</Dialog>
```

### Anti-Patterns to Avoid
- **Using withTenant() for admin queries:** Admin DB role bypasses RLS. Use explicit `WHERE tenant_id` from JWT. `withTenant()` sets `app.tenant_id` for RLS — unnecessary and wrong here.
- **Getting tenant_id from URL params:** Admin queries must use `request.adminSession.tenant_id` from the JWT, never a URL-supplied tenantId, to prevent cross-tenant access.
- **Forgetting to register passes.ts in app.ts:** Every new admin route file must be imported and registered in `src/app.ts` with `{ prefix: '/admin/api' }`.
- **Sort on JSONB field without sql``:** Drizzle column references don't work for JSONB text extraction in `.orderBy()` — must use `sql\`${passes.studentData}->>'field'\`` for name/valid_until sort.
- **Forgetting routeTree.gen.ts regeneration:** Adding `passes.$passId.tsx` requires running `vite build` before `tsc -b` to regenerate `routeTree.gen.ts`. This is the established Phase 10 chicken-and-egg pattern.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Apple HMAC download URL | Custom URL builder | `buildAppleDownloadUrl()` from `src/lib/link-tokens.ts` | Encoding, TTL, HMAC signing already done correctly |
| Google save URL JWT | Custom JWT signing | Pattern from `pass.service.ts` getPass() | Service account claims structure is exact; `googleObjectId` already stored on pass row |
| Pass voiding | New DB update + Google INACTIVE | `voidPass()` from `pass.service.ts` | Already handles idempotency, Google fire-and-forget, correct status field |
| Copy to clipboard | Custom clipboard API wrapper | `navigator.clipboard.writeText()` directly | Already used in Phase 10 API key modal; single call suffices |
| URL param state | React useState + manual URL sync | TanStack Router `validateSearch` + `useNavigate` | Router owns URL; useState causes desync on back/forward navigation |

**Key insight:** The reissue logic is nearly identical to `getPass()` in `pass.service.ts`. The admin endpoint does not need to update `linksExpireAt` in the DB (admin is generating fresh links for a student, not refreshing the SIS-facing API response), but that's a discretionary call. The Google credential loading must be replicated or extracted from the private helper in pass.service.ts.

## Common Pitfalls

### Pitfall 1: loadGoogleCredentials is Private to pass.service.ts
**What goes wrong:** The `loadGoogleCredentials` function is not exported from `pass.service.ts`. The reissue endpoint needs Google credentials for JWT re-signing.
**Why it happens:** Internal helper, never needed outside the service until now.
**How to avoid:** Either (a) extract `loadGoogleCredentials` to a shared helper, or (b) inline the credential loading in the passes admin route (duplicate ~15 lines). Option (a) is cleaner but requires touching pass.service.ts. Option (b) is self-contained and consistent with how credentials.ts works.
**Warning signs:** TypeScript import error if you try to import the private helper.

### Pitfall 2: JSONB Sort Requires sql Template Literal
**What goes wrong:** Using `passes.studentData` directly in `orderBy()` for name sort sorts on the entire JSONB object, not extracted text.
**Why it happens:** `studentData` is a `jsonb` column — Drizzle can't automatically extract sub-fields.
**How to avoid:** `sql\`${passes.studentData}->>'last_name'\`` in `orderBy()`. Same for `valid_until`.
**Warning signs:** Pass list returns rows sorted incorrectly; all names appear in insertion order.

### Pitfall 3: Forgetting Total Count for Pagination
**What goes wrong:** Frontend pagination controls (page numbers, "next" button disable) need to know total matching rows, not just the current page.
**Why it happens:** Drizzle returns only the current page's rows; no automatic total.
**How to avoid:** Run a parallel `SELECT COUNT(*)` with the same WHERE conditions. Return `{ passes: [...], total: N, page, limit }` from the endpoint.
**Warning signs:** Pagination shows "next" even on the last page; total pages calculation is wrong.

### Pitfall 4: TanStack Router Search Param validateSearch Must Return All Fields
**What goes wrong:** If `validateSearch` returns a partial object, navigating to the route with a URL missing some params causes undefined values in `useSearch()`.
**Why it happens:** validateSearch is the canonical source of defaults; any key not returned gets no default.
**How to avoid:** Always return all fields with explicit defaults in `validateSearch`.
**Warning signs:** TypeScript errors about possibly undefined values from `useSearch()`.

### Pitfall 5: Admin Role Check Must Be tenant_admin Not platform_admin
**What goes wrong:** Using the wrong role guard (`platform_admin`) blocks tenant admins from accessing their own pass list.
**Why it happens:** Copy-paste from tenants.ts which guards for `platform_admin`.
**How to avoid:** The passes.ts route file guards with `role !== 'tenant_admin'`.
**Warning signs:** Tenant admin login gets 403 on all /admin/api/passes calls.

### Pitfall 6: routeTree.gen.ts Must Be Regenerated for New Route Files
**What goes wrong:** `tsc -b` fails with "cannot find module" or the new route is not recognized.
**Why it happens:** TanStack Router's file-based routing requires vite build to regenerate routeTree.gen.ts before TypeScript can type-check the new routes.
**How to avoid:** Run `npm run build` in the admin directory before `tsc -b`. This is the established pattern from Phase 10.
**Warning signs:** TypeScript error about `_tenant/passes.$passId` not existing in routeTree.

## Code Examples

### GET /admin/api/passes — Full Query with Search, Filter, Sort, Paginate
```typescript
// Source: drizzle-orm 0.45.1 exports confirmed; pattern derived from tenants.ts + pass.service.ts
import { eq, and, ilike, or, asc, desc, count, sql } from 'drizzle-orm';
import { passes } from '../../db/schema.js';

const tenantId = request.adminSession!.tenant_id!;
const { q, status, sort = 'created_at', dir = 'desc', page = 1, limit = 25 } = request.query as {
  q?: string; status?: string; sort?: string; dir?: string; page?: number; limit?: number;
};

const conditions = [eq(passes.tenantId, tenantId)];
if (status && status !== '') conditions.push(eq(passes.status, status as 'active' | 'voided' | 'expired'));
if (q) {
  conditions.push(or(
    ilike(sql`${passes.studentData}->>'first_name'`, `%${q}%`),
    ilike(sql`${passes.studentData}->>'last_name'`, `%${q}%`),
    ilike(sql`${passes.studentData}->>'student_shortcode'`, `%${q}%`),
  )!);
}

const sortCol =
  sort === 'name'        ? sql`${passes.studentData}->>'last_name'`
  : sort === 'status'    ? passes.status
  : sort === 'valid_until' ? sql`${passes.studentData}->>'valid_until'`
  : passes.createdAt;

const orderFn = dir === 'asc' ? asc : desc;

const [rows, totalRows] = await Promise.all([
  fastify.db.select().from(passes)
    .where(and(...conditions))
    .orderBy(orderFn(sortCol))
    .limit(Number(limit))
    .offset((Number(page) - 1) * Number(limit)),
  fastify.db.select({ total: count() }).from(passes).where(and(...conditions)),
]);

return reply.code(200).send({ passes: rows, total: Number(totalRows[0]?.total ?? 0), page: Number(page), limit: Number(limit) });
```

### Frontend: validateSearch for URL State Sync
```typescript
// Source: TanStack Router v1.166.8 createFileRoute validateSearch API
export const Route = createFileRoute('/_tenant/passes')({
  validateSearch: (search: Record<string, unknown>) => ({
    page:   typeof search.page   === 'number' ? search.page   : 1,
    sort:   typeof search.sort   === 'string' ? search.sort   : 'created_at',
    dir:    search.dir === 'asc' ? 'asc' as const : 'desc' as const,
    status: typeof search.status === 'string' ? search.status : '',
    q:      typeof search.q      === 'string' ? search.q      : '',
  }),
  component: PassesPage,
});

function PassesPage() {
  const { page, sort, dir, status, q } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });

  const { data } = useQuery({
    queryKey: ['tenant', 'passes', { page, sort, dir, status, q }],
    queryFn: () => {
      const params = new URLSearchParams();
      if (q) params.set('q', q);
      if (status) params.set('status', status);
      params.set('sort', sort); params.set('dir', dir);
      params.set('page', String(page)); params.set('limit', '25');
      return apiFetch<PassListResponse>(`/admin/api/passes?${params.toString()}`);
    },
  });

  // Update URL when user changes sort
  function handleSort(col: string) {
    void navigate({ search: (prev) => ({
      ...prev,
      sort: col,
      dir: prev.sort === col && prev.dir === 'desc' ? 'asc' : 'desc',
      page: 1,
    })});
  }
}
```

### Detail Page Route Pattern
```typescript
// Source: admin/src/routes/_platform/tenants.$tenantId.tsx pattern
// New file: admin/src/routes/_tenant/passes.$passId.tsx
export const Route = createFileRoute('/_tenant/passes/$passId')({
  component: PassDetailPage,
});

function PassDetailPage() {
  const { passId } = Route.useParams();
  const navigate = useNavigate();
  // useQuery for pass detail, useMutation for delete + reissue
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Zod for TanStack Router search validation | Plain coercion in validateSearch | N/A — Zod never installed here | Zod is optional; plain JS coercion works fine for simple scalar params |
| keyset/cursor pagination | Offset pagination | N/A | Offset is correct for admin UIs with sort; keyset is only better for cursor-based infinite scroll |
| drizzle-orm raw SQL for JSONB | sql`` template + ilike() | 0.45.x | Clean, type-aware; no raw query strings |

**Deprecated/outdated:**
- keyset pagination concern from STATE.md: The STATE.md mentions "verify passes table index structure before list endpoint — keyset pagination may require a migration." With offset pagination decided in CONTEXT.md, this concern is resolved — no migration needed for the offset approach with the existing `idx_passes_tenant` index.

## Open Questions

1. **loadGoogleCredentials extraction**
   - What we know: The function is private to `pass.service.ts`; the reissue endpoint needs it
   - What's unclear: Whether to export it from pass.service.ts or inline the logic in passes.ts
   - Recommendation: Inline the credential loading in `passes.ts` (same pattern as credentials.ts uses its own DB queries) — avoids changing pass.service.ts surface area

2. **Does DELETE void or hard-delete the pass?**
   - What we know: CONTEXT.md says "calls `DELETE /admin/api/passes/:id`" and "delete a voided pass." The existing `voidPass()` service sets `status=voided` (soft delete).
   - What's unclear: Whether the admin delete should hard-delete from DB or soft-void.
   - Recommendation: Use `voidPass()` (soft delete / void) — consistent with the pass lifecycle, allows inspection after the fact, and mirrors what the requirement says ("delete a voided pass" implies voided is the terminal state). If hard-delete is intended, it would use Drizzle's `.delete()` but would lose audit trail. Default to soft void unless contradicted.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | vitest 4.0.18 |
| Config file | vitest.config.ts (root) |
| Quick run command | `npx vitest run src/routes/admin-api/passes.test.ts` |
| Full suite command | `npx vitest run` |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| PASS-01 | GET /admin/api/passes returns paginated list with correct rows | unit | `npx vitest run src/routes/admin-api/passes.test.ts` | Wave 0 |
| PASS-02 | GET /admin/api/passes?status=voided filters correctly | unit | `npx vitest run src/routes/admin-api/passes.test.ts` | Wave 0 |
| PASS-03 | GET /admin/api/passes?sort=name&dir=asc returns correct order | unit | `npx vitest run src/routes/admin-api/passes.test.ts` | Wave 0 |
| PASS-04 | URL search params round-trip (validateSearch defaults) | manual-only | N/A — router behavior tested at browser/E2E level | N/A |
| PASS-05 | GET /admin/api/passes/:id returns full pass detail | unit | `npx vitest run src/routes/admin-api/passes.test.ts` | Wave 0 |
| PASS-06 | DELETE /admin/api/passes/:id voids pass; 404 for wrong tenant | unit | `npx vitest run src/routes/admin-api/passes.test.ts` | Wave 0 |
| PASS-07 | POST /admin/api/passes/:id/reissue-links returns apple + google URLs | unit | `npx vitest run src/routes/admin-api/passes.test.ts` | Wave 0 |

### Sampling Rate
- **Per task commit:** `npx vitest run src/routes/admin-api/passes.test.ts`
- **Per wave merge:** `npx vitest run`
- **Phase gate:** Full suite green before `/gsd:verify-work`

### Wave 0 Gaps
- [ ] `src/routes/admin-api/passes.test.ts` — covers PASS-01 through PASS-07 backend endpoints; uses mock DB pattern from tenants.test.ts

*(Frontend route tests for PASS-04 are manual-only — TanStack Router URL state sync requires a browser environment not covered by vitest)*

## Sources

### Primary (HIGH confidence)
- `src/db/schema.ts` — Confirmed passes table columns: status, studentData JSONB, createdAt, voidedAt, appleStatus, googleStatus, appleDownloadedAt, googleInstalledAt, googleObjectId
- `src/services/pass.service.ts` — Confirmed voidPass() exists; Google JWT re-sign pattern for reissue; loadGoogleCredentials private helper
- `src/lib/link-tokens.ts` — Confirmed buildAppleDownloadUrl() signature: (passId, baseUrl, secret) → URL string
- `src/routes/admin-api/tenants.ts` — Confirmed admin route pattern: role guard hook, direct fastify.db queries, { error: { code, message } } shape
- `src/plugins/admin-session.ts` — Confirmed adminSession.tenant_id available on request for tenant_admin JWT
- `src/app.ts` — Confirmed registration pattern: `fastify.register(adminApiXxxRoutes, { prefix: '/admin/api' })`
- `admin/src/routes/_platform/tenants.$tenantId.tsx` — Confirmed dialog.tsx modal pattern, useMutation, navigator.clipboard.writeText
- `admin/src/routes/_platform/jobs.tsx` — Confirmed div-based table, useQuery, apiFetch, Badge usage
- `node_modules/drizzle-orm` v0.45.1 — Confirmed exports: `ilike`, `or`, `asc`, `desc`, `count`, `sql`
- `admin/package.json` — Confirmed @tanstack/react-router 1.166.8, lucide-react installed; no Zod

### Secondary (MEDIUM confidence)
- TanStack Router v1 docs — validateSearch API for URL search params; plain coercion without Zod

### Tertiary (LOW confidence)
- None

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — all libraries confirmed installed and versioned from package.json + node_modules
- Architecture: HIGH — patterns derived directly from existing codebase files, not speculation
- Pitfalls: HIGH — identified from direct code inspection (private loadGoogleCredentials, JSONB sort behavior, role guard copy-paste risk)
- JSONB search implementation: HIGH — ilike and or confirmed as drizzle-orm 0.45.1 exports

**Research date:** 2026-03-15
**Valid until:** 2026-04-15 (stable dependencies; drizzle-orm and TanStack Router APIs are stable)
