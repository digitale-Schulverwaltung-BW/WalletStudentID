# Phase 9: Admin Authentication - Research

**Researched:** 2026-03-13
**Domain:** Fastify JWT-based session auth + React SPA route gating (TanStack Router)
**Confidence:** HIGH

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- JWT stored in **sessionStorage** — survives page refresh, cleared when the tab closes
- localStorage is explicitly banned (AUTH-03); sessionStorage is allowed
- On JWT expiry: any 401 from `/admin/api/` triggers a silent redirect to `/admin/login` (no toast)
- Explicit **logout button** clears sessionStorage and redirects to `/admin/login`
- **Single login form** — one key field, no role selector; backend auto-detects role from the key
- Invalid key → **inline form error** below the input field; no toast
- Post-login landing is role-based: platform admin → `/admin/tenants`, tenant admin → `/admin/passes`
- JWT lifetime: **8 hours**, fixed expiry — no sliding window / token refresh
- JWT payload: `{ role, tenant_id, tenant_slug, exp }` where `role` is `"platform_admin"` | `"tenant_admin"`
- Login endpoint: **`POST /admin/api/auth/login`** — body `{ key: string }`, response `{ token, role, tenant_id, tenant_slug }`
- Returns 401 for any invalid/unrecognized key (no role disclosure)
- JWT validation: **global `onRequest` hook scoped to the `/admin/api/` prefix plugin** — mirrors tenantAuth pattern
- JWT signing secret: **`JWT_ADMIN_SECRET`** — dedicated env var, required at startup
- `JWT_ADMIN_SECRET` is independent from `PLATFORM_ADMIN_KEY` so either can be rotated without invalidating the other

### Claude's Discretion
- Exact login form visual design (shadcn/ui components, layout, label text)
- TanStack Router configuration for role-gated routes (guards, redirect logic)
- Whether to show a loading spinner on the login button during the API call
- JWT library choice for signing/verifying (jsonwebtoken is already in the project)

### Deferred Ideas (OUT OF SCOPE)
- None — discussion stayed within phase scope
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| AUTH-01 | Platform admin can log in with `PLATFORM_ADMIN_KEY` and receive a role-scoped session JWT | Backend: `timingSafeEqual` comparison + `jwt.sign()` with role=platform_admin; verified against existing admin-auth.ts pattern |
| AUTH-02 | Tenant admin can log in with a tenant API key and receive a role-scoped session JWT | Backend: reuse `verifyApiKey()` from api-key.service.ts which handles LRU cache + Argon2 |
| AUTH-03 | Raw API key exchanged for session JWT — raw key never stored in browser memory or storage | Frontend: POST key → receive token → store only token in sessionStorage; key never written anywhere |
| AUTH-04 | Unauthenticated requests to `/admin/api/` return 401 | Backend: `onRequest` hook on the `/admin/api/` prefix plugin, exact mirror of tenantAuth plugin |
| AUTH-05 | Session role gates which screens are accessible after login | Frontend: TanStack Router `beforeLoad` guard reads decoded JWT role from sessionStorage, redirects if mismatch |
</phase_requirements>

---

## Summary

Phase 9 splits into two clean halves: a Fastify backend plugin that issues and validates JWTs for the `/admin/api/` namespace, and a React SPA that installs TanStack Router with role-gated route guards and a login form.

The backend half is straightforward: a new `adminSessionPlugin` registered at the `/admin/api/` prefix (before the SPA plugin) adds an `onRequest` hook that verifies the `Authorization: Bearer <jwt>` header using `jsonwebtoken.verify()` and the `JWT_ADMIN_SECRET` env var. The login sub-route (`POST /admin/api/auth/login`) is explicitly excluded from that hook. The existing `verifyApiKey()` function handles tenant key validation without any changes. The existing `adminAuthPlugin` (which guards `/v1/` routes by raw PLATFORM_ADMIN_KEY) is unaffected and should remain registered.

The frontend half requires installing TanStack Router v1 into the `admin/` workspace, replacing the current placeholder `App.tsx` with a router tree, and building three leaf routes: the login form, the platform-admin view (initially an empty shell at `/admin/tenants`), and the tenant-admin view (initially an empty shell at `/admin/passes`). TanStack Router's `beforeLoad` mechanism is the correct place to implement role guards — it runs synchronously before rendering, can read sessionStorage, and can throw a redirect, satisfying AUTH-05 without any extra library.

**Primary recommendation:** Use `jsonwebtoken` 9.x (already installed, v9.0.3) for both sign and verify. Use TanStack Router v1 with file-based routing in `admin/src/routes/`. Install shadcn/ui via CLI for consistent component styling.

---

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| jsonwebtoken | 9.0.3 (installed) | Sign + verify session JWTs | Already in project; used for Google Wallet JWTs |
| @tanstack/react-router | ^1.x | SPA routing + route guards | Locked decision; type-safe, supports beforeLoad guards |
| fastify-plugin (fp) | already installed | Encapsulate admin session plugin | Same pattern as tenantAuth + adminAuthPlugin |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| shadcn/ui | CLI install (latest) | Login form components | Discretion area — provides Input, Button, Form with accessible markup |
| @tanstack/react-query | ^5.x | HTTP requests + loading/error state | Needed for the login mutation and for future admin API calls |
| tailwindcss | ^3.x or ^4.x | Utility CSS (shadcn/ui peer dep) | Required peer dependency for shadcn/ui |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| TanStack Router | React Router v7 | User locked TanStack Router — not an alternative |
| TanStack Query for fetch | Native fetch + useState | TanStack Query provides automatic error/loading states needed across all future admin routes |
| shadcn/ui | Headless UI + custom styles | shadcn/ui is faster to install and already fits the discretion area |

**Installation (admin/ workspace):**
```bash
cd admin
npm install @tanstack/react-router @tanstack/react-query
npx shadcn@latest init
npm install -D tailwindcss @tailwindcss/vite
```

---

## Architecture Patterns

### Recommended Project Structure

**Backend (src/):**
```
src/
├── plugins/
│   ├── admin-auth.ts          # existing — guards /v1/ by raw key, unchanged
│   └── admin-session.ts       # NEW — scoped plugin for /admin/api/ JWT validation
├── routes/
│   └── admin-api/
│       └── auth.ts            # NEW — POST /admin/api/auth/login
```

**Frontend (admin/src/):**
```
admin/src/
├── routes/
│   ├── __root.tsx             # root layout, router outlet
│   ├── index.tsx              # redirect → /admin/login
│   ├── login.tsx              # login form route
│   ├── _platform/             # layout route: platform_admin role guard
│   │   ├── _platform.tsx      # beforeLoad checks role=platform_admin
│   │   └── tenants.tsx        # /admin/tenants shell (Phase 10 fills this)
│   └── _tenant/               # layout route: tenant_admin role guard
│       ├── _tenant.tsx        # beforeLoad checks role=tenant_admin
│       └── passes.tsx         # /admin/passes shell (Phase 11 fills this)
├── lib/
│   ├── auth.ts                # getToken(), clearToken(), parseToken() helpers
│   └── api-client.ts          # fetch wrapper that injects Authorization header
├── main.tsx                   # mounts RouterProvider + QueryClientProvider
└── App.tsx                    # replaced by RouterProvider
```

### Pattern 1: Fastify Scoped Plugin for JWT Validation

**What:** Register a new Fastify plugin at the `/admin/api` prefix. The plugin adds an `onRequest` hook that verifies the JWT on every request except `/admin/api/auth/login`. Mirrors `tenantAuth` exactly.

**When to use:** Any time a route namespace needs uniform auth enforcement without per-route decoration.

**Example:**
```typescript
// src/plugins/admin-session.ts
import fp from 'fastify-plugin';
import type { FastifyInstance } from 'fastify';
import jwt from 'jsonwebtoken';

export interface AdminSession {
  role: 'platform_admin' | 'tenant_admin';
  tenant_id: string | null;
  tenant_slug: string | null;
}

declare module 'fastify' {
  interface FastifyRequest {
    adminSession?: AdminSession;
  }
}

async function adminSessionPlugin(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('onRequest', async (request, reply) => {
    // Login route is publicly accessible
    if (request.url === '/admin/api/auth/login') return;

    const authHeader = request.headers['authorization'];
    if (!authHeader?.startsWith('Bearer ')) {
      return reply.code(401).send({ error: { code: 'MISSING_TOKEN', message: 'Authentication required' } });
    }

    const token = authHeader.slice('Bearer '.length);
    try {
      const payload = jwt.verify(token, fastify.config.JWT_ADMIN_SECRET) as AdminSession & { exp: number };
      request.adminSession = { role: payload.role, tenant_id: payload.tenant_id, tenant_slug: payload.tenant_slug };
    } catch {
      return reply.code(401).send({ error: { code: 'INVALID_TOKEN', message: 'Authentication required' } });
    }
  });
}

export const adminSessionPlugin = fp(adminSessionPluginFn, {
  name: 'admin-session',
  dependencies: ['@fastify/env'],
});
```

**Registration in app.ts:**
```typescript
// Register adminSessionPlugin BEFORE adminSpaPlugin, scoped to /admin/api prefix
await fastify.register(adminSessionPlugin, { prefix: '/admin/api' });
// Then register auth route under same prefix
await fastify.register(adminAuthRoutes, { prefix: '/admin/api' });
```

### Pattern 2: Login Route Implementation

**What:** `POST /admin/api/auth/login` — accepts `{ key: string }`, auto-detects role, returns JWT.

**Example:**
```typescript
// src/routes/admin-api/auth.ts
import { timingSafeEqual } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { verifyApiKey } from '../../services/api-key.service.js';

fastify.post('/auth/login', {
  schema: {
    body: { type: 'object', required: ['key'], properties: { key: { type: 'string', minLength: 1 } } },
  },
}, async (request, reply) => {
  const { key } = request.body as { key: string };

  // Try platform admin key first (constant-time compare)
  const expectedBuf = Buffer.from(fastify.config.PLATFORM_ADMIN_KEY, 'utf8');
  const providedBuf = Buffer.from(key, 'utf8');
  const isPlatformAdmin =
    providedBuf.length === expectedBuf.length && timingSafeEqual(providedBuf, expectedBuf);

  if (isPlatformAdmin) {
    const token = jwt.sign(
      { role: 'platform_admin', tenant_id: null, tenant_slug: null },
      fastify.config.JWT_ADMIN_SECRET,
      { expiresIn: '8h' },
    );
    return reply.code(200).send({ token, role: 'platform_admin', tenant_id: null, tenant_slug: null });
  }

  // Try tenant API key
  let tenant: TenantIdentity | null = null;
  try {
    tenant = await verifyApiKey(fastify.db, key);
  } catch {
    // ForbiddenError (inactive tenant) → same 401 response (no information disclosure)
  }

  if (tenant) {
    const token = jwt.sign(
      { role: 'tenant_admin', tenant_id: tenant.tenantId, tenant_slug: tenant.tenantSlug },
      fastify.config.JWT_ADMIN_SECRET,
      { expiresIn: '8h' },
    );
    return reply.code(200).send({ token, role: 'tenant_admin', tenant_id: tenant.tenantId, tenant_slug: tenant.tenantSlug });
  }

  // Neither matched — identical 401, no role disclosure
  return reply.code(401).send({ error: { code: 'INVALID_KEY', message: 'Invalid key' } });
});
```

### Pattern 3: TanStack Router Role Guard

**What:** Layout route with `beforeLoad` that reads the JWT from sessionStorage and redirects if the role doesn't match.

**Example:**
```typescript
// admin/src/routes/_platform/_platform.tsx
import { createFileRoute, redirect } from '@tanstack/react-router';
import { getToken, parseToken } from '../../lib/auth';

export const Route = createFileRoute('/_platform')({
  beforeLoad: () => {
    const token = getToken();
    if (!token) throw redirect({ to: '/login' });
    const payload = parseToken(token);
    if (!payload || payload.role !== 'platform_admin') {
      throw redirect({ to: '/passes' }); // tenant admin fallback (AUTH-05)
    }
  },
  component: Outlet,
});
```

### Pattern 4: Auth Token Helpers

**What:** Thin sessionStorage wrapper so token logic is in one place.

**Example:**
```typescript
// admin/src/lib/auth.ts
const TOKEN_KEY = 'admin_jwt';

export function getToken(): string | null {
  return sessionStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string): void {
  sessionStorage.setItem(TOKEN_KEY, token);
}

export function clearToken(): void {
  sessionStorage.removeItem(TOKEN_KEY);
}

export interface TokenPayload {
  role: 'platform_admin' | 'tenant_admin';
  tenant_id: string | null;
  tenant_slug: string | null;
  exp: number;
}

export function parseToken(token: string): TokenPayload | null {
  try {
    // Decode without verifying — verification is done on the server.
    // Client only needs the payload for routing decisions.
    const [, payloadB64] = token.split('.');
    return JSON.parse(atob(payloadB64)) as TokenPayload;
  } catch {
    return null;
  }
}
```

### Anti-Patterns to Avoid

- **Storing raw key in any browser state:** The key must be sent to the login endpoint and then discarded. Only the returned `token` goes into sessionStorage. Never write the key to state, refs, or storage.
- **Verifying JWT on the client:** `parseToken()` uses `atob()` decode only. The server verifies the signature. Client-side "verification" against a secret is meaningless and would require exposing the secret.
- **Using `jsonwebtoken.verify()` synchronously without try/catch:** `verify()` throws on expiry, bad signature, and malformed tokens. Always wrap in try/catch in the Fastify hook.
- **Registering adminSessionPlugin globally (fp with encapsulate:false):** Must be scoped to the `/admin/api/` prefix plugin, not added as a global hook. The existing `adminAuthPlugin` is global but checks URL prefix manually — the new plugin should use proper scoping instead.
- **Mixing the admin session plugin registration with the SPA plugin:** The SPA plugin handles all `GET /admin/*` requests via catch-all static serving. The API plugin must be registered before it so Fastify's route matching prefers specific routes over the catch-all.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| JWT sign + verify | Custom HMAC token system | `jsonwebtoken` (already installed) | Handles exp, iat, alg, signature — edge cases in token parsing are non-trivial |
| Role-gated route rendering | Custom auth context + `if` checks in every component | TanStack Router `beforeLoad` guard on layout routes | Single enforcement point; guards run before component render, not inside it |
| Form state + validation | Raw `useState` per field | React Hook Form or shadcn/ui Form (built on RHF) | Handles blur/submit validation, error display, accessibility attributes |
| API fetch with auth header | Repeat `Authorization` header logic per call | Centralized `api-client.ts` wrapper | Consistent error handling + 401 interception for silent redirect |

**Key insight:** All three hard problems (JWT, routing, forms) have well-understood solutions already present in the project or trivially installable. The value of this phase is correct wiring, not novel code.

---

## Common Pitfalls

### Pitfall 1: `jwt.verify()` throws synchronously on clock skew / expiry

**What goes wrong:** The Fastify `onRequest` hook calls `jwt.verify()` and the token has a 1-second clock drift or just expired. An uncaught `TokenExpiredError` reaches Fastify's default error handler and returns a 500 instead of 401.

**Why it happens:** `jsonwebtoken.verify()` throws `JsonWebTokenError` for bad signatures, `TokenExpiredError` for exp violations, and `NotBeforeError` for nbf violations — all of these should map to 401.

**How to avoid:** Wrap `jwt.verify()` in try/catch and treat ALL exceptions as 401. Do not inspect the error subtype in the auth hook.

**Warning signs:** Any 500 response from `/admin/api/` that doesn't correspond to a known server error.

### Pitfall 2: TanStack Router `beforeLoad` redirect loop

**What goes wrong:** The login route is inside a layout that also has a `beforeLoad` guard. The guard redirects to `/login`, which triggers the guard again, causing an infinite loop.

**Why it happens:** The layout route's guard fires for ALL child routes including `/login` itself.

**How to avoid:** The login route must be a sibling of the guarded layout routes, not nested inside them. In file-based routing: `routes/login.tsx` (ungated) vs `routes/_platform/tenants.tsx` (inside `_platform` layout with guard).

### Pitfall 3: `timingSafeEqual` with different-length buffers

**What goes wrong:** `timingSafeEqual()` throws a `RangeError` if buffers have different lengths — it does not return `false`.

**Why it happens:** Node.js `crypto.timingSafeEqual` requires equal-length buffers as a precondition.

**How to avoid:** Check `providedBuf.length === expectedBuf.length` before calling `timingSafeEqual`. The existing `adminAuthPlugin` in `admin-auth.ts` already demonstrates this pattern correctly — copy it exactly.

**Warning signs:** Unhandled `RangeError: Buffer sizes must be equal` in server logs when an invalid key of unexpected length is submitted.

### Pitfall 4: SPA 404 intercepts `/admin/api/` requests in dev mode

**What goes wrong:** During development, Vite dev server proxies all requests. The SPA's catch-all serves HTML for `/admin/api/auth/login`, so the fetch returns HTML instead of JSON.

**Why it happens:** Vite's dev server serves the SPA for unmatched routes unless a proxy is configured.

**How to avoid:** Add a `server.proxy` entry in `admin/vite.config.ts` to forward `/admin/api/` requests to the Fastify server (default port 3000). This is development-only wiring.

```typescript
// admin/vite.config.ts — dev proxy addition
server: {
  proxy: {
    '/admin/api': 'http://localhost:3000',
  },
},
```

**Warning signs:** Login returns a 200 with `text/html` content type during development.

### Pitfall 5: `fastify-plugin` (fp) removes Fastify encapsulation scope

**What goes wrong:** Wrapping the admin session plugin with `fp()` makes it non-encapsulated, meaning its `addHook` fires globally for ALL routes, not just `/admin/api/`.

**Why it happens:** `fp()` is designed for shared plugins (database, config) that need to be visible across the whole server. It removes the encapsulation boundary.

**How to avoid:** The admin session plugin should NOT be wrapped with `fp()`. Register it as a plain async function so Fastify's encapsulation keeps its hooks scoped to the prefix it's registered under.

```typescript
// WRONG — fp() makes hooks global
export const adminSessionPlugin = fp(adminSessionPluginFn);

// CORRECT — plain async function, hooks stay scoped
export async function adminSessionPlugin(fastify: FastifyInstance) { ... }
```

**Warning signs:** Routes outside `/admin/api/` start returning 401 unexpectedly.

---

## Code Examples

### jsonwebtoken 9.x sign and verify patterns

```typescript
// Source: jsonwebtoken 9.0.3 (installed in project)

// Sign
const token = jwt.sign(
  { role: 'tenant_admin', tenant_id: '...', tenant_slug: '...' },
  secret,
  { expiresIn: '8h' },
);
// Returns: string

// Verify (always wrap — throws on expiry/bad sig)
try {
  const payload = jwt.verify(token, secret) as AdminSession;
  // payload.exp is the Unix timestamp
} catch (err) {
  // JsonWebTokenError | TokenExpiredError | NotBeforeError
  // All should map to 401
}
```

### TanStack Router file-based routing bootstrap (admin/src/main.tsx)

```typescript
// Source: TanStack Router v1 official docs — https://tanstack.com/router/latest/docs/framework/react/guide/file-based-routing
import { RouterProvider, createRouter } from '@tanstack/react-router';
import { routeTree } from './routeTree.gen'; // auto-generated by @tanstack/router-vite-plugin

const router = createRouter({ routeTree });

createRoot(document.getElementById('root')!).render(
  <RouterProvider router={router} />
);
```

**Vite plugin for auto route generation:**
```typescript
// admin/vite.config.ts addition
import { TanStackRouterVite } from '@tanstack/router-plugin/vite';

plugins: [TanStackRouterVite(), react()],
```

### 401 Intercept in API Client

```typescript
// admin/src/lib/api-client.ts
import { getToken, clearToken } from './auth';

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getToken();
  const response = await fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init?.headers,
    },
  });

  if (response.status === 401) {
    clearToken();
    window.location.href = '/admin/login';
    throw new Error('Session expired');
  }

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error((body as { error?: { message?: string } }).error?.message ?? 'Request failed');
  }

  return response.json() as Promise<T>;
}
```

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| React Router v5/v6 for SPAs | TanStack Router v1 (type-safe, file-based) | 2023-2024 | User has locked TanStack Router — research confirms it is the right choice |
| JWT stored in memory only | sessionStorage (decision: persists refresh, cleared on tab close) | Locked in CONTEXT.md | Avoids re-login on refresh while preventing persistent XSS exfiltration |
| Manual route guards with `useEffect` + redirect | `beforeLoad` in TanStack Router layout routes | TanStack Router v1 | Guards run synchronously before render; no flash of protected content |

**Deprecated/outdated:**
- Global `adminAuthPlugin` raw-key pattern: the existing plugin in `admin-auth.ts` guards `/v1/` routes by raw `PLATFORM_ADMIN_KEY`. Phase 9 introduces a parallel JWT-based system for `/admin/api/`. The two systems coexist — the raw-key guard on `/v1/` is NOT removed in this phase.

---

## Open Questions

1. **Vite dev proxy configuration compatibility with existing CSP**
   - What we know: Phase 8 set `assetsInlineLimit: 0` and no inline scripts. CSP is set by `@fastify/helmet` on the server.
   - What's unclear: In dev mode, Vite serves the SPA. The proxy forwards `/admin/api/` to Fastify, but the CSP headers only exist in production. Dev mode has no CSP concerns.
   - Recommendation: Add the proxy config. No CSP impact in dev.

2. **Whether `@tanstack/router-plugin` vite plugin conflicts with existing `@vitejs/plugin-react`**
   - What we know: Both are standard and designed to coexist — TanStack Router docs show them used together.
   - What's unclear: Nothing material — LOW risk.
   - Recommendation: Register TanStackRouterVite() before react() in the plugins array.

3. **shadcn/ui Tailwind v3 vs v4 in admin workspace**
   - What we know: shadcn/ui CLI (2026) supports Tailwind v4. The admin workspace has no existing Tailwind. Tailwind v4 uses `@tailwind` directives differently from v3.
   - What's unclear: Whether the shadcn/ui CLI auto-detects Vite and configures v4 correctly.
   - Recommendation: Run `npx shadcn@latest init` and follow its prompts — the CLI handles the Tailwind version detection. Accept whatever version it installs.

---

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest 4.x |
| Config file | vitest.config.ts (root workspace) |
| Quick run command | `vitest run src/routes/admin-api` |
| Full suite command | `vitest run` |

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| AUTH-01 | POST /admin/api/auth/login with valid PLATFORM_ADMIN_KEY returns 200 + JWT | unit | `vitest run src/routes/admin-api/auth.test.ts` | Wave 0 |
| AUTH-02 | POST /admin/api/auth/login with valid tenant API key returns 200 + JWT | unit | `vitest run src/routes/admin-api/auth.test.ts` | Wave 0 |
| AUTH-03 | Login endpoint returns `token` field; raw key not in response body | unit | `vitest run src/routes/admin-api/auth.test.ts` | Wave 0 |
| AUTH-04 | GET /admin/api/anything without token returns 401 | unit | `vitest run src/plugins/admin-session.test.ts` | Wave 0 |
| AUTH-04 | POST /admin/api/auth/login excluded from auth hook (no 401 on login) | unit | `vitest run src/plugins/admin-session.test.ts` | Wave 0 |
| AUTH-05 | Platform admin JWT role gates /admin/tenants; tenant JWT redirected to /admin/passes | manual | n/a — frontend routing guard, no Vitest coverage needed | manual-only |

**AUTH-05 is manual-only** because TanStack Router `beforeLoad` guards run in the browser. They depend on `sessionStorage` and `window.location`, which are not available in Vitest's jsdom without substantial setup complexity that exceeds the value. The behavior is simple enough to verify manually: log in as each role and confirm the landing URL.

### Sampling Rate
- **Per task commit:** `vitest run src/routes/admin-api/auth.test.ts`
- **Per wave merge:** `vitest run`
- **Phase gate:** Full suite green before `/gsd:verify-work`

### Wave 0 Gaps
- [ ] `src/routes/admin-api/auth.test.ts` — covers AUTH-01, AUTH-02, AUTH-03
- [ ] `src/plugins/admin-session.test.ts` — covers AUTH-04 (hook excludes login, rejects missing/invalid JWT)

*(Test infrastructure already exists: Vitest 4.x, existing tests in `src/routes/admin/device-logs.test.ts` demonstrate the Fastify.inject + mock-db pattern to follow)*

---

## Sources

### Primary (HIGH confidence)
- jsonwebtoken 9.0.3 — installed in project; `node_modules/jsonwebtoken/package.json` verified version
- `src/plugins/tenant-auth.ts` — existing onRequest hook scoped pattern, authoritative project source
- `src/plugins/admin-auth.ts` — existing timingSafeEqual pattern for PLATFORM_ADMIN_KEY
- `src/services/api-key.service.ts` — `verifyApiKey()` signature and return type confirmed by direct read
- `src/config.ts` — confirmed PLATFORM_ADMIN_KEY is in schema; JWT_ADMIN_SECRET not yet present

### Secondary (MEDIUM confidence)
- TanStack Router v1 file-based routing — official docs at https://tanstack.com/router/latest/docs/framework/react/guide/file-based-routing; `beforeLoad` guard pattern from official examples
- shadcn/ui init process — https://ui.shadcn.com/docs/installation/vite

### Tertiary (LOW confidence)
- Tailwind v4 compatibility with shadcn/ui CLI — not directly verified; based on shadcn/ui changelog awareness. The CLI is the reliable authority; running it resolves this.

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — jsonwebtoken installed and version-pinned; TanStack Router locked by user decision
- Architecture: HIGH — backend patterns derived directly from existing tenant-auth.ts and admin-auth.ts; frontend patterns from TanStack Router official docs
- Pitfalls: HIGH — timingSafeEqual length check and fp() scoping issues confirmed from existing project code; jwt.verify() exception handling is documented behavior

**Research date:** 2026-03-13
**Valid until:** 2026-04-13 (stable libraries, 30-day window)
