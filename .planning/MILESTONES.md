# Milestones

## v2.0 Get Visual (Shipped: 2026-03-18)

**Phases completed:** 4 phases (12-15), 10 plans
**Timeline:** 2026-03-17 → 2026-03-18 (2 days)
**Code:** ~23,200 lines TypeScript | ~320+ tests green

**Key accomplishments:**
- Apple/Google pass preview renderers ported to admin frontend as pure functions with Vitest test infrastructure; `PassPreviewWidget` with platform tabs and Apple front/back face toggle
- `ImageSlot` component centralizing broken/empty image rendering reused across all three pass card components
- Admin theme CRUD API (`GET/POST/PATCH/DELETE /admin/api/themes`, `POST /themes/:id/default`) with full TDD test suite
- CodeMirror 6 JSON editor with live preview, save/discard dot badge, `useBlocker` navigation guard, and Sonner toast notifications — replacing raw JSON file editing
- Editable pass detail page: all 9 student fields inline with amber dirty rings, Save+Push dialog triggering `PATCH /admin/api/passes/:id` + APNs/Google push
- `ThemeFormEditor`: position dropdowns with sec+aux combined cap, color pickers with hex validation, image URL inputs with thumbnail preview; JSON|Form tab toggle with bidirectional state sync

**Tech debt resolved:** Pre-existing `null` vs `string | undefined` TS error in `themes.test.ts`; INT-01 type divergence documented; INT-02 PATCH body cast replaced with JSON schema validation; 3 stale-state bugs fixed (JsonEditor lint, ImageUrlRow, ImageSlot)

**Archive:** .planning/milestones/v2.0-ROADMAP.md | .planning/milestones/v2.0-REQUIREMENTS.md

---

## v1.5 Admin Web UI (Shipped: 2026-03-16)

**Phases completed:** 4 phases (8-11), 17 plans
**Timeline:** 2026-03-13 → 2026-03-16 (3 days, 76 commits)
**Code:** ~19,063 lines TypeScript | 320+ tests green

**Key accomplishments:**
- React 19 + Vite 6 SPA wired into Fastify at `/admin` — CSP-safe (no inline scripts), Docker multi-stage build, API namespace strictly isolated via `adminSpaPlugin` registered last
- JWT-based admin auth: platform admin via `PLATFORM_ADMIN_KEY`, tenant admin via tenant API key; raw key exchanged for 8h session JWT at login; sessionStorage only, never localStorage
- Platform admin: full tenant CRUD with active pass count + cert health badges; Apple p12 + Google SA credential upload/toggle; API key lifecycle (create with one-time reveal, revoke)
- Platform admin: cross-tenant bulk job monitoring with 5-second TanStack Query polling; GET /admin/api/jobs with leftJoin tenants + limit 50 + desc order
- Tenant admin: searchable/sortable/paginated pass list with full URL state sync (5 params: page, sort, dir, status, q); TanStack Router validateSearch pattern
- Tenant admin: pass detail page with student fields, Apple/Google status badges, timestamps; delete with confirmation + reissue-links modal with clipboard copy

**Tech debt:** WWDR cert Docker path unverified without daemon; adminSessionPlugin fp() URL-guard deviation; Phase 10 plan SUMMARYs lack requirements-completed frontmatter; Nyquist VALIDATION.md files not completed

**Archive:** .planning/milestones/v1.5-ROADMAP.md | .planning/milestones/v1.5-REQUIREMENTS.md

---

## v1.1 Bulk Operations + Cert Alerting (Shipped: 2026-03-11)

**Phases completed:** 2 phases (6-7), 11 plans
**Timeline:** 2026-03-03 → 2026-03-10 (7 days, ~43 commits)
**Code:** ~13,819 lines TypeScript | 266 tests green

**Key accomplishments:**
- Async bulk pass operations: POST/PATCH/DELETE /v1/passes/bulk return 202 with jobId; pg-boss queue fans out to existing createPass/updatePass/voidPass with p-limit(5) concurrency
- Per-item partial failure isolation: one failed student record does not abort the bulk job — each item processed independently with typed { code, message, retryable } error shape
- Tenant-isolated job status polling: GET /v1/jobs/:jobId returns per-item results; PostgreSQL RLS enforces cross-tenant 404 on bulk_jobs table
- Daily bulk job cleanup cron: node-cron deletes bulk_jobs older than 24 hours at 04:00 AM
- Apple p12 certificate expiration alerting: checkCertificates() scans all active Apple credentials across all tenants, fires SMTP email at 60/30/7 day thresholds with per-threshold deduplication via metadata
- SMTP-optional design: createTransporter returns null when SMTP env vars absent; alerts fall back to log.warn without crashing
- GET /v1/credentials/status: single authenticated API call returns daysRemaining and alertsSent for all tenant Apple credentials

**Tech debt:** dead insertBulkJob export; bulkRoutesPlugin lacks fp() wrapper; SUMMARY.md files lack one_liner frontmatter; Nyquist VALIDATION.md files not completed

**Archive:** .planning/milestones/v1.1-ROADMAP.md | .planning/milestones/v1.1-REQUIREMENTS.md

---

## v1.0 MVP (Shipped: 2026-03-07)

**Phases completed:** 5 phases, 19 plans
**Timeline:** 2026-03-03 → 2026-03-06 (4 days)
**Code:** ~11,800 lines TypeScript | 145 files | 258 tests green

**Key accomplishments:**
- Multi-tenant Fastify API with PostgreSQL RLS, AES-256-GCM credential encryption, Argon2 API key auth
- Abstract dual-platform theme system: JSON field mapping translates to both Apple pass.json and Google PassObject
- Apple .pkpass generation with PKCS#7 signing (passkit-generator + node-forge p12 extraction)
- Google Wallet pass generation via direct REST API with JWT save links (bypassing googleapis client — ESM/CJS interop workaround)
- Full Apple PassKit Web Service: 5 endpoints + APNs push notifications via @parse/node-apn
- Pass lifecycle: PATCH/DELETE with Google Wallet PATCH propagation and APNs fire-and-forget update push
- Google Wallet ECv2SigningOnly callback endpoint for lifecycle events (save/delete)

**Known gaps:** ACALL-01–05, ACALL-08 checkboxes not ticked in REQUIREMENTS.md (all implemented; Phase 4 verified 17/17)

**Archive:** .planning/milestones/v1.0-ROADMAP.md | .planning/milestones/v1.0-REQUIREMENTS.md

---

