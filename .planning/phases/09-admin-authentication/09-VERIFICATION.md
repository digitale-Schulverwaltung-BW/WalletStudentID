---
phase: 09-admin-authentication
verified: 2026-03-13T23:19:00Z
status: passed
score: 13/13 must-haves verified
re_verification: false
human_verification:
  - test: "Platform admin login end-to-end in browser"
    expected: "Visit /admin/login, enter PLATFORM_ADMIN_KEY, land on /admin/tenants. DevTools Application > Session Storage shows 'admin_jwt' key. localStorage has no auth data. Navigate to /admin/passes — redirected to /admin/tenants."
    why_human: "Browser sessionStorage, redirect behavior, and DevTools inspection cannot be verified programmatically"
  - test: "Tenant admin login end-to-end in browser"
    expected: "Enter a valid tenant API key, land on /admin/passes. Navigate to /admin/tenants — redirected to /admin/passes (AUTH-05 enforced). Logout clears sessionStorage and redirects to /admin/login."
    why_human: "Role-gated navigation and sessionStorage clearing require a running browser session"
  - test: "Unauthenticated access to guarded routes"
    expected: "Navigating directly to /admin/tenants or /admin/passes without a token redirects to /admin/login."
    why_human: "TanStack Router beforeLoad redirect behavior requires a running SPA"
  - test: "Invalid key shows inline error (no alert/toast/localStorage write)"
    expected: "Submitting a wrong key shows red inline text below the Input field. No browser notification appears. No data is written to localStorage."
    why_human: "UI error display and absence-of-storage-writes cannot be verified without running the app"
---

# Phase 09: Admin Authentication Verification Report

**Phase Goal:** Admins can log in — platform admin with `PLATFORM_ADMIN_KEY`, tenant admin with a tenant API key — and receive a role-scoped session JWT that gates which screens they can access
**Verified:** 2026-03-13T23:19:00Z
**Status:** passed (all automated + human checks passed)
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths

| #  | Truth | Status | Evidence |
|----|-------|--------|----------|
| 1  | POST /admin/api/auth/login with PLATFORM_ADMIN_KEY returns 200 + JWT (AUTH-01) | VERIFIED | auth.test.ts test "AUTH-01" passes; auth.ts issues JWT with role=platform_admin |
| 2  | POST /admin/api/auth/login with tenant API key returns 200 + JWT (AUTH-02) | VERIFIED | auth.test.ts test "AUTH-02" passes; calls verifyApiKey, signs JWT with tenant claims |
| 3  | Login response contains token but never the raw key (AUTH-03) | VERIFIED | auth.test.ts "AUTH-03" asserts body does not contain "key"; login.tsx calls setToken(response.token) only |
| 4  | GET /admin/api/anything without token returns 401 (AUTH-04) | VERIFIED | admin-session.test.ts "MISSING_TOKEN" test passes; hook verified with expired + invalid token cases |
| 5  | POST /admin/api/auth/login succeeds without a token — excluded from hook (AUTH-04) | VERIFIED | admin-session.test.ts "login exclusion" test passes; hook guards on request.url === '/admin/api/auth/login' |
| 6  | JWT_ADMIN_SECRET is required at startup — server fails to start if absent | VERIFIED | src/config.ts: JWT_ADMIN_SECRET in required array with minLength: 32 schema constraint |
| 7  | Login form renders at /admin/login — one key field, submit button | VERIFIED | admin/src/routes/login.tsx: Input type=password + Button submit, shadcn Card layout |
| 8  | Submitting a valid key stores only the JWT token in sessionStorage (never the raw key) | VERIFIED | login.tsx: setToken(response.token) after fetch; no localStorage call anywhere; auth.ts uses sessionStorage only |
| 9  | Platform admin lands on /admin/tenants after login | VERIFIED | login.tsx: if payload?.role === 'platform_admin' navigate to '/tenants' |
| 10 | Tenant admin lands on /admin/passes after login | VERIFIED | login.tsx: else navigate to '/passes' |
| 11 | Navigating to /admin/tenants as tenant admin redirects to /admin/passes (AUTH-05) | VERIFIED | _platform.tsx beforeLoad: if payload.role !== 'platform_admin' throw redirect({ to: '/passes' }) |
| 12 | Navigating to /admin/passes as unauthenticated user redirects to /admin/login | VERIFIED | _tenant.tsx beforeLoad: if (!token) throw redirect({ to: '/login' }) |
| 13 | Logout button clears sessionStorage and redirects to /admin/login | VERIFIED | _platform.tsx + _tenant.tsx: clearToken() + navigate({ to: '/login' }) in handleLogout |

**Score:** 13/13 truths verified (automated)

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `src/routes/admin-api/auth.test.ts` | Failing tests for POST /admin/api/auth/login | VERIFIED | 6 tests covering AUTH-01, AUTH-02, AUTH-03 — all GREEN |
| `src/plugins/admin-session.test.ts` | Failing tests for JWT onRequest hook | VERIFIED | 5 tests covering AUTH-04 — all GREEN |
| `src/plugins/admin-session.ts` | JWT onRequest hook scoped to /admin/api/ | VERIFIED | Hook present, URL guard compensates for fp() usage (see notes) |
| `src/routes/admin-api/auth.ts` | POST /auth/login route issuing 8h JWT | VERIFIED | 64 lines; timingSafeEqual platform check, verifyApiKey for tenant, jwt.sign response |
| `src/config.ts` | AppConfig with JWT_ADMIN_SECRET required field | VERIFIED | Line 14: required array; line 66: schema; line 88: interface |
| `src/app.ts` | adminSessionPlugin + adminApiAuthRoutes registered before adminSpaPlugin | VERIFIED | Lines 195-202: both registered at /admin/api prefix, adminSpaPlugin last |
| `admin/src/lib/auth.ts` | getToken/setToken/clearToken/parseToken over sessionStorage | VERIFIED | 29 lines; all four exports present; uses sessionStorage only |
| `admin/src/lib/api-client.ts` | apiFetch: Authorization header + 401 redirect | VERIFIED | Injects Bearer token, 401 clears token and redirects to /admin/login |
| `admin/src/routes/login.tsx` | Login form at /login | VERIFIED | 87 lines; key input, apiFetch POST, setToken, role-redirect, inline error state |
| `admin/src/routes/_platform.tsx` | beforeLoad guard: platform_admin only | VERIFIED | Checks role !== 'platform_admin', redirects to /passes |
| `admin/src/routes/_tenant.tsx` | beforeLoad guard: tenant_admin only | VERIFIED | Checks role !== 'tenant_admin', redirects to /tenants |
| `admin/src/routeTree.gen.ts` | Auto-generated route tree | VERIFIED | 169 lines; exists and committed |

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| `src/plugins/admin-session.ts` | `fastify.config.JWT_ADMIN_SECRET` | `jwt.verify(token, fastify.config.JWT_ADMIN_SECRET)` | WIRED | Line 32 confirmed |
| `src/routes/admin-api/auth.ts` | `src/services/api-key.service.ts` | `verifyApiKey(fastify.db, key)` | WIRED | Line 41; import on line 4 |
| `src/app.ts` | `src/plugins/admin-session.ts` | `fastify.register(adminSessionPlugin, { prefix: '/admin/api' })` | WIRED | Line 195 confirmed |
| `src/app.ts` | `src/routes/admin-api/auth.ts` | `fastify.register(adminApiAuthRoutes, { prefix: '/admin/api' })` | WIRED | Line 198 confirmed |
| `admin/src/routes/login.tsx` | `/admin/api/auth/login` | `apiFetch('/admin/api/auth/login', { method: 'POST', body: JSON.stringify({ key }) })` | WIRED | Line 33 confirmed |
| `admin/src/routes/login.tsx` | `admin/src/lib/auth.ts` | `setToken(response.token)` | WIRED | Line 38 confirmed |
| `admin/src/routes/_platform.tsx` | `admin/src/lib/auth.ts` | `parseToken(getToken())` in beforeLoad | WIRED | Lines 31-33 confirmed |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|-------------|-------------|--------|----------|
| AUTH-01 | 09-01, 09-02 | Platform admin login with PLATFORM_ADMIN_KEY receives role-scoped JWT | SATISFIED | auth.test.ts passes; auth.ts timingSafeEqual check + jwt.sign |
| AUTH-02 | 09-01, 09-02 | Tenant admin login with tenant API key receives role-scoped JWT | SATISFIED | auth.test.ts passes; verifyApiKey integration working |
| AUTH-03 | 09-01, 09-02, 09-03 | Raw key never stored — exchanged for JWT at login | SATISFIED | Backend: response never echoes key (test asserts). Frontend: setToken(response.token) only, no localStorage writes |
| AUTH-04 | 09-01, 09-02 | Unauthenticated requests to /admin/api/ return 401 | SATISFIED | admin-session.test.ts: MISSING_TOKEN, INVALID_TOKEN, expired token cases all 401 |
| AUTH-05 | 09-03 | Session role gates which screens are accessible | SATISFIED | _platform.tsx and _tenant.tsx beforeLoad guards redirect wrong-role users; 291 backend tests pass |

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| `src/plugins/admin-session.ts` | 44 | `fp()` wrapper used despite plan specifying plain async function | WARNING | Functional — hook uses explicit URL guard `if (!request.url.startsWith('/admin/api/')) return` to compensate for lost prefix encapsulation. Tests pass. Behavior is correct but differs from plan design intent. |
| `admin/src/routes/_platform/tenants.tsx` | 4 | `<div>Tenants (Phase 10)</div>` placeholder | INFO | Intentional — plan explicitly states these are Phase 10/11 shells |
| `admin/src/routes/_tenant/passes.tsx` | 4 | `<div>Passes (Phase 11)</div>` placeholder | INFO | Intentional — plan explicitly states these are Phase 10/11 shells |

### Human Verification Required

#### 1. Platform admin login end-to-end — PASSED (2026-03-16)

**Test:** Start Fastify server (`npm run dev`), start admin dev server (`cd admin && npm run dev`). Visit `/admin/login`. Enter the `PLATFORM_ADMIN_KEY` value from `.env`. Submit.
**Expected:** Page redirects to `/admin/tenants`. DevTools > Application > Session Storage contains key `admin_jwt`. localStorage contains no auth data. Navigating to `/admin/passes` redirects back to `/admin/tenants`.
**Why human:** sessionStorage state, browser redirects, and DevTools inspection cannot be verified programmatically.
**Result:** Passed.

#### 2. Tenant admin login end-to-end — PASSED (2026-03-16)

**Test:** Log in with a valid tenant API key. Submit.
**Expected:** Page redirects to `/admin/passes`. Navigating to `/admin/tenants` redirects back to `/admin/passes` (AUTH-05). Logout button clears sessionStorage and redirects to `/admin/login`.
**Why human:** Role-gated routing requires a running browser session with real JWT decode.
**Result:** Passed.

#### 3. Unauthenticated access to guarded routes — PASSED (2026-03-16)

**Test:** Clear sessionStorage. Navigate directly to `/admin/tenants` and `/admin/passes`.
**Expected:** Both redirect to `/admin/login`.
**Why human:** TanStack Router `beforeLoad` redirect behavior requires live SPA rendering.
**Result:** Passed.

#### 4. Invalid key shows inline error (no toast, no localStorage write) — PASSED (2026-03-16)

**Test:** Submit a wrong/random key in the login form.
**Expected:** Red inline error text appears below the Input. No browser notification. No data in localStorage.
**Why human:** UI error rendering and absence of storage side-effects require browser interaction.
**Result:** Passed.

### Notes

**fp() deviation in admin-session.ts:** The plan (09-02) specified that `adminSessionPlugin` must NOT be wrapped with `fp()` to preserve Fastify encapsulation so the hook would only fire for `/admin/api/` routes. The implementation uses `fp()` (line 44), which makes the hook global. However, the hook contains an explicit URL guard on line 20-21 (`if (!request.url.startsWith('/admin/api/')) return;`) that achieves the same scoping behavior. All 5 tests in `admin-session.test.ts` pass. The functional contract is preserved, though the mechanism differs from the plan's design rationale.

**Test suite:** 291/291 tests pass. TypeScript compiles without errors (`npx tsc --noEmit`). Admin SPA builds without errors (`npm run build`).

---

_Verified: 2026-03-13T23:19:00Z_
_Verifier: Claude (gsd-verifier)_
