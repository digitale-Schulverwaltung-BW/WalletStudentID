# WalletStudentID

## What This Is

A multi-tenant backend API server that generates Apple Wallet (.pkpass) and Google Wallet student ID passes. School management systems (SIS) call the CRUD API with student data and a theme reference; the system produces both wallet pass types, returns time-limited download links, and keeps passes alive — triggering updates on student devices when data changes. Each school (tenant) has its own API keys, signing credentials, and themes.

## Core Value

When a school management system creates a pass, the student receives working download links for both Apple and Google wallets — this is the single flow that must work end-to-end.

## Requirements

### Validated (v1.0)

- [x] Multi-tenant CRUD API for wallet student passes (create, read, update, delete) — v1.0
- [x] API key authentication per school/tenant (Argon2, rotatable, multiple active keys) — v1.0
- [x] Apple Wallet pass generation (.pkpass) with PKCS#7 signing — v1.0
- [x] Google Wallet pass generation via direct REST API with JWT save links — v1.0
- [x] Time-limited download links returned on create (HMAC-signed for Apple, JWT for Google) — v1.0
- [x] Theme system via JSON files — field mapping, image placement, fonts, colors — v1.0
- [x] Multiple themes per school (student passes, teacher passes, different school types) — v1.0
- [x] Per-school Apple certificates and Google service account credentials (encrypted at rest) — v1.0
- [x] Callback endpoint for Apple device registration and update push notifications — v1.0
- [x] Callback endpoint for Google Wallet lifecycle events — v1.0
- [x] Pass update flow — personal data changes, yearly validity extension — v1.0
- [x] Pass deletion/voiding — marks voided, Apple returns 401 on device fetch, Google set INACTIVE — v1.0
- [x] Pass status lifecycle tracking (created, link-generated, downloaded, installed, expired, voided) — v1.0
- [x] PostgreSQL Row-Level Security for strict tenant isolation at database level — v1.0

### Active (v1.1)

- [ ] Bulk create/update/delete passes in a single API call with async processing
- [ ] Certificate expiration alerting at 60/30/7 day thresholds

### Out of Scope

- Webhook notifications to SIS on lifecycle events — deferred (uncertain benefit; revisit after v1.1)
- Admin web UI for pass database — deferred to v1.5
- Theme editor with live preview — deferred to v2.0
- Location/beacon functionality — explicitly not needed (student IDs)
- QR code verification endpoint — system embeds external URL only
- OAuth/JWT authentication — API keys sufficient for service-to-service
- Mobile app — wallet passes are the mobile interface
- NFC/tap — requires special Apple entitlements and merchant terminal infrastructure
- Server-side image processing — images provided in correct dimensions per platform
- Batch validity extension — deferred to v1.1

## Context

**Current state (v1.0):**
- ~11,800 lines TypeScript, 145 files, 258 tests green
- Stack: Fastify 5, Drizzle ORM, PostgreSQL, TypeScript
- Apple signing: passkit-generator + node-forge for p12 extraction
- Google signing: direct fetch() calls with JWT from google-auth-library (googleapis client bypassed — ESM/CJS interop issue)
- APNs push: @parse/node-apn with per-tenant Provider lifecycle, bad-token deregistration
- Deployed: Docker container, flexible hosting

**Known issues / tech debt:**
- googleapis client doesn't attach Authorization header in ESM context — workaround: direct fetch() calls
- Apple ACALL requirement checkboxes not ticked in REQUIREMENTS.md v1.0 (all implemented, Phase 4 verified 17/17)

## Constraints

- **Apple Wallet**: Requires Apple Developer account with Pass Type ID certificate per issuer
- **Google Wallet**: Requires Google Cloud service account with Google Wallet API access per issuer
- **Deployment**: Docker containers, flexible hosting (self-hosted or cloud)
- **Multi-tenancy**: Strict tenant isolation — each school's data, credentials, and themes must be separate
- **Scope**: v1.0 core API complete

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

## Current Milestone: v1.1 Bulk Operations + Cert Alerting

**Goal:** Extend the API with async batch pass processing and proactive certificate expiration monitoring.

**Target features:**
- Bulk create/update/delete passes in a single API call with async processing
- Certificate expiration alerting at 60/30/7 day thresholds

---
*Last updated: 2026-03-07 after v1.1 milestone started*
