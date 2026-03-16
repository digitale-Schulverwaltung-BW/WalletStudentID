# Phase 10: Platform Admin Features - Research

**Researched:** 2026-03-14
**Domain:** Fastify admin API routes + React/TanStack Router/Query admin UI
**Confidence:** HIGH

## Summary

Phase 10 builds the full platform admin experience: backend API routes under `/admin/api/` and the
corresponding React frontend screens. All backend groundwork (services, schema, auth guard) already
exists — this phase is primarily wiring routes and building UI components on top of proven patterns.

The backend work is straightforward: the services for tenants, credentials, API keys, and bulk jobs
all exist with the exact function signatures needed. The new admin routes follow the established
`adminSessionPlugin` JWT guard pattern — no new auth infrastructure required. The only missing
service operations are `deleteTenant` and credential deactivation, which need to be added to the
existing service files.

The frontend requires new shadcn/ui components (Dialog/AlertDialog, Tabs, Badge, Table) that do
not yet exist in `admin/src/components/ui/`. These must be hand-crafted following the project
pattern (no interactive CLI). TanStack Router file-based routing drives the page structure.

**Primary recommendation:** Build backend route files first (testable in isolation), then
implement frontend page by page in dependency order: Tenants list → Tenant detail (tabs) → Jobs.
New shadcn/ui components should be created in a Wave 0 setup task.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Page structure & navigation:**
- Sidebar nav for the platform admin shell has two items: Tenants and Bulk Jobs
- Credentials and API Keys are not top-level nav items — they are tabs inside the tenant detail page
- Clicking a tenant navigates to `/tenants/:tenantId` with three tabs: Overview, Credentials, API Keys
  - Overview: pass count, cert health summary for the tenant
  - Credentials: Apple + Google credential management
  - API Keys: list, create, revoke
- Bulk Jobs is a separate top-level page at `/jobs` — cross-tenant, not scoped to a single tenant

**Tenant list display:**
- Each tenant row shows: tenant name, active pass count, cert health badges
- Cert health: colored badge + days remaining per platform (e.g. "Apple 42d" in yellow)
- Badge colors: green (>60d), yellow (30-60d), red (<30d)
- No cert uploaded → "No cert" in a neutral badge

**Credential upload UX:**
- Apple p12: modal with file picker + passphrase text field; submits as `multipart/form-data`
- Google SA JSON: same modal pattern with file picker only (no passphrase)
- Credentials tab shows: platform name, status badge (Active/Inactive), days remaining (Apple only), activate/deactivate toggle, "Upload new" button

**API key reveal & masking:**
- New key creation: modal with "Copy your key now — it won't be shown again", full key in read-only monospace input, Copy button
- Existing keys: displayed as `prefix + masked suffix`, e.g. `sk_a1b2c3***ef12` (first 6 chars + `***` + last 4 chars)
- No label required at creation
- Revoke button per key row (with confirmation)

**Bulk job monitoring:**
- `/jobs` page shows last 50 jobs across all tenants, newest first
- Each row: tenant name, job ID (truncated), status badge, total/processed/failed counts, created_at
- Active jobs auto-refresh via TanStack Query `refetchInterval: 5000`
- Completed/failed jobs shown in history

**Backend endpoint strategy:**
- `GET /admin/api/tenants` — summary endpoint with pass count + cert health pre-computed
- `POST /admin/api/tenants` — create tenant (name, slug)
- `PATCH /admin/api/tenants/:tenantId` — rename tenant
- `DELETE /admin/api/tenants/:tenantId` — delete tenant
- `GET /admin/api/tenants/:tenantId/credentials` — list credentials
- `POST /admin/api/tenants/:tenantId/credentials` — upload credential (multipart/form-data)
- `PATCH /admin/api/tenants/:tenantId/credentials/:credentialId` — activate/deactivate
- `GET /admin/api/tenants/:tenantId/api-keys` — list keys (masked)
- `POST /admin/api/tenants/:tenantId/api-keys` — create key (full value once)
- `DELETE /admin/api/tenants/:tenantId/api-keys/:keyId` — revoke key
- `GET /admin/api/jobs` — last 50 bulk jobs across all tenants

### Claude's Discretion

- Exact shadcn/ui component composition for each page (tables, cards, modals)
- Tab implementation inside tenant detail (shadcn Tabs component or TanStack Router nested routes)
- Exact polling interval for jobs page (5s suggested but Claude can tune)
- Confirmation dialog pattern for destructive actions (delete tenant, revoke key)
- Empty state designs for each section (no tenants, no credentials, no keys, no jobs)

### Deferred Ideas (OUT OF SCOPE)

- None — discussion stayed within phase scope
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| PLAT-01 | Platform admin views all tenants with active pass count and cert health | New `GET /admin/api/tenants` summary endpoint; Drizzle join across passes + tenant_credentials |
| PLAT-02 | Platform admin creates a new tenant (name, slug) | `createTenant()` in tenant.service.ts already exists; new admin API route wires it |
| PLAT-03 | Platform admin edits a tenant's name | `updateTenant()` in tenant.service.ts already exists; PATCH route needed |
| PLAT-04 | Platform admin deletes a tenant (with confirmation) | `deleteTenant()` does NOT exist yet — must add to tenant.service.ts; frontend needs AlertDialog |
| CRED-01 | Upload Apple p12 for any tenant | `uploadAppleCredential()` exists; admin multipart route mirrors v1 pattern |
| CRED-02 | Upload Google SA JSON for any tenant | `uploadGoogleCredential()` exists; admin multipart route mirrors v1 pattern |
| CRED-03 | Activate or deactivate a credential for any tenant | `activatePendingCredential()` exists; deactivate does NOT exist — must add; PATCH route needed |
| CRED-04 | View days-remaining for Apple cert expiry across all tenants | Apple cert `expiresAt` is stored in `metadata.expiresAt` on tenant_credentials; computed in summary endpoint |
| KEYS-01 | View API keys for any tenant | `listApiKeys()` exists with masked keyPrefix; GET route needed |
| KEYS-02 | Create new API key (full value shown once) | `createApiKey()` exists; returns raw key only at creation time; POST route + reveal modal |
| KEYS-03 | Revoke an API key for any tenant | `revokeApiKey()` exists; DELETE route needed |
| JOBS-01 | View recent bulk jobs across all tenants with status + counts | `bulkJobs` table queryable without tenant filter for platform admin; new query needed |
| JOBS-02 | Active bulk jobs auto-refresh without manual reload | TanStack Query `refetchInterval: 5000` on jobs query |
</phase_requirements>

## Standard Stack

### Core (backend)
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Fastify | ^5.7.4 | HTTP framework | Already in project |
| @fastify/multipart | ^9.4.0 | File upload parsing | Already installed; already used in v1/credentials.ts |
| Drizzle ORM | (existing) | DB queries | Already in project |
| jsonwebtoken | (existing) | JWT verification | Already in project; adminSessionPlugin already uses it |

### Core (frontend)
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| @tanstack/react-router | ^1.166.8 | File-based routing | Already in project |
| @tanstack/react-query | ^5.90.21 | Data fetching + caching + polling | Already in project |
| @radix-ui/react-dialog | TBD | Modal primitives | Standard shadcn/ui pattern; needs install |
| @radix-ui/react-tabs | TBD | Tab primitives | Standard shadcn/ui pattern; needs install |
| lucide-react | ^0.577.0 | Icons | Already in project |
| tailwindcss | ^4.2.1 | Styling | Already in project |

### New Radix Primitives Required
The following Radix packages are not yet in `admin/package.json` but are needed:
- `@radix-ui/react-dialog` — Dialog/AlertDialog component
- `@radix-ui/react-tabs` — Tabs component (if using shadcn Tabs, not TanStack nested routes)
- `@radix-ui/react-badge` — OR plain `<span>` with Tailwind classes suffices for badges

**Note:** Badges do not require a Radix primitive — a styled `<span>` with `cn()` is idiomatic
shadcn/ui for simple color badges. Only Dialog and Tabs need Radix.

**Installation (admin workspace):**
```bash
cd admin && npm install @radix-ui/react-dialog @radix-ui/react-tabs
```

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| shadcn Tabs component | TanStack nested routes for tabs | Nested routes add URL segments; tabs for credential/key sub-views are UX state not navigation state; shadcn Tabs keeps URL at `/tenants/:tenantId` |
| shadcn AlertDialog | Custom confirm modal | AlertDialog is the established pattern; less code |

## Architecture Patterns

### Recommended Project Structure (new files only)

```
src/routes/admin-api/
├── auth.ts                    # EXISTING — login route
├── tenants.ts                 # NEW — CRUD + summary
├── credentials.ts             # NEW — upload + activate/deactivate
├── api-keys.ts                # NEW — list/create/revoke
└── jobs.ts                    # NEW — cross-tenant job list

admin/src/routes/_platform/
├── tenants.tsx                # REPLACE placeholder — list page
├── tenants.$tenantId.tsx      # NEW — detail page with tabs
└── jobs.tsx                   # NEW — bulk jobs page

admin/src/components/ui/
├── button.tsx                 # EXISTING
├── card.tsx                   # EXISTING
├── input.tsx                  # EXISTING
├── label.tsx                  # EXISTING
├── dialog.tsx                 # NEW — shadcn Dialog + AlertDialog
├── tabs.tsx                   # NEW — shadcn Tabs
└── badge.tsx                  # NEW — simple styled badge
```

### Pattern 1: Admin API Route Plugin (Fastify)

All new backend route files follow the same structure as `auth.ts`. They are registered in `app.ts`
with `{ prefix: '/admin/api' }`. The `adminSessionPlugin` global `onRequest` hook (registered on the
`/admin/api` prefix) protects all routes automatically — no per-route auth needed.

```typescript
// src/routes/admin-api/tenants.ts
import type { FastifyInstance } from 'fastify';

export async function adminApiTenantsRoutes(fastify: FastifyInstance): Promise<void> {
  // platform_admin role check (adminSession already verified by adminSessionPlugin)
  fastify.addHook('onRequest', async (request, reply) => {
    if (request.adminSession?.role !== 'platform_admin') {
      return reply.code(403).send({ error: { code: 'FORBIDDEN', message: 'Platform admin required' } });
    }
  });

  fastify.get('/tenants', async (request, reply) => {
    // ... query tenants with pass count + cert health
    return reply.code(200).send({ tenants: [...] });
  });
}
```

Registration in `app.ts`:
```typescript
import { adminApiTenantsRoutes } from './routes/admin-api/tenants.js';
// ...
await fastify.register(adminApiTenantsRoutes, { prefix: '/admin/api' });
```

### Pattern 2: Multipart File Upload (Admin)

Mirror the existing `src/routes/v1/credentials.ts` pattern — register `@fastify/multipart` within
the plugin scope, then iterate `request.parts()` async generator.

```typescript
// src/routes/admin-api/credentials.ts
import multipart from '@fastify/multipart';

export async function adminApiCredentialsRoutes(fastify: FastifyInstance): Promise<void> {
  await fastify.register(multipart, {
    limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  });

  fastify.post<{ Params: { tenantId: string } }>(
    '/tenants/:tenantId/credentials',
    { schema: { consumes: ['multipart/form-data'] } },
    async (request, reply) => {
      let fileBuffer: Buffer | null = null;
      let passphrase: string | null = null;
      let platform: string | null = null;

      const parts = request.parts();
      for await (const part of parts) {
        if (part.type === 'file' && part.fieldname === 'file') {
          const chunks: Buffer[] = [];
          for await (const chunk of part.file) chunks.push(chunk);
          fileBuffer = Buffer.concat(chunks);
        } else if (part.type === 'field' && part.fieldname === 'passphrase') {
          passphrase = part.value as string;
        } else if (part.type === 'field' && part.fieldname === 'platform') {
          platform = part.value as string;
        }
      }
      // ... validate + call service
    }
  );
}
```

### Pattern 3: TanStack Query with apiFetch

The established pattern from Phase 9 — `useQuery` with `apiFetch` helper. For polling:

```typescript
// admin/src/routes/_platform/jobs.tsx
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api-client';

const { data } = useQuery({
  queryKey: ['admin', 'jobs'],
  queryFn: () => apiFetch<JobsResponse>('/admin/api/jobs'),
  refetchInterval: 5000,  // JOBS-02: auto-refresh active jobs
});
```

For mutations (create/revoke/delete):
```typescript
import { useMutation, useQueryClient } from '@tanstack/react-query';

const queryClient = useQueryClient();
const revokeMutation = useMutation({
  mutationFn: (keyId: string) =>
    apiFetch(`/admin/api/tenants/${tenantId}/api-keys/${keyId}`, { method: 'DELETE' }),
  onSuccess: () => {
    void queryClient.invalidateQueries({ queryKey: ['admin', 'api-keys', tenantId] });
  },
});
```

### Pattern 4: TanStack Router File-Based Route for Tenant Detail

TanStack Router uses `$` prefix for dynamic segments in file names:

```
admin/src/routes/_platform/tenants.$tenantId.tsx
→ route path: /tenants/:tenantId
→ createFileRoute('/_platform/tenants/$tenantId')
```

```typescript
// admin/src/routes/_platform/tenants.$tenantId.tsx
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/_platform/tenants/$tenantId')({
  component: TenantDetailPage,
});

function TenantDetailPage() {
  const { tenantId } = Route.useParams();
  // ...
}
```

### Pattern 5: Tenant Summary Query (Backend)

The `GET /admin/api/tenants` endpoint must return pass count and cert health in one query.
This requires a new Drizzle join — `listTenants()` does not currently return this data.

```typescript
// src/routes/admin-api/tenants.ts — summary query
import { sql, eq, and, count } from 'drizzle-orm';
import { tenants, passes, tenantCredentials } from '../../db/schema.js';

// Pass counts per tenant
const passCounts = await fastify.db
  .select({ tenantId: passes.tenantId, count: count() })
  .from(passes)
  .where(eq(passes.status, 'active'))
  .groupBy(passes.tenantId);

// Apple cert health per tenant
const appleCreds = await fastify.db
  .select({
    tenantId: tenantCredentials.tenantId,
    status: tenantCredentials.status,
    metadata: tenantCredentials.metadata,
  })
  .from(tenantCredentials)
  .where(
    and(
      eq(tenantCredentials.platform, 'apple'),
      eq(tenantCredentials.status, 'active'),
    )
  );
```

The `metadata.expiresAt` field on Apple credentials stores the cert expiry as an ISO string
(populated by `validateAppleP12` in `credential.service.ts`). Compute days remaining:
```typescript
const daysRemaining = Math.floor(
  (new Date(meta.expiresAt).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
);
```

### Pattern 6: API Key Masking

`listApiKeys()` returns `keyPrefix` (the stored prefix). The CONTEXT.md format is
`prefix + *** + last 4 chars`. The `keyPrefix` field in the DB stores the first 6 chars of the
raw key. The key hash is not reversible. For display:

```typescript
// In frontend: display keyPrefix from API response
// keyPrefix already contains the first portion of the key
// Append *** + last4 (last4 not stored — display as ***xxxx placeholder)
function maskApiKey(keyPrefix: string): string {
  return `${keyPrefix}***`;  // last 4 not recoverable; prefix sufficient for identification
}
```

**Important:** The `listApiKeys()` service only returns `keyPrefix` — there is no `keyLast4`
field in the DB schema. The masking pattern `sk_a1b2c3***ef12` from CONTEXT.md implies last4 is
also stored. **The planner must decide**: either add a `keyLast4` column in a migration, or
display just `prefix***` without last-4. Given the CONTEXT.md explicitly shows `ef12` at end,
add a `key_last4` column to `api_keys` in a migration.

### Anti-Patterns to Avoid

- **Using URL tenant_id for auth scoping:** Admin routes use `adminSession.role === 'platform_admin'` for access — they do NOT scope to `adminSession.tenant_id`. The `tenant_id` URL param is the target, not a scope check.
- **Re-registering multipart globally:** Register `@fastify/multipart` per plugin scope (credentials route file), not globally in `app.ts` — mirrors existing pattern and avoids conflicts.
- **Calling `request.parts()` multiple times:** It's an async generator, single-pass only. Collect all parts in one loop.
- **Using interactive shadcn CLI:** The project installs shadcn/ui components manually (hand-crafted files) — do not run `npx shadcn-ui add`.
- **Relying on `listTenants()` for summary data:** That function only returns tenant rows, no pass counts or cert health. A dedicated summary query is needed.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| File upload parsing | Custom multipart parser | `@fastify/multipart` (already installed) | Handles streaming, limits, edge cases |
| p12 validation | Custom X.509 parser | `validateAppleP12()` in credential.service.ts | Already handles node-forge, cert chain, expiry |
| Google SA validation | Custom JSON schema check | `validateGoogleServiceAccount()` in credential.service.ts | Already implemented |
| Key generation | Custom random string | `generateApiKey()` in api-key.service.ts | Uses nanoid with correct alphabet and prefix |
| JWT auth guard | Custom middleware | `adminSessionPlugin` + role check | Already wired globally for `/admin/api/` |
| Copy to clipboard | Custom implementation | `navigator.clipboard.writeText()` | Standard browser API, no library needed |

**Key insight:** All the hard backend logic is already implemented in service files. This phase is
primarily route wiring and UI composition.

## Common Pitfalls

### Pitfall 1: `deleteTenant` Does Not Exist
**What goes wrong:** Planning assumes `deleteTenant()` is in `tenant.service.ts` — it is not.
The service has `createTenant`, `getTenant`, `updateTenant`, `listTenants` only.
**Why it happens:** Phase 10 is first time delete is needed; earlier phases never required it.
**How to avoid:** Add `deleteTenant(db, tenantId)` to `tenant.service.ts` as part of Wave 0 or the tenants backend task. Use `db.delete(tenants).where(eq(tenants.id, tenantId))`.
**Warning signs:** TypeScript error "Property 'deleteTenant' does not exist".

### Pitfall 2: Credential Deactivation Not Implemented
**What goes wrong:** `activatePendingCredential()` exists but there is no deactivate function.
CRED-03 requires activate AND deactivate.
**Why it happens:** The existing v1 credential API only supports activate (promote pending→active).
**How to avoid:** Add `deactivateCredential(db, tenantId, credentialId)` that sets status to 'previous' or a new 'inactive' status.
**Warning signs:** Can only toggle one direction; deactivate toggle has no backend call.

### Pitfall 3: `key_last4` Missing from Schema
**What goes wrong:** CONTEXT.md shows masking pattern `sk_a1b2c3***ef12` with last-4 chars, but `api_keys` schema has `keyPrefix` only — no `keyLast4` column.
**Why it happens:** Key masking design was finalized in Phase 10 context after the schema was created.
**How to avoid:** Either add a migration for `key_last4` column populated at key creation, OR simplify masking to `prefix***` without last-4. Must be decided in planning.
**Warning signs:** Keys display as `wsi_li***` with no disambiguating suffix.

### Pitfall 4: TanStack Router Route Tree Not Regenerated
**What goes wrong:** Adding new `.tsx` files to `admin/src/routes/_platform/` doesn't automatically update `routeTree.gen.ts` — tsc build fails.
**Why it happens:** `routeTree.gen.ts` is auto-generated by the `@tanstack/router-plugin` Vite plugin during `vite dev`. CI/CD needs the file committed.
**How to avoid:** After creating new route files, run `cd admin && npm run dev` briefly OR run the Vite build to regenerate `routeTree.gen.ts`, then commit it.
**Warning signs:** `tsc -b` error about missing route types; route not found at runtime.

### Pitfall 5: Multipart and JSON Body Conflict
**What goes wrong:** If `@fastify/multipart` is registered globally, all routes in that scope lose JSON body parsing.
**Why it happens:** `@fastify/multipart` replaces Fastify's default content-type parser when registered globally.
**How to avoid:** Register `@fastify/multipart` only inside the credential route plugin scope (per-plugin registration), exactly as done in `v1/credentials.ts`.

### Pitfall 6: apiFetch Content-Type Header Breaks Multipart
**What goes wrong:** `apiFetch` sets `Content-Type: application/json` by default. Sending multipart/form-data with this header causes server-side parse failure.
**Why it happens:** The `apiFetch` helper always sets the JSON content type.
**How to avoid:** For file upload calls, pass `headers: {}` to override — let the browser set the multipart boundary automatically via the native `fetch` API:
```typescript
await apiFetch('/admin/api/tenants/.../credentials', {
  method: 'POST',
  headers: {},  // Override: no Content-Type — browser sets multipart boundary
  body: formData,  // FormData object
});
```

## Code Examples

### Tenant Summary Query (Drizzle)
```typescript
// Source: Drizzle ORM groupBy + count pattern
import { sql, eq, and, count } from 'drizzle-orm';

const allTenants = await fastify.db.select().from(tenants);
const passCountRows = await fastify.db
  .select({ tenantId: passes.tenantId, ct: count() })
  .from(passes)
  .where(eq(passes.status, 'active'))
  .groupBy(passes.tenantId);

const passCountMap = new Map(passCountRows.map(r => [r.tenantId, r.ct]));
```

### Cross-Tenant Bulk Jobs Query
```typescript
// GET /admin/api/jobs — no tenant filter; platform admin sees all
import { desc } from 'drizzle-orm';

const jobs = await fastify.db
  .select({
    id: bulkJobs.id,
    tenantId: bulkJobs.tenantId,
    operation: bulkJobs.operation,
    status: bulkJobs.status,
    total: bulkJobs.total,
    succeeded: bulkJobs.succeeded,
    failed: bulkJobs.failed,
    createdAt: bulkJobs.createdAt,
  })
  .from(bulkJobs)
  .orderBy(desc(bulkJobs.createdAt))
  .limit(50);
```

### Role Guard Hook Pattern
```typescript
// Add to each new admin-api route plugin
fastify.addHook('onRequest', async (request, reply) => {
  if (request.adminSession?.role !== 'platform_admin') {
    return reply.code(403).send({
      error: { code: 'FORBIDDEN', message: 'Platform admin required' },
    });
  }
});
```

### shadcn Dialog (Hand-Crafted)
```typescript
// admin/src/components/ui/dialog.tsx — minimal Dialog using @radix-ui/react-dialog
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { cn } from '@/lib/utils';

const Dialog = DialogPrimitive.Root;
const DialogTrigger = DialogPrimitive.Trigger;
const DialogPortal = DialogPrimitive.Portal;

function DialogOverlay({ className, ...props }: React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      className={cn('fixed inset-0 z-50 bg-black/80 data-[state=open]:animate-in', className)}
      {...props}
    />
  );
}

function DialogContent({ className, children, ...props }: React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>) {
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Content
        className={cn('fixed left-1/2 top-1/2 z-50 -translate-x-1/2 -translate-y-1/2 rounded-lg bg-background p-6 shadow-lg', className)}
        {...props}
      >
        {children}
      </DialogPrimitive.Content>
    </DialogPortal>
  );
}

export { Dialog, DialogTrigger, DialogContent };
```

### Cert Health Badge Logic
```typescript
// Compute badge variant from days remaining
function certHealthBadge(daysRemaining: number | null): { label: string; variant: 'green' | 'yellow' | 'red' | 'neutral' } {
  if (daysRemaining === null) return { label: 'No cert', variant: 'neutral' };
  if (daysRemaining > 60) return { label: `${daysRemaining}d`, variant: 'green' };
  if (daysRemaining > 30) return { label: `${daysRemaining}d`, variant: 'yellow' };
  return { label: `${daysRemaining}d`, variant: 'red' };
}
```

### FormData Upload (Frontend)
```typescript
// Credential upload — bypass apiFetch JSON header
async function uploadAppleCredential(tenantId: string, file: File, passphrase: string) {
  const token = getToken();
  const form = new FormData();
  form.append('file', file);
  form.append('passphrase', passphrase);

  const response = await fetch(`/admin/api/tenants/${tenantId}/credentials`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token ?? ''}` },
    // No Content-Type — browser sets multipart boundary automatically
    body: form,
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({})) as { error?: { message?: string } };
    throw new Error(body.error?.message ?? 'Upload failed');
  }
  return response.json();
}
```

## State of the Art

| Old Approach | Current Approach | Impact |
|--------------|------------------|--------|
| Manual credential status management | activatePendingCredential() with pending→active→previous lifecycle | Well-defined transition states already implemented |
| Polling with setInterval | TanStack Query `refetchInterval` | Handles tab visibility, unmount cleanup, error backoff automatically |
| File route `tenants.tsx` placeholder | Replace with full page | No migration needed; just replace file contents |

## Open Questions

1. **key_last4 for API key masking**
   - What we know: Schema has `keyPrefix` (first ~6 chars), but CONTEXT.md shows `***ef12` suffix
   - What's unclear: Should a migration add `key_last4 text` to `api_keys`, or simplify display to `prefix***`?
   - Recommendation: Add `key_last4` column in a migration. Store last 4 chars of raw key at creation. This is low-risk (non-nullable with default empty string for existing keys, or nullable). The CONTEXT.md masking format is explicit.

2. **Credential deactivation status transition**
   - What we know: Status enum is `'active' | 'pending' | 'previous'`; no 'inactive' value
   - What's unclear: Should deactivate set status to 'previous'? Or add a new 'inactive' status?
   - Recommendation: Re-use 'previous' for deactivated credentials to avoid a schema migration. The semantic difference is minor for the admin UI's activate/deactivate toggle.

3. **Tenant join with tenantName on jobs list**
   - What we know: `bulkJobs` table has `tenantId` (UUID) but the jobs list needs tenant name
   - What's unclear: Whether to join tenants table in the query or enrich in application code
   - Recommendation: Join `tenants` table in the Drizzle query to get `tenants.name` — single round-trip, efficient with the existing `idx_tenants_slug` index on the tenants table.

## Validation Architecture

> `workflow.nyquist_validation` key is absent from config.json — treated as enabled.

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest (existing, used in Phase 9) |
| Config file | `vitest.config.ts` (root) |
| Quick run command | `npx vitest run src/routes/admin-api/` |
| Full suite command | `npx vitest run` |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| PLAT-01 | GET /admin/api/tenants returns tenants with pass count + cert health | unit | `npx vitest run src/routes/admin-api/tenants.test.ts -t "GET /tenants"` | Wave 0 |
| PLAT-02 | POST /admin/api/tenants creates tenant | unit | `npx vitest run src/routes/admin-api/tenants.test.ts -t "POST /tenants"` | Wave 0 |
| PLAT-03 | PATCH /admin/api/tenants/:id renames tenant | unit | `npx vitest run src/routes/admin-api/tenants.test.ts -t "PATCH /tenants"` | Wave 0 |
| PLAT-04 | DELETE /admin/api/tenants/:id deletes tenant | unit | `npx vitest run src/routes/admin-api/tenants.test.ts -t "DELETE /tenants"` | Wave 0 |
| CRED-01 | POST credentials with apple p12 calls uploadAppleCredential | unit | `npx vitest run src/routes/admin-api/credentials.test.ts -t "apple"` | Wave 0 |
| CRED-02 | POST credentials with google json calls uploadGoogleCredential | unit | `npx vitest run src/routes/admin-api/credentials.test.ts -t "google"` | Wave 0 |
| CRED-03 | PATCH credential activates/deactivates | unit | `npx vitest run src/routes/admin-api/credentials.test.ts -t "activate"` | Wave 0 |
| CRED-04 | Apple cert expiresAt days-remaining in summary response | unit | `npx vitest run src/routes/admin-api/tenants.test.ts -t "cert health"` | Wave 0 |
| KEYS-01 | GET /api-keys returns masked keys | unit | `npx vitest run src/routes/admin-api/api-keys.test.ts -t "GET"` | Wave 0 |
| KEYS-02 | POST /api-keys returns full raw key in response | unit | `npx vitest run src/routes/admin-api/api-keys.test.ts -t "POST"` | Wave 0 |
| KEYS-03 | DELETE /api-keys/:id revokes key | unit | `npx vitest run src/routes/admin-api/api-keys.test.ts -t "DELETE"` | Wave 0 |
| JOBS-01 | GET /admin/api/jobs returns cross-tenant jobs, newest first | unit | `npx vitest run src/routes/admin-api/jobs.test.ts` | Wave 0 |
| JOBS-02 | refetchInterval on jobs query | manual | n/a — verify in browser | n/a |

### Sampling Rate
- **Per task commit:** `npx vitest run src/routes/admin-api/`
- **Per wave merge:** `npx vitest run`
- **Phase gate:** Full suite green before `/gsd:verify-work`

### Wave 0 Gaps
- [ ] `src/routes/admin-api/tenants.test.ts` — covers PLAT-01 through PLAT-04, CRED-04
- [ ] `src/routes/admin-api/credentials.test.ts` — covers CRED-01, CRED-02, CRED-03
- [ ] `src/routes/admin-api/api-keys.test.ts` — covers KEYS-01, KEYS-02, KEYS-03
- [ ] `src/routes/admin-api/jobs.test.ts` — covers JOBS-01
- [ ] Mock pattern: use `vi.mock('../../services/tenant.service.js')` following Phase 9 pattern from `src/routes/admin-api/auth.test.ts`

## Sources

### Primary (HIGH confidence)
- Codebase direct inspection — `src/services/`, `src/routes/admin-api/`, `src/db/schema.ts`, `admin/src/`
- `admin/package.json` — confirmed installed dependencies and versions
- `src/routes/v1/credentials.ts` — multipart pattern verified from source
- `src/plugins/admin-session.ts` — JWT auth guard pattern verified from source

### Secondary (MEDIUM confidence)
- TanStack Router file-based route conventions (`$` prefix for dynamic params) — from project's existing route files (`routeTree.gen.ts` pattern observed)
- Radix UI primitive requirements for shadcn Dialog/Tabs — inferred from shadcn/ui documented patterns; existing components (button, card, input) confirm the hand-craft approach

### Tertiary (LOW confidence)
- None required — all findings backed by codebase inspection

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — all libraries confirmed via package.json inspection
- Architecture: HIGH — patterns confirmed from existing working code
- Pitfalls: HIGH — gap analysis from direct schema + service inspection
- Missing service functions: HIGH — confirmed by grep; no deleteTenant, no deactivateCredential

**Research date:** 2026-03-14
**Valid until:** 2026-04-14 (stable stack; no fast-moving dependencies)
