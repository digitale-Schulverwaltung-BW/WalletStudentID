---
gsd_state_version: 1.0
milestone: v1.5
milestone_name: Admin Web UI
status: executing
stopped_at: "Completed 11-04-PLAN.md: pass detail page"
last_updated: "2026-03-16T14:11:26.674Z"
last_activity: 2026-03-13 — 08-01 admin workspace bootstrap complete
progress:
  total_phases: 4
  completed_phases: 4
  total_plans: 17
  completed_plans: 17
  percent: 35
---

# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-03-13)

**Core value:** When a school management system creates a pass, the student receives working download links for both Apple and Google wallets.
**Current focus:** Phase 8 — Infrastructure Plumbing (v1.5 Admin Web UI)

## Current Position

Phase: 8 of 11 (Infrastructure Plumbing)
Plan: 1 of ? completed in current phase
Status: In Progress
Last activity: 2026-03-13 — 08-01 admin workspace bootstrap complete

Progress: [███████░░░░░░░░░░░░░] 35% (7/11 phases complete across all milestones)

## Accumulated Context

### Decisions

Decisions logged in PROJECT.md Key Decisions table.
Recent decisions affecting v1.5 work:

- [v1.5 roadmap]: INFRA-03 (CSP) and INFRA-04 (Docker) kept in Phase 8 — finding these issues mid-feature doubles fix cost
- [v1.5 roadmap]: Phase 10 and Phase 11 are independent after Phase 9 — can be planned/executed in either order
- [v1.5 research]: Token storage strategy (in-memory vs sessionStorage) must be decided before Phase 9 — affects whether page refresh requires re-login
- [08-01]: modulePreload: { polyfill: false } object form (not boolean) — boolean form is broken in some Vite versions
- [08-01]: assetsInlineLimit: 0 prevents any assets being inlined, ensuring full CSP compliance
- [08-01]: base: '/admin/' so Vite correctly prefixes all asset references for Fastify's /admin prefix routing
- [Phase 08-infrastructure-plumbing]: wildcard:false on @fastify/static prevents SPA from swallowing API routes — INFRA-02 isolation preserved
- [Phase 08-infrastructure-plumbing]: Dockerfile copies src/assets/ to ./assets/ to satisfy wwdr-g4.pem runtime path from dist/server.js
- [Phase 09-admin-authentication]: vi.mock for api-key.service.js used to isolate verifyApiKey in auth route tests without real DB
- [Phase 09-admin-authentication]: adminSessionPlugin registered with prefix in tests to mirror production registration pattern
- [Phase 09-admin-authentication]: adminSessionPlugin uses fp() with URL-prefix filter — plain function inside a prefixed register() scope does not apply hooks to sibling-registered routes
- [Phase 09-admin-authentication]: JWT_ADMIN_SECRET required at startup (minLength: 32) — server fails to start if absent
- [Phase 09-admin-authentication]: shadcn/ui installed manually (component files hand-crafted) rather than via interactive CLI — avoids CI/CD issues with prompts
- [Phase 09-admin-authentication]: Tailwind v4 @theme CSS variables used instead of v3 :root HSL custom properties — v4 does not support @apply with CSS variable tokens
- [Phase 09-admin-authentication]: routeTree.gen.ts committed to git — required for tsc -b to succeed in CI/CD builds without dev server
- [Phase 10-platform-admin-features]: Migration named 0006 (not 0010) to maintain sequential order — existing migrations only go to 0005
- [Phase 10-platform-admin-features]: deactivateCredential is idempotent (no error when credential not found) — matches deleteTenant pattern
- [Phase 10-platform-admin-features]: adminSessionPlugin registered in jobs.test.ts helper to populate request.adminSession from JWT — mirrors production registration pattern
- [Phase 10-platform-admin-features]: vite build runs before tsc -b to regenerate routeTree.gen.ts when adding new file-based routes (chicken-and-egg pattern)
- [Phase 10-platform-admin-features]: POST /api-keys body schema removed entirely — Fastify type:object schema rejects absent body even without required fields; optional name defaults to 'API Key'
- [Phase 11-tenant-admin-features]: Mock DB chain (select/from/where/orderBy/limit/offset) follows exact tenants.test.ts pattern for passes tests
- [Phase 11-tenant-admin-features]: Google reissue-links URL constructed from googleObjectId directly (no JWT signing) to match test contract
- [Phase 11-tenant-admin-features]: voidPass called with 3 args (no config) — test asserts exact 3-arg call signature
- [Phase 11-tenant-admin-features]: Typed prev callback as PassesSearch interface to satisfy noImplicitAny before routeTree.gen.ts regeneration in admin build
- [Phase 11-tenant-admin-features]: Search committed on Enter/blur (not onChange) to avoid per-keystroke URL navigation in passes list page
- [Phase 11-tenant-admin-features]: Ran npx vite build before npm run build to regenerate routeTree.gen.ts (chicken-and-egg pattern)
- [Phase 11-tenant-admin-features]: Reissue Links mutation fires on button click; reissueLinks state set in onSuccess keeps modal data stable

### Pending Todos

None.

### Blockers/Concerns

- [Phase 9]: Token storage decision (in-memory vs sessionStorage) needed before Phase 9 implementation begins
- [Phase 10]: Confirm tenant summary endpoint (cert health + pass count) exists before Phase 10 planning — may require new backend work
- [Phase 10]: Admin DB role bypasses RLS — all admin queries must use explicit WHERE tenant_id from JWT, never from URL param
- [Phase 11]: Verify passes table index structure before list endpoint — keyset pagination may require a migration

## Session Continuity

Last session: 2026-03-16T07:03:17.241Z
Stopped at: Completed 11-04-PLAN.md: pass detail page
Resume file: None
