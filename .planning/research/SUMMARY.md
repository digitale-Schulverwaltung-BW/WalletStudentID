# Project Research Summary

**Project:** WalletStudentID
**Domain:** Multi-tenant wallet pass generation API (Apple Wallet + Google Wallet for student/employee IDs)
**Researched:** 2026-03-03
**Confidence:** MEDIUM (Apple Wallet features verified via live Apple developer docs; Google Wallet and stack versions based on training data through early 2025)

## Executive Summary

WalletStudentID is a multi-tenant backend API that abstracts the fundamental architectural asymmetry between Apple Wallet (file-based .pkpass signing) and Google Wallet (cloud API with Class/Object model) behind a single unified interface. School Information Systems (SIS) send one API call with student data and a theme reference and receive back both an Apple download link and a Google "Add to Wallet" link. The product's primary value is hiding two completely different technical paradigms from SIS developers while enforcing strict tenant isolation so dozens of schools can coexist without any data or credential bleed.

The recommended approach is a Node.js 22 + Fastify 5 + TypeScript API with PostgreSQL (Row-Level Security for multi-tenancy) and Drizzle ORM. Apple pass generation uses `passkit-generator` — the dominant Node.js library for PKCS#7-signed .pkpass files; there is no comparable alternative in Python, Go, or Rust. Google Wallet integration uses direct REST API calls authenticated via `google-auth-library`, which is Google's intended approach since no well-maintained npm wrapper exists. Fastify's plugin architecture maps cleanly to per-tenant middleware, and PostgreSQL's RLS is purpose-built for multi-tenant isolation.

The three dominant risks are all concentrated in Phase 1: (1) Apple pass signing chain errors that silently reject passes on devices with zero user feedback, (2) the multi-tenant credential architecture decision (per-tenant Pass Type IDs vs shared), and (3) the Google Wallet Class/Object ID naming scheme, which is permanent once any passes are issued. The Apple Wallet web service callback protocol — required for pass updates — is a Phase 2 concern but its database schema must be designed correctly in Phase 1. Building both wallet platform renderers in parallel from the start is essential to avoid the theme system becoming biased toward Apple's fixed field-position model, making Google mapping unnecessarily painful later.

## Key Findings

### Recommended Stack

See `.planning/research/STACK.md` for full alternatives considered and installation commands.

The stack centers on Node.js 22 LTS because the wallet pass ecosystem's best tooling (`passkit-generator`) is Node-native and actively maintained. Fastify 5 is preferred over Express (legacy v5 still unstable) and NestJS (over-engineered for a focused API with no UI concerns). PostgreSQL 16+ with Row-Level Security is the correct database choice for multi-tenant isolation; MySQL lacks RLS and MongoDB is a poor fit for the relational credential/pass data model. Drizzle ORM generates transparent SQL (critical for debugging RLS policies) and avoids Prisma's binary engine bloat in Docker deployments.

**Core technologies:**
- **Node.js 22 LTS + TypeScript 5.5+:** Runtime and language — wallet ecosystem is Node-centric; TypeScript prevents credential-mapping bugs in multi-tenant context
- **Fastify 5:** HTTP framework — faster than Express, built-in Ajv request validation, plugin architecture maps to multi-tenant middleware
- **passkit-generator ~3.x:** Apple Wallet — handles PKCS#7 signing, SHA-1 manifest hashing, ZIP bundling; do not attempt to re-implement
- **google-auth-library + REST:** Google Wallet — no dedicated npm wrapper exists; Google's intended approach is direct REST API calls authenticated via service account JWT
- **PostgreSQL 16+ + Drizzle ORM:** Database — RLS for tenant isolation, JSONB for flexible pass/theme data, transparent SQL for debugging
- **argon2 + nanoid:** Security — Argon2id for hashed API key storage, cryptographically secure URL-safe token generation for download links
- **Vitest + Testcontainers:** Testing — native TypeScript/ESM support; real PostgreSQL in Docker for RLS integration tests

**Version verification required before `npm init`:** passkit-generator, drizzle-orm, fastify, google-auth-library (all stated versions are from training data cutoff ~early 2025 and must be confirmed at npmjs.com).

### Expected Features

See `.planning/research/FEATURES.md` for full feature map, complexity ratings, and dependency graph.

**Must have (table stakes) — Phase 1:**
- Apple Wallet .pkpass generation (highest complexity: PKCS#7 signing, SHA-1 manifest, ZIP structure, image densities at 1x/2x/3x)
- Google Wallet pass generation via REST API (Pass Class per theme, Pass Object per student, JWT save links)
- Dual-platform pass creation in a single API call with partial failure handling
- QR code embedding with externally-supplied verification URL (Apple + Google barcode field)
- Per-tenant Apple signing credentials encrypted at rest (.p12 + WWDR cert + passphrase)
- Per-tenant Google service account JSON encrypted at rest
- Per-tenant API key authentication (hashed storage, scoped to one tenant)
- JSON-based theme system with abstract field mapping to both platform formats
- Time-limited HMAC-signed download links for .pkpass files
- Tenant CRUD for platform operators (not self-service in v1)

**Must have (table stakes) — Phase 2:**
- All 5 Apple Wallet web service callback endpoints (device registration, unregistration, changed serials, latest pass, log) — required for any pass updates
- APNs push notification integration (triggers device to re-fetch updated pass; use p8 auth keys, not yearly-expiring certificates)
- Google Wallet callback endpoint (save/delete lifecycle tracking)
- Pass update API — single call, both platforms updated transparently
- Pass deletion/voiding — multi-step: DB mark + Apple 401 trigger + Google Object state update
- Pass expiration handling and status tracking (created, installed, expired, revoked)

**Should have (differentiators) — v1.1:**
- Batch pass operations (bulk create/update for semester start/end; async job pattern)
- Validity extension workflow (yearly renewal without student re-adding the pass)
- Pass re-download link regeneration (edge case; workaround is delete+recreate in v1)

**Defer to v1.5+:**
- Webhook notifications to SIS (can poll status endpoint initially)
- Credential health monitoring and expiry alerting (operational, not product-critical for launch)
- Theme inheritance / base themes (start flat, add when managing 10+ schools)
- Admin web UI (API-first; UI after API contract is stable and battle-tested)

**Anti-features (explicitly excluded per project scope):**
- Location/beacon functionality and NFC/tap (excluded; requires special Apple entitlements)
- QR code verification endpoint (system embeds the URL; verification is the SIS's domain)
- OAuth/JWT API authentication (API keys are correct for service-to-service; revisit only if human-facing UI is added)
- Email/SMS pass delivery (SIS responsibility; return URLs via API)
- Multi-language pass content (single language in v1; add if international deployments demand it)

### Architecture Approach

See `.planning/research/ARCHITECTURE.md` for full component diagrams, data flow sequences, and TypeScript interface examples.

The architecture uses a layered design: a central Pass Service orchestrator delegates to platform-specific adapters (Apple Pass Builder, Google Wallet Client) through a common `WalletPlatformAdapter` interface, hiding the file-vs-API asymmetry from the orchestration layer. A Theme Engine resolves abstract theme JSON to platform-specific pass layouts as a pure function (no side effects, fully testable in isolation). A Credential Vault loads per-tenant Apple certificates and Google service accounts lazily with a 5-minute TTL cache, encrypting at rest. The Apple Callback Web Service lives on a dedicated, version-stable URL that is permanently baked into every pass issued.

**Major components:**
1. **API Gateway / Router** — API key auth, tenant resolution, rate limiting; attaches tenant context to every request; single resolution per request, propagated to all downstream queries
2. **Pass Service (Orchestrator)** — CRUD coordination; delegates to Apple and Google adapters in parallel; handles idempotent creation via SIS-supplied `external_id`
3. **Theme Engine** — Pure function: (theme JSON + student data) → Apple pass.json + Google PassObject; defines abstract canonical field positions that translate to both platforms
4. **Apple Pass Builder + Signing Service** — Constructs .pkpass bundles via passkit-generator (pass.json, manifest, images, PKCS#7 signature); generates .pkpass on-demand at creation and on Apple device update requests
5. **Google Wallet Client** — Creates/updates Pass Classes (one per tenant theme, deterministic ID) and Pass Objects (one per student, deterministic ID) via Google Wallet REST API
6. **Credential Vault** — Encrypted per-tenant credential storage; lazy-loading with LRU cache; strict interface: `getAppleCertificate(tenantId)` and `getGoogleServiceAccount(tenantId)` only — credential ID never sourced from request body
7. **Download Link Service** — HMAC-SHA256 signed tokens containing pass ID + expiry; validated without database lookup
8. **Apple Callback Web Service** — Stable URL (`wallet.yourdomain.com`, no API version in path); implements Apple's 5-endpoint device registration / pass delivery protocol; integrates with APNs for push notifications
9. **Google Callback Handler** — Receives Google Wallet save/delete lifecycle webhooks; updates pass status in database

**Key architectural decisions locked in at Phase 1:**
- Apple callback base URL on a dedicated subdomain with no versioning — this URL is embedded in every .pkpass and cannot change
- Generate .pkpass on-demand (not cached) — avoids stale PII in storage; generation is typically <100ms
- One Google Wallet PassClass per tenant theme using deterministic ID scheme: `{issuer_id}.{tenant_id}.{theme_id}` — never delete, only archive
- Shared database with `tenant_id` on every table enforced at repository layer (not ad-hoc) — correct isolation for v1 scale
- Build both Apple and Google theme renderers in parallel — designing for one first biases the abstraction

### Critical Pitfalls

See `.planning/research/PITFALLS.md` for full detail on 15 pitfalls with phase-specific warnings and warning signs.

1. **Apple pass signing chain errors (Critical, Phase 1)** — Passes silently fail to install on devices with "Pass could not be added" and zero server-side error feedback. The WWDR G4 intermediate certificate version, certificate chain order, and PKCS#7 signing must be exact. Prevention: use `passkit-generator` (never DIY), pin the correct WWDR cert version, add a post-generation `openssl cms -verify` step, test on physical iOS devices before launch. This is the single most common failure mode in Apple Wallet projects.

2. **Pass Type ID and credential architecture (Critical, Phase 1)** — Irreversible architectural choice: per-tenant Pass Type IDs enable independent push notification targeting per school but require managing one certificate per school. Abstract the credential store from day one as `signing_config` → Pass Type ID + certificate pair, allowing future consolidation without re-issuing all passes. Per-tenant is the correct starting point per project scope.

3. **Google Wallet Class/Object ID scheme (Critical, Phase 1)** — IDs cannot be changed after issuance; Classes and Objects cannot be hard-deleted. Design the ID scheme before writing any Google Wallet code: `{issuer_id}.{tenant_id}.{theme_id}` for Classes, `{issuer_id}.{tenant_id}_{pass_uuid}` for Objects. Never derive IDs from student-facing identifiers (student numbers, shortcodes). Build a Class existence cache — check before create.

4. **Apple Callback Protocol implemented incorrectly (Critical, Phase 2)** — Wrong HTTP status codes (200 vs 204 vs 304), missing `authenticationToken` validation, or wrong URL structure causes silent pass update failures. Students' passes never update. Prevention: implement `POST /v1/log` first (it is the only debugging channel Apple devices provide), build a conformance test suite simulating the exact device callback sequence, return exact status codes per spec.

5. **Credential security in multi-tenant context (Critical, Phase 1)** — Apple .p12 files and Google service account JSON must be encrypted at rest, loaded using only the authenticated tenant ID (never from a request body parameter), and never logged. The credential lookup chain is: API key → tenant_id (from DB) → credentials (from vault, by tenant_id). Any shortcut in this chain is a cross-tenant security incident.

6. **Theme system single-format bias (Moderate, Phase 1)** — Designing the theme JSON around Apple's fixed field positions first (headerFields, primaryFields, etc.) produces an abstraction that maps poorly to Google's row-based layout model. Define a canonical abstract position set (`header`, `primary`, `secondary`, `auxiliary`, `back`) and build both platform renderers simultaneously.

## Implications for Roadmap

Based on the combined research, the feature dependency graph and architectural constraints clearly dictate a 5-phase structure. Phases 1 and 2 contain the irreversible decisions and must be treated as the critical path.

### Phase 1: Foundation + Core Pass Generation

**Rationale:** Every subsequent feature depends on working multi-tenant infrastructure, encrypted credential storage, a dual-platform theme system, and the ability to generate both pass types. The Google Class/Object ID scheme and Apple Pass Type ID architecture are permanent decisions that must be correct before any passes are issued to students. These cannot be patched incrementally.

**Delivers:** A working multi-tenant API that creates Apple .pkpass files and Google Wallet passes from a single API call with time-limited download links returned in the response. Platform operators can create tenants, upload credentials, and define themes.

**Addresses features:** Tenant CRUD, per-tenant API key auth, per-tenant encrypted credential storage (Apple + Google), theme system with abstract dual-platform field mapping + validation, Apple .pkpass generation, Google Wallet pass generation, dual-platform pass creation endpoint, QR embedding, time-limited download links, idempotent creation via `external_id`.

**Avoids pitfalls:** Apple signing chain errors (passkit-generator + WWDR cert pinning + post-generation validation), Google Class/Object ID naming (design scheme before any code), credential isolation (encrypted, tenant-scoped lookup only, never from request body), theme single-format bias (build both renderers in parallel), serial number collisions (UUID-based, never student IDs).

**Research flag: NEEDS RESEARCH before implementation** — verify Apple WWDR certificate current version (G4 assumed), passkit-generator current API surface and breaking changes since ~3.x, Google Wallet Generic pass type current schema and field names, Google Wallet API authentication flow and service account setup.

### Phase 2: Apple Callback Web Service + Pass Updates

**Rationale:** Without the Apple callback protocol, Apple passes are static forever after initial installation. This makes the yearly validity renewal use case impossible and makes the product far less valuable than direct Apple/Google API usage. APNs push integration depends on the device registrations database schema designed in Phase 1. This phase should follow Phase 1 closely — it completes the "living pass" requirement.

**Delivers:** Apple passes that update on student devices when data changes. Full device registration lifecycle. Push notification pipeline. Google pass updates (simpler: PATCH the Object via REST API). Pass status tracking with device installation events.

**Addresses features:** All 5 Apple web service callback endpoints, APNs push notification integration (p8 auth keys), Google Wallet callback endpoint, pass update API (both platforms, single call), pass deletion/voiding (multi-step device-side invalidation), pass expiration handling, pass status tracking.

**Avoids pitfalls:** Apple callback protocol silent failures (implement log endpoint first, conformance test suite, exact HTTP status codes), APNs credentials confusion (p8 auth keys not certificates, empty payload `{}`, topic matches Pass Type ID), Google JWT-only approach (must use REST API Objects — JWT-only means updates are impossible), database-only deletion (Apple 401 triggers device invalidation, Google INACTIVE state update).

**Research flag: NEEDS RESEARCH before implementation** — current APNs HTTP/2 API for wallet pass push notifications (p8 auth key setup, push topic format for Pass Type IDs, empty payload behavior), exact Apple web service endpoint response code requirements (200 vs 204 vs 304 per spec).

### Phase 3: Operations + Hardening

**Rationale:** Before scaling to more tenants, operational blindspots must be addressed. Apple Pass Type ID certificates expire annually; in a multi-tenant system, a single expired cert silently blocks new pass creation and push updates for that school. This phase prevents the "passes stopped working and nobody noticed for 2 weeks" scenario. These are not user-facing features but prevent catastrophic production failures.

**Delivers:** Certificate expiration alerting at 60/30/7 day thresholds. Credential health API endpoint for platform operators. Structured Pino logging with `tenant_id` on every log line for multi-tenant debugging. API documentation via Swagger/OpenAPI (valuable for SIS integrators). Rate limiting per tenant.

**Addresses features:** Credential health monitoring, health check endpoint, API documentation, certificate expiry metadata storage, per-tenant rate limiting.

**Avoids pitfalls:** Certificate expiration blindspot (annual cert expiry hits silently without proactive monitoring), Google service account key rotation oversight.

**Research flag: No research needed** — certificate date tracking and health check patterns are standard operational concerns with no domain-specific unknowns.

### Phase 4: Batch + Scale Features

**Rationale:** After core lifecycle is proven and operations are observable, add the differentiating features that handle real-world school workflows. Semester start means hundreds of passes created at once; year-over-year means validity extensions across entire student bodies without requiring students to re-add passes. These are "killer features" relative to raw Apple/Google API usage.

**Delivers:** Batch pass operations with async processing (accept batch → return job ID → poll for completion). Validity extension without re-issuing passes (students keep the same pass year over year). Theme inheritance with JSON deep merge (base theme + per-school color/logo overrides; critical for city-wide deployments with dozens of schools). Webhook notifications to SIS on lifecycle events (install, remove, expire, error).

**Addresses features:** Batch operations, validity extension workflow, theme inheritance / base themes, webhook notifications.

**Avoids pitfalls:** APNs throttling on bulk pushes (implement batching with exponential backoff before APNs calls), Google Wallet API quotas on bulk Object operations (ensure Class caching is robust before bulk volume).

**Research flag: NEEDS RESEARCH at planning time** — APNs rate limits for wallet pass push notification bursts, Google Wallet API quotas for bulk PassObject create/update operations.

### Phase 5: Observability + v2 Groundwork

**Rationale:** After batch and scale features prove the API in production, close remaining operational gaps and lay the foundation for future v2 features (admin UI, self-service onboarding). This phase is largely derisking future work rather than delivering new capabilities.

**Delivers:** Pass analytics (raw event counts via API — defer visualization to v1.5+), self-service tenant onboarding API (credential upload wizard logic without a UI), pass preview/dry-run endpoint (returns structured field placement JSON without signing or creating in Google's system — valuable for theme development).

**Addresses features:** Credential health monitoring (full), pass analytics API, pass generation dry-run/preview, self-service credential upload API.

**Research flag: No research needed** — standard REST API patterns; domain-specific behavior already covered by previous phases.

### Phase Ordering Rationale

- **Dependency-first:** Tenants → credentials → themes → pass generation → callbacks → lifecycle → scale. Each phase unblocks the next; no phase can be started before its dependencies exist.
- **Irreversible decisions must be Phase 1:** Google Class ID scheme, Apple Pass Type ID architecture, serial number format, Apple callback URL, and database schema for device registrations cannot be changed after any passes are distributed to students.
- **Apple Callback Protocol is not optional for MVP:** Research explicitly flags that without it, Apple passes are permanently static after installation. The yearly validity renewal use case — core to the product's value — is impossible without it. Phase 2 must follow Phase 1 quickly.
- **Operations before scale:** Phase 3 (cert monitoring, health) must precede Phase 4 (batch/scale) so that scaling to more tenants does not silently amplify an undetected certificate expiration.
- **Anti-features enforce focus:** Admin UI, NFC, location features, QR verification infrastructure, and email/SMS delivery are explicitly excluded to keep the scope manageable through Phase 4.

### Research Flags Summary

| Phase | Research Needed | Topics |
|-------|----------------|--------|
| Phase 1 | YES — before implementation | Apple WWDR cert current version, passkit-generator API, Google Generic pass schema, Google Wallet API auth flow, issuer account setup |
| Phase 2 | YES — before implementation | APNs p8 auth key setup for wallet push, push topic format, Apple callback response code spec |
| Phase 3 | No — standard patterns | Certificate date tracking, health checks are generic operational patterns |
| Phase 4 | YES — at planning time | APNs burst push rate limits, Google Wallet API quotas for bulk Object creation |
| Phase 5 | No — standard patterns | REST API patterns already covered; no domain-specific unknowns remaining |

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | MEDIUM | Core tech choices (Node.js, Fastify, PostgreSQL, passkit-generator) are HIGH confidence — well-established in the domain. Package versions are LOW confidence — training data cutoff ~early 2025, must verify at npmjs.com before `npm init`. |
| Features | HIGH | Apple Wallet feature set verified against live Apple developer docs (fetched 2026-03-03). Google Wallet features are MEDIUM — confirm Generic pass type support and Class/Object API field names before Phase 1 Google implementation. |
| Architecture | MEDIUM | Layered adapter pattern and multi-tenant isolation patterns are HIGH confidence (standard SaaS patterns). Apple-specific architecture details (callback protocol, .pkpass lifecycle) and Google Wallet two-tier model are MEDIUM — training data, not live-verified in this session. |
| Pitfalls | MEDIUM | Apple signing chain and .pkpass structure pitfalls are well-known community knowledge — HIGH confidence on their existence and prevention. Specific mitigation details (WWDR G4 cert, exact API response codes, APNs push specifics) should be verified against current Apple and Google docs before Phase 1/2 implementation. |

**Overall confidence:** MEDIUM

### Gaps to Address

- **Package versions:** Verify passkit-generator, drizzle-orm, fastify, google-auth-library, nanoid, vitest against npmjs.com before `npm init`. Versions in STACK.md are from early 2025 training data.
- **Apple WWDR certificate current version:** Research indicates G4 is current as of 2024. Verify at developer.apple.com/certificates before building the signing pipeline. Pinning the wrong WWDR cert version causes silent pass rejections on all devices.
- **Google Wallet Generic pass type:** Research confirms Generic pass type is appropriate for student IDs as of 2024. Google Wallet API changes frequently — verify current schema, field names, and hexBackgroundColor format against developers.google.com/wallet before Phase 1 Google implementation.
- **APNs push for wallet passes:** The wallet pass push mechanism (empty `{}` payload, Pass Type ID as APNs topic) differs from standard app push. Verify current APNs HTTP/2 API behavior for wallet pass push notifications before Phase 2 — this is the most likely area for API drift since 2025.
- **Google Wallet issuer account setup:** Research assumes a Google Cloud project with Wallet API enabled and an assigned issuer ID. Verify the current project creation, API enablement, and issuer ID assignment process at developers.google.com/wallet before Phase 1 implementation begins.
- **Physical device testing workflow:** The iOS Simulator does not fully replicate real device behavior for wallet passes (push notification handling, callback timing differ). Android emulators often lack Google Play Services. Establish a physical device testing process (at minimum one physical iOS device and one physical Android device) before Phase 1 implementation begins — this is not optional for this domain.
- **Drizzle ORM RLS integration:** Verify that current Drizzle ORM supports executing raw SQL for PostgreSQL `SET LOCAL app.tenant_id = $1` session variable setting needed for RLS policies. This pattern works in Drizzle but should be confirmed against current documentation.

## Sources

### Primary (HIGH confidence)
- Apple Wallet Passes: Pass Design and Creation — developer.apple.com (fetched 2026-03-03): pass types (generic for student IDs), field structure (headerFields, primaryFields, secondaryFields, auxiliaryFields, backFields), image types and dimensions, barcode formats, .pkpass ZIP structure, required pass.json keys
- Apple Wallet Passes: Updating a Pass — developer.apple.com (fetched 2026-03-03): web service API endpoints (all 5 required), push notification flow, device registration DB schema, authenticationToken protocol, If-Modified-Since / Last-Modified header requirements

### Secondary (MEDIUM confidence)
- passkit-generator GitHub (github.com/alexandercerutti/passkit-generator, training data) — Apple .pkpass generation, supported pass types, signing flow, PKCS#12 handling
- Fastify documentation (fastify.dev, training data) — plugin architecture, Ajv validation integration, TypeScript support
- Drizzle ORM documentation (orm.drizzle.team, training data) — schema definition, migration system, RLS raw query compatibility
- PostgreSQL Row-Level Security (postgresql.org/docs, training data) — multi-tenant isolation pattern, `current_setting('app.tenant_id')` usage
- Google Wallet API documentation (developers.google.com/wallet, training data, not live-verified) — Class/Object model, REST API endpoints, JWT save link format, service account authentication
- Competitor platforms: PassKit, Passcreator, Wallet Passes, PassSlot (training data) — multi-tenant template patterns, REST API conventions, lifecycle management

### Tertiary (LOW confidence, needs validation)
- APNs for wallet pass push notifications — push topic format, p8 key authentication for wallet passes (training data only; most likely to have drifted since 2025)
- Google Wallet Generic pass JSON schema — current field names, image dimension requirements, hexBackgroundColor format (training data; Google frequently updates API surface)

---
*Research completed: 2026-03-03*
*Ready for roadmap: yes*
