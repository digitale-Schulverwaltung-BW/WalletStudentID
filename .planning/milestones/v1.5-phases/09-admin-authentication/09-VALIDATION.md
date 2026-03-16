---
phase: 9
slug: admin-authentication
status: complete
nyquist_compliant: true
wave_0_complete: true
created: 2026-03-13
audited: 2026-03-16
---

# Phase 9 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest 4.0.18 |
| **Config file** | vitest.config.ts (root workspace) |
| **Quick run command** | `vitest run src/routes/admin-api` |
| **Full suite command** | `vitest run` |
| **Estimated runtime** | ~10 seconds |

---

## Sampling Rate

- **After every task commit:** Run `vitest run src/routes/admin-api`
- **After every plan wave:** Run `vitest run`
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** 15 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 9-W0-01 | 01 | 0 | AUTH-01, AUTH-02, AUTH-03 | unit | `vitest run src/routes/admin-api/auth.test.ts` | ✅ | ✅ green |
| 9-W0-02 | 01 | 0 | AUTH-04 | unit | `vitest run src/plugins/admin-session.test.ts` | ✅ | ✅ green |
| 9-01-01 | 01 | 1 | AUTH-01, AUTH-02, AUTH-03 | unit | `vitest run src/routes/admin-api/auth.test.ts` | ✅ | ✅ green |
| 9-01-02 | 01 | 1 | AUTH-04 | unit | `vitest run src/plugins/admin-session.test.ts` | ✅ | ✅ green |
| 9-02-01 | 02 | 2 | AUTH-05 | manual | n/a | manual-only | ✅ manual-verified |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [x] `src/routes/admin-api/auth.test.ts` — stubs for AUTH-01, AUTH-02, AUTH-03
- [x] `src/plugins/admin-session.test.ts` — stubs for AUTH-04 (onRequest hook excludes login, rejects missing/invalid JWT)

*Pattern to follow: existing `src/routes/admin/device-logs.test.ts` (Fastify.inject + mock-db)*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Platform admin JWT gates /admin/tenants; tenant JWT redirected to /admin/passes | AUTH-05 | TanStack Router `beforeLoad` guards use sessionStorage + window.location — not available in Vitest jsdom without excessive setup | 1. Log in with PLATFORM_ADMIN_KEY → verify landing URL is /admin/tenants. 2. Log in with tenant API key → verify landing URL is /admin/passes. 3. While logged in as tenant admin, navigate to /admin/tenants → verify redirect to /admin/passes. |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references
- [x] No watch-mode flags
- [x] Feedback latency < 15s
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** complete

---

## Validation Audit 2026-03-16

| Metric | Count |
|--------|-------|
| Gaps found | 0 |
| Resolved | 0 |
| Escalated | 0 |

All 5 requirements (AUTH-01 through AUTH-05) have verification coverage:
- AUTH-01: 1 automated test (platform admin login → 200 + platform_admin role JWT)
- AUTH-02: 1 automated test (tenant admin login → 200 + tenant_admin role JWT)
- AUTH-03: 1 automated test (response body never contains "key" field)
- AUTH-04: 5 automated tests (missing token → 401, invalid token → 401, expired JWT → 401, login exclusion, valid JWT populates session)
- AUTH-05: manual-only (TanStack Router beforeLoad guards in browser)
