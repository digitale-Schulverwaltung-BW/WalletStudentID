# Roadmap: WalletStudentID

## Overview

WalletStudentID is a multi-tenant backend API that generates Apple Wallet and Google Wallet student ID passes from a single API call. The roadmap moves from multi-tenant infrastructure (Phase 1) through the theme abstraction layer (Phase 2) into dual-platform pass generation (Phase 3), then adds Apple's callback protocol for live pass updates (Phase 4), and finally completes the pass lifecycle with updates, deletion, expiration, and Google callbacks (Phase 5). Phases 1-3 deliver pass creation end-to-end. Phases 4-5 make passes "living" -- updatable on student devices.

## Phases

**Phase Numbering:**
- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

- [x] **Phase 1: Multi-Tenant API Foundation** - Tenant isolation, API key auth, encrypted credentials, database with RLS, and API framework (completed 2026-03-03)
- [x] **Phase 2: Theme System** - JSON-based theme definitions with abstract dual-platform field mapping, validation, and both Apple/Google renderers (completed 2026-03-03)
- [ ] **Phase 3: Dual-Platform Pass Generation** - Single API call creates both Apple .pkpass and Google Wallet passes with time-limited download links
- [ ] **Phase 4: Apple Callback Web Service** - Apple's 5-endpoint device registration protocol, APNs push integration, and stable callback URL
- [x] **Phase 5: Pass Lifecycle + Google Callbacks** - Pass updates, deletion/voiding, expiration handling, status tracking, and Google lifecycle events (completed 2026-03-06)

## Phase Details

### Phase 1: Multi-Tenant API Foundation
**Goal**: Platform operators can create and manage isolated tenants with API keys and encrypted wallet credentials through a working API
**Depends on**: Nothing (first phase)
**Requirements**: TENANT-01, TENANT-02, TENANT-03, TENANT-04, TENANT-05, TENANT-06, TENANT-07, API-02, API-03, API-04, API-05, API-06
**Success Criteria** (what must be TRUE):
  1. Platform operator can create a tenant, upload Apple .p12 and Google service account credentials, and retrieve tenant configuration -- all credentials are encrypted at rest
  2. SIS authenticates with a tenant API key and all subsequent operations are scoped to that tenant -- a request with tenant A's key cannot access tenant B's data or credentials
  3. PostgreSQL Row-Level Security enforces tenant isolation at the database level -- a raw query without tenant context returns zero rows
  4. API returns structured error responses with field-level validation details and correct HTTP status codes for malformed requests
  5. Health check endpoint confirms database connectivity and system status
**Plans**: 4 plans

Plans:
- [ ] 01-01-PLAN.md — Project bootstrap, database schema with RLS, core utilities (encryption, errors)
- [ ] 01-02-PLAN.md — Tenant CRUD, platform admin auth, health check endpoint
- [ ] 01-03-PLAN.md — API key management, dual-hash auth, tenant auth hook
- [ ] 01-04-PLAN.md — Credential upload, validation, encryption, rotation workflow

### Phase 2: Theme System
**Goal**: Platform operators can define and validate theme configurations that map student data fields to both Apple and Google pass layouts
**Depends on**: Phase 1
**Requirements**: THEME-01, THEME-02, THEME-03, THEME-04, THEME-05, THEME-06, THEME-07, THEME-08
**Success Criteria** (what must be TRUE):
  1. A theme JSON file defines field-to-pass-position mapping using abstract canonical positions (header, primary, secondary, auxiliary, back) that translate correctly to both Apple pass.json structure and Google PassObject structure
  2. Each tenant can have multiple themes (student passes, teacher passes, different branches) and theme validation catches configuration errors at creation time, not at pass generation time
  3. Theme produces correct Apple-specific styling (backgroundColor, foregroundColor, labelColor in rgb() format) and correct Google-specific styling (hexBackgroundColor, image references) from a single theme definition
  4. Both Apple and Google renderers exist and produce correctly structured output for the same theme input -- neither platform's format biases the abstraction
**Plans**: 3 plans

Plans:
- [ ] 02-01-PLAN.md — Canonical type definitions and dual-platform renderer functions (Apple + Google)
- [ ] 02-02-PLAN.md — Themes database table, Drizzle schema, SQL migration with RLS
- [ ] 02-03-PLAN.md — Theme service (validation + CRUD) and REST routes

### Phase 3: Dual-Platform Pass Generation
**Goal**: A single API call with student data and a theme reference produces both an Apple .pkpass download link and a Google "Add to Wallet" save link
**Depends on**: Phase 2
**Requirements**: PASS-01, PASS-02, PASS-03, PASS-04, PASS-05, PASS-06, PASS-07, PASS-08, PASS-09, PASS-10, PASS-11, API-01, LIFE-01
**Success Criteria** (what must be TRUE):
  1. SIS sends POST /v1/passes with student data and theme_id; response contains both an Apple .pkpass download URL and a Google Wallet save URL -- the Apple .pkpass installs on a physical iOS device and the Google link adds the pass on a physical Android device
  2. If one platform fails (e.g., Google API unavailable), the other platform's pass still succeeds and the response clearly indicates which platform failed and which succeeded
  3. All student fields appear correctly on both passes: first name, last name, validity dates, QR code with external verification URL, school name, school URL, student shortcode, birthdate, and both configurable images
  4. Download links are time-limited -- expired links return a clear error instead of serving the pass
  5. Pass creation is idempotent -- sending the same external_id twice returns the existing pass instead of creating a duplicate
**Plans**: 5 plans

Plans:
- [ ] 03-01-PLAN.md — Packages (passkit-generator, googleapis, jsonwebtoken), WWDR G4 cert asset, passes DB schema + migration, HMAC link-tokens module
- [ ] 03-02-PLAN.md — Apple .pkpass signer (p12 PEM extraction, image validation + fetch, PKPass field assembly)
- [ ] 03-03-PLAN.md — Google Wallet signer (GenericClass ensure-exists, GenericObject creation, RS256 JWT save link)
- [ ] 03-04-PLAN.md — Pass service (Promise.allSettled orchestration, idempotency, partial failure) + POST /v1/passes + GET /v1/passes/:id routes
- [ ] 03-05-PLAN.md — Apple .pkpass on-demand download endpoint (HMAC token verification, regeneration from stored snapshot)

### Phase 4: Apple Callback Web Service
**Goal**: Apple Wallet devices can register, receive push-triggered updates, and fetch the latest pass version through Apple's required web service protocol
**Depends on**: Phase 3
**Requirements**: ACALL-01, ACALL-02, ACALL-03, ACALL-04, ACALL-05, ACALL-06, ACALL-07, ACALL-08
**Success Criteria** (what must be TRUE):
  1. When a student adds a pass to Apple Wallet on a physical iOS device, the device successfully registers with the server (POST registration endpoint stores device-to-pass mapping with push token)
  2. The Apple callback URL lives on a dedicated, version-stable path (no /api/v1/ prefix) -- this URL is permanently baked into every .pkpass and will never change
  3. All five Apple web service endpoints return the exact HTTP status codes required by the spec (200 with body, 204 without body, 304 not modified, 401 unauthorized) and validate the authenticationToken on every request
  4. The POST /v1/log endpoint receives and stores diagnostic logs from Apple devices, providing a debugging channel for pass issues in production
**Plans**: 3 plans

Plans:
- [x] 04-01-PLAN.md — DB tables (device_registrations, device_logs), migration SQL, @parse/node-apn + node-cron packages
- [x] 04-02-PLAN.md — APNs push service (per-tenant Provider lifecycle, bad-token deregistration) + apple-apns credential upload endpoint
- [x] 04-03-PLAN.md — Five Apple callback routes (/apple-wallet/v1/) + admin device-logs viewer + daily log cleanup cron

### Phase 5: Pass Lifecycle + Google Callbacks
**Goal**: Passes are living documents -- they update on student devices when data changes, expire gracefully, and can be voided when students leave
**Depends on**: Phase 4
**Requirements**: LIFE-02, LIFE-03, LIFE-04, LIFE-05, LIFE-06, LIFE-07, GCALL-01, GCALL-02
**Success Criteria** (what must be TRUE):
  1. SIS sends a single PATCH /v1/passes/{id} call with updated student data and both Apple and Google passes update on the student's physical devices -- Apple via the APNs push/fetch/serve flow, Google via REST API PATCH with automatic propagation
  2. SIS sends DELETE /v1/passes/{id} and the pass is voided on both platforms -- Apple pass shows as unavailable on the device (server returns 401 on next fetch), Google Object state is set to INACTIVE/EXPIRED
  3. Pass status is tracked through its full lifecycle (created, link-generated, downloaded, installed, expired, voided) and the GET endpoint reflects the current state including device installation events from both Apple registrations and Google callbacks
  4. Pass expiration is handled correctly -- expirationDate (Apple) and validTimeInterval/state (Google) set; expiration != deletion
**Plans**: 3 plans

Plans:
- [ ] 05-01-PLAN.md — Schema migration (status + lifecycle timestamps), expiration wiring in signers (expirationDate + validTimeInterval), walletPatch helper, Wave 0 test scaffolds
- [ ] 05-02-PLAN.md — updatePass/voidPass service functions, PATCH + DELETE route handlers, voided guards in latest-pass and download endpoints
- [ ] 05-03-PLAN.md — Google callback endpoint (POST /google-wallet/v1/callbacks) with ECv2SigningOnly JWT verification, app.ts registration

## Progress

**Execution Order:**
Phases execute in numeric order: 1 -> 2 -> 3 -> 4 -> 5

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Multi-Tenant API Foundation | 4/4 | Complete   | 2026-03-03 |
| 2. Theme System | 4/4 | Complete    | 2026-03-03 |
| 3. Dual-Platform Pass Generation | 5/5 | Complete    | 2026-03-06 |
| 4. Apple Callback Web Service | 3/3 | In Verification | 2026-03-06 |
| 5. Pass Lifecycle + Google Callbacks | 3/3 | Complete    | 2026-03-06 |
