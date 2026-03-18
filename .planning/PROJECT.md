# WalletStudentID

## What This Is

A multi-tenant backend API server with an embedded operational admin UI that generates Apple Wallet (.pkpass) and Google Wallet student ID passes. School management systems (SIS) call the CRUD API with student data and a theme reference; the system produces both wallet pass types, returns time-limited download links, and keeps passes alive — triggering updates on student devices when data changes. Each school (tenant) has its own API keys, signing credentials, and themes. Operators can onboard full student cohorts via async bulk operations, receive proactive alerts before Apple certificates expire, and manage all operational concerns through a Fastify-embedded React admin UI.

## Core Value

When a school management system creates a pass, the student receives working download links for both Apple and Google wallets — this is the single flow that must work end-to-end.

## Requirements

### Validated (v1.0)

- ✓ Multi-tenant CRUD API for wallet student passes (create, read, update, delete) — v1.0
- ✓ API key authentication per school/tenant (Argon2, rotatable, multiple active keys) — v1.0
- ✓ Apple Wallet pass generation (.pkpass) with PKCS#7 signing — v1.0
- ✓ Google Wallet pass generation via direct REST API with JWT save links — v1.0
- ✓ Time-limited download links returned on create (HMAC-signed for Apple, JWT for Google) — v1.0
- ✓ Theme system via JSON files — field mapping, image placement, fonts, colors — v1.0
- ✓ Multiple themes per school (student passes, teacher passes, different school types) — v1.0
- ✓ Per-school Apple certificates and Google service account credentials (encrypted at rest) — v1.0
- ✓ Callback endpoint for Apple device registration and update push notifications — v1.0
- ✓ Callback endpoint for Google Wallet lifecycle events — v1.0
- ✓ Pass update flow — personal data changes, yearly validity extension — v1.0
- ✓ Pass deletion/voiding — marks voided, Apple returns 401 on device fetch, Google set INACTIVE — v1.0
- ✓ Pass status lifecycle tracking (created, link-generated, downloaded, installed, expired, voided) — v1.0
- ✓ PostgreSQL Row-Level Security for strict tenant isolation at database level — v1.0

### Validated (v1.1)

- ✓ Bulk create/update/delete passes in a single API call with async processing — v1.1
- ✓ Certificate expiration alerting at 60/30/7 day thresholds — v1.1

### Validated (v1.5)

- ✓ React + Vite admin UI served from Fastify at /admin (CSP-safe, Docker multi-stage) — v1.5
- ✓ Platform admin login (PLATFORM_ADMIN_KEY) and tenant admin login (tenant API key) with role-scoped session JWTs — v1.5
- ✓ Platform admin: full CRUD for tenants, view active pass counts and cert health badges — v1.5
- ✓ Platform admin: Apple p12 and Google SA credential management per tenant — v1.5
- ✓ Platform admin: API key lifecycle (create with one-time reveal, view masked, revoke) — v1.5
- ✓ Platform admin: cross-tenant bulk job monitoring with 5-second auto-refresh — v1.5
- ✓ Tenant admin: searchable, sortable, paginated pass list with URL-synced state — v1.5
- ✓ Tenant admin: pass detail view (student fields, platform status, timestamps) with delete and reissue-links actions — v1.5

### Validated (v2.0)

- ✓ Live preview widget rendering Apple/Google pass card mockups (tabbed, front/back toggle) — v2.0
- ✓ CodeMirror 6 JSON editor with live preview, save/discard, navigation guard for tenant admin theme editing — v2.0
- ✓ Form-based theme editor (position dropdowns, color pickers, image URL inputs) with live preview — no JSON required — v2.0
- ✓ Tenant admin pass field editing with live preview and push-to-device (APNs + Google Wallet) — v2.0

### Active

<!-- Next milestone: TBD -->

### Out of Scope

- Webhook notifications to SIS on lifecycle events — deferred (uncertain benefit; revisit after v1.1)
- Location/beacon functionality — explicitly not needed (student IDs)
- QR code verification endpoint — system embeds external URL only
- OAuth/JWT authentication — API keys sufficient for service-to-service
- Mobile app — wallet passes are the mobile interface
- NFC/tap — requires special Apple entitlements and merchant terminal infrastructure
- Server-side image processing — images provided in correct dimensions per platform
- Batch validity extension — deferred (subsumed by bulk operations in v1.1)
- BULK-07 Idempotency-Key header on bulk endpoints — deferred (SIS retry prevention; low priority)
- CERT-05 Google service account key age alerting — deferred (service account keys have no cryptographic expiry; needs rotation-age policy approach)
- CERT-06 Daily re-send alerts during 7-day critical window — deferred (nice-to-have; current dedup prevents it)
- CSV export of pass list — deferred to v2+
- Bulk select + bulk delete from admin pass list — UI complexity; existing bulk API covers SIS use case
- Tenant impersonation / login-as-tenant — security surface area; not required operationally
- Dark mode — no UX requirement identified; shadcn/ui supports it trivially if needed

## Context

**Current state (v2.0):**
- ~23,200 lines TypeScript, 320+ tests green
- Stack: Fastify 5, Drizzle ORM, PostgreSQL, TypeScript
- Admin frontend: React 19, Vite 6, TanStack Router v1, TanStack Query, Tailwind v4, shadcn/ui (Radix primitives), CodeMirror 6, react-hook-form
- Apple signing: passkit-generator + node-forge for p12 extraction
- Google signing: direct fetch() calls with JWT from google-auth-library (googleapis client bypassed — ESM/CJS interop issue)
- APNs push: @parse/node-apn with per-tenant Provider lifecycle, bad-token deregistration
- Async queue: pg-boss@12 with p-limit(5) fan-out for bulk operations
- Cert alerting: nodemailer@8 with SMTP fallback to log.warn
- Deployed: Docker container (3-stage multi-stage build), flexible hosting

**Known issues / tech debt:**
- googleapis client doesn't attach Authorization header in ESM context — workaround: direct fetch() calls
- `insertBulkJob` exported from bulk.service.ts but never called (dead alias for createBulkJob)
- `bulkRoutesPlugin` not fp()-wrapped — relies on registration order in app.ts; safe but fragile
- CERT-02 dedup uses `.some(sent => sent <= threshold)` rather than `.includes(threshold)` — intentional design but deviates from plan spec; retroactive suppression may surprise operators
- WWDR cert runtime path in Docker unverified without Docker daemon (tsup path offset issue; Dockerfile workaround in place)
- `adminSessionPlugin` uses fp() with URL-prefix filter instead of plain function — functional, tested, but deviates from plan design intent
- Nyquist VALIDATION.md files for phases 6-11 in draft state (not completed)

## Constraints

- **Apple Wallet**: Requires Apple Developer account with Pass Type ID certificate per issuer
- **Google Wallet**: Requires Google Cloud service account with Google Wallet API access per issuer
- **Deployment**: Docker containers, flexible hosting (self-hosted or cloud)
- **Multi-tenancy**: Strict tenant isolation — each school's data, credentials, and themes must be separate
- **Admin UI**: Embedded in Fastify server — no separate deployment needed; served at /admin

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Per-school credentials (Apple/Google) | Uncertain if licensing allows centralized accounts; per-school is safest | ✓ Working well — credentials encrypted per-tenant |
| API key auth (Argon2) | Service-to-service calls from SIS; simple and sufficient | ✓ Correct choice; dual-hash with LRU cache performs well |
| Theme as JSON config | v1.0 simplicity; themes are predefined, not dynamically created | ✓ Clean abstraction; canonical positions work for both platforms |
| Time-limited download links (HMAC) | Security — passes contain personal data | ✓ Working; Apple links are regenerated on each PATCH |
| TypeScript + Fastify + Drizzle | Wallet SDK ecosystem support; type safety | ✓ Good fit; passkit-generator types solid |
| Bypass googleapis client for Google Wallet | googleapis createAPIRequest doesn't attach Auth header in ESM context | ✓ Direct fetch() is simpler and more reliable |
| passkit-generator props via constructor (not pass.props) | pass.props is a getter returning a clone — mutations discarded | ✓ Fix confirmed working |
| Google Object/Class IDs are deterministic + permanent | Never derived from student identifiers; issuer_id.tenant_id scheme | ✓ Idempotent class creation avoids duplicates |
| pg-boss@12 for bulk queue (not ^10) | Node 24 satisfies >=22.12 requirement of pg-boss@12 | ✓ Works correctly |
| CERT-02 dedup: `.some(sent => sent <= threshold)` | Prevents higher-threshold re-fires if a lower one was already sent | ⚠️ Revisit — deviates from `.includes(threshold)` spec; retroactive suppression may surprise operators |
| bulkRoutesPlugin as bare async function (no fp()) | Consistent with passRoutesPlugin convention in codebase | ⚠️ Revisit — safety relies on registration order; fragile for future refactors |
| Admin UI embedded in Fastify (not separate service) | Operational simplicity — single Docker image, no CORS, no extra deploy | ✓ Works cleanly; adminSpaPlugin registered last preserves API namespace |
| sessionStorage for admin JWT (not localStorage or memory) | Survives page refresh; cleared on tab close; raw key never persisted | ✓ Good balance of UX and security |
| TanStack Router file-based routing | Type-safe URL params + validateSearch; beforeLoad guards for role-gating | ✓ Clean pattern; routeTree.gen.ts must be committed for CI builds |
| shadcn/ui installed manually (hand-crafted component files) | Avoids interactive CLI prompts breaking CI/CD | ✓ Works well; components are plain files that can be edited directly |
| Tailwind v4 CSS-first config (@theme variables) | v4 does not support @apply with CSS variable tokens from v3 | ✓ Required for v4 compatibility |
| adminSessionPlugin uses fp() with URL-prefix filter | Plain function in a prefixed register() scope doesn't apply hooks to sibling routes | ✓ Functional workaround; URL guard achieves same scoping |
| vite build before tsc -b when adding new routes | routeTree.gen.ts is auto-generated by Vite plugin; tsc needs it to compile | ✓ Established pattern for all Phase 10/11 frontend work |
| Preview renderers duplicated into admin/src/lib/preview/ | No server round-trips for live preview; pure functions run client-side | ✓ Correct — preview is instant with no API dependency |
| CodeMirror 6 over Monaco for JSON editor | React 19 compatible; ~10x smaller bundle; sufficient for single-language use | ✓ Works well; Lezer tree used for WebKit-compatible error positioning |
| react-hook-form with useFieldArray for position slots | Native repeater semantics; CombinedSlotEntry.originalIndex preserves field ordering across round-trips | ✓ Clean abstraction; ThemeFormEditor forwardRef exposes getConfig/resetFromConfig |
| Admin theme routes at /admin/api/themes (session JWT) | Thin layer over theme.service.ts; same auth as all admin API routes | ✓ Consistent; no parallel auth scheme needed |
| ThemeFormEditor forwardRef/useImperativeHandle | JSON|Form tab toggle requires parent to call getConfig()/resetFromConfig() imperatively | ✓ Clean cross-tab sync without lifting all state to parent |
| Custom Lezer linter for CodeMirror JSON errors | V8 reports `"at position N"` (numeric); WebKit reports positional text — Lezer tree walk is engine-agnostic | ✓ V8 fast path + Lezer fallback covers all browser environments |

---
*Last updated: 2026-03-18 after v2.0 milestone shipped*
