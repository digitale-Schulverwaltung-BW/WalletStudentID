# WalletStudentID

## What This Is

A multi-tenant backend API server that generates Apple Wallet (.pkpass) and Google Wallet student ID passes. School management systems (SIS) call the CRUD API with student data and a theme reference; the system produces both wallet pass types, returns time-limited download links, and keeps passes alive — triggering updates on student devices when data changes. Each school (tenant) has its own API keys, signing credentials, and themes. Operators can onboard full student cohorts via async bulk operations and receive proactive alerts before Apple certificates expire.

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

### Active (v1.5 — Admin Web UI)

- [ ] React + Vite admin UI served from Fastify at /admin
- [ ] Platform admin login (PLATFORM_ADMIN_KEY) and tenant admin login (tenant API key)
- [ ] Platform admin: full CRUD for tenants, view active pass counts and cert health
- [ ] Platform admin: credential management (Apple p12 + Google SA) and API key management per tenant
- [ ] Platform admin: bulk job monitoring across all tenants
- [ ] Tenant admin: searchable, sortable, paginated pass list with view/delete/reissue actions
- [ ] Tenant admin: pass detail view (student fields, status, timestamps)

### Out of Scope

- Webhook notifications to SIS on lifecycle events — deferred (uncertain benefit; revisit after v1.1)
- Admin web UI themes / live preview — deferred to v2.0 (theme creator)
- Theme editor with live preview — deferred to v2.0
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

## Context

**Current state (v1.1):**
- ~13,819 lines TypeScript, 266 tests green
- Stack: Fastify 5, Drizzle ORM, PostgreSQL, TypeScript
- Apple signing: passkit-generator + node-forge for p12 extraction
- Google signing: direct fetch() calls with JWT from google-auth-library (googleapis client bypassed — ESM/CJS interop issue)
- APNs push: @parse/node-apn with per-tenant Provider lifecycle, bad-token deregistration
- Async queue: pg-boss@12 with p-limit(5) fan-out for bulk operations
- Cert alerting: nodemailer@8 with SMTP fallback to log.warn
- Deployed: Docker container, flexible hosting

**Known issues / tech debt:**
- googleapis client doesn't attach Authorization header in ESM context — workaround: direct fetch() calls
- `insertBulkJob` exported from bulk.service.ts but never called (dead alias for createBulkJob)
- `bulkRoutesPlugin` not fp()-wrapped — relies on registration order in app.ts; safe but fragile
- CERT-02 dedup uses `.some(sent => sent <= threshold)` rather than `.includes(threshold)` — intentional design but deviates from plan spec; suppresses higher thresholds retroactively
- VALIDATION.md files for phases 6-7 in draft state (Nyquist compliance not completed)

## Constraints

- **Apple Wallet**: Requires Apple Developer account with Pass Type ID certificate per issuer
- **Google Wallet**: Requires Google Cloud service account with Google Wallet API access per issuer
- **Deployment**: Docker containers, flexible hosting (self-hosted or cloud)
- **Multi-tenancy**: Strict tenant isolation — each school's data, credentials, and themes must be separate
- **Scope**: v1.1 complete — bulk operations + cert alerting shipped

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

## Current Milestone: v1.5 Admin Web UI

**Goal:** Operational admin web UI embedded in the Fastify server — platform admins manage tenants and credentials, tenant admins manage their passes.

**Target features:**
- React + Vite SPA served at /admin via @fastify/static
- Bearer-token-based login (PLATFORM_ADMIN_KEY = platform admin, tenant API key = tenant admin)
- Platform admin: tenant CRUD, credential management, API key management, cert health, bulk job monitoring
- Tenant admin: searchable/sortable pass list with view, delete, and reissue-download-links actions

---
*Last updated: 2026-03-13 after v1.5 milestone start*
