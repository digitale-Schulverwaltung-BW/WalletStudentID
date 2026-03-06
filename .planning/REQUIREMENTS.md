# Requirements: WalletStudentID

**Defined:** 2026-03-03
**Core Value:** When a school management system creates a pass, the student receives working download links for both Apple and Google wallets.

## v1 Requirements

### Multi-Tenancy

- [x] **TENANT-01**: System supports multiple schools (tenants), each isolated from one another
- [x] **TENANT-02**: Each tenant authenticates via API key (hashed with Argon2, rotatable, multiple active keys per tenant)
- [x] **TENANT-03**: Per-tenant Apple signing credentials stored encrypted at rest (.p12 certificate + passphrase + WWDR G4 intermediate cert)
- [x] **TENANT-04**: Per-tenant Google service account credentials stored encrypted at rest (JSON key file)
- [x] **TENANT-05**: Credential lookup is strictly tenant-scoped — derived from authenticated API key, never from request body
- [x] **TENANT-06**: Tenants can be created and configured via platform admin API (not self-service)
- [x] **TENANT-07**: PostgreSQL Row-Level Security enforces tenant isolation at the database level

### Pass Generation

- [x] **PASS-01**: Apple Wallet .pkpass files are generated with correct PKCS#7 signing, SHA manifest, and ZIP structure using passkit-generator
- [x] **PASS-02**: Google Wallet passes are generated via REST API using the Generic Private Pass type (Class/Object model)
- [x] **PASS-03**: A single create API call produces both Apple and Google wallet passes and returns download/save links for both
- [x] **PASS-04**: Partial failure handling — if one platform fails, the other still succeeds and the response indicates which failed
- [x] **PASS-05**: QR code on pass encodes the externally-provided verification URL
- [x] **PASS-06**: All required student fields are populated on the pass: first name, last name, validity (timestamp + human-readable MM/YYYY), school name, school URL, student shortcode, birthdate, two configurable images
- [x] **PASS-07**: .pkpass files are generated on-demand (not cached) to avoid stale PII in storage
- [x] **PASS-08**: Google Wallet Class IDs follow deterministic scheme: `{issuer_id}.{tenant_id}.{theme_id}` — permanent, never deleted
- [x] **PASS-09**: Google Wallet Object IDs follow deterministic scheme: `{issuer_id}.{tenant_id}_{pass_uuid}` — permanent, never derived from student identifiers
- [x] **PASS-10**: Pass serial numbers are UUID-based, never derived from student shortcodes or external IDs
- [x] **PASS-11**: Pass creation is idempotent — SIS can provide an external_id to prevent duplicate pass creation

### Theme System

- [x] **THEME-01**: Themes are defined as JSON files specifying field-to-pass-position mapping, image placement, fonts, and colors
- [x] **THEME-02**: Each tenant can have multiple themes (e.g., student passes, teacher passes, different school branches)
- [x] **THEME-03**: Theme field mapping uses an abstract canonical position model (header, primary, secondary, auxiliary, back) that translates to both Apple and Google formats
- [x] **THEME-04**: Theme JSON is validated against a schema on creation/update — catches configuration errors before runtime
- [x] **THEME-05**: Images are provided by the caller in correct per-platform dimensions (no server-side image processing) — required dimensions are documented per platform
- [x] **THEME-06**: Theme controls Apple-specific styling: backgroundColor, foregroundColor, labelColor in rgb() format
- [x] **THEME-07**: Theme controls Google-specific styling: hexBackgroundColor, image references
- [x] **THEME-08**: Both Apple and Google renderers are built in parallel to avoid single-platform bias in the abstraction

### Pass Lifecycle

- [x] **LIFE-01**: On create, time-limited download links are generated — Apple: HMAC-signed URL for .pkpass download; Google: JWT "Add to Google Wallet" save link with expiry
- [x] **LIFE-02**: Pass data can be updated via API (personal data changes, yearly validity extension) — single API call updates both platforms
- [x] **LIFE-03**: Apple pass updates trigger the APNs push → device query → device fetch flow
- [x] **LIFE-04**: Google pass updates use PATCH on the PassObject via REST API, propagating automatically to devices
- [x] **LIFE-05**: Passes can be deleted/voided — database record marked, Apple pass invalidated (401 on device fetch), Google Object state set to INACTIVE/EXPIRED
- [x] **LIFE-06**: Pass status is tracked through lifecycle states: created, link-generated, downloaded, installed, expired, voided
- [x] **LIFE-07**: Pass expiration is handled correctly — expirationDate (Apple) and validTimeInterval/state (Google) set; expiration != deletion

### Apple Callbacks

- [ ] **ACALL-01**: Device registration endpoint: `POST /v1/devices/{deviceLibraryId}/registrations/{passTypeId}/{serialNumber}` — stores device-to-pass mapping with push token
- [ ] **ACALL-02**: Device unregistration endpoint: `DELETE` on same path — removes device-pass registration
- [ ] **ACALL-03**: Changed passes query: `GET /v1/devices/{deviceLibraryId}/registrations/{passTypeId}?lastTag={tag}` — returns serial numbers changed since tag
- [ ] **ACALL-04**: Latest pass serving: `GET /v1/passes/{passTypeId}/{serialNumber}` — returns current .pkpass; supports If-Modified-Since for HTTP 304
- [ ] **ACALL-05**: Error logging: `POST /v1/log` — receives diagnostic logs from Apple devices
- [x] **ACALL-06**: APNs push notification integration using p8 auth keys (not yearly-expiring certificates)
- [x] **ACALL-07**: Apple callback URL is on a dedicated, version-stable path (no API versioning) — this URL is permanently baked into every .pkpass issued
- [ ] **ACALL-08**: Authentication token from pass.json is validated on every callback request

### Google Callbacks

- [x] **GCALL-01**: Callback endpoint receives Google Wallet save/delete lifecycle events
- [x] **GCALL-02**: Lifecycle events update pass status in database (installed, removed)

### API Design

- [x] **API-01**: RESTful CRUD endpoints for passes: POST (create), GET (read), PATCH (update), DELETE (void)
- [x] **API-02**: Request validation via JSON Schema (Ajv/Fastify built-in) — rejects malformed requests with field-level error details
- [x] **API-03**: Consistent error response format: `{ error: { code, message, details[] } }` with correct HTTP status codes
- [x] **API-04**: API versioning via URL path (/v1/) from day one
- [x] **API-05**: Health check endpoint: GET /health returning system status with database connectivity check
- [x] **API-06**: All endpoints require valid API key in Authorization header (except Apple/Google callback endpoints which use their own auth)

## v2 Requirements

### Batch Operations (v1.1)

- **BATCH-01**: Bulk create/update/delete passes in a single API call with async processing (job ID + polling)
- **BATCH-02**: Validity extension workflow — extend all active passes for a tenant/theme without re-issuing

### Admin UI (v1.5)

- **ADMIN-01**: Web UI presenting the pass database with search, filter, and pagination
- **ADMIN-02**: Admin can view individual pass details and lifecycle events
- **ADMIN-03**: Admin can trigger pass updates and deletions from the UI

### Theme Editor (v2.0)

- **EDITOR-01**: Web UI for creating and modifying theme JSON files
- **EDITOR-02**: Live preview of both Apple and Google passes as theme is edited
- **EDITOR-03**: Field mapping drag-and-drop interface

### Operational Features (v1.1+)

- **OPS-01**: Certificate expiration alerting at 60/30/7 day thresholds
- **OPS-02**: Credential health API endpoint for platform operators
- **OPS-03**: Webhook notifications to SIS on lifecycle events (installed, removed, expired, error)
- **OPS-04**: Theme inheritance / base themes with JSON deep merge for multi-school deployments

## Out of Scope

| Feature | Reason |
|---------|--------|
| Location/beacon functionality | Explicitly excluded — student IDs don't need geofencing |
| NFC/tap functionality | Requires special Apple entitlements and merchant terminal infrastructure schools don't have |
| QR code verification endpoint | System embeds external URL only — verification is the SIS's domain |
| OAuth/JWT API authentication | API keys sufficient for service-to-service SIS calls |
| Mobile companion app | Apple/Google Wallet apps ARE the mobile interface |
| Email/SMS pass delivery | SIS responsibility — we return download URLs via API |
| Self-service tenant onboarding | Platform admin manages tenants in v1 |
| Multi-language pass content | Single language per theme in v1 — add if international deployments demand it |
| Server-side image processing | Images provided in correct dimensions per platform — maximum quality, no modification |
| Offline pass generation | Google Wallet requires network; simpler to require connectivity for both |
| Real-time pass rendering previews | Structured preview data via API instead of pixel-perfect rendering |

## Traceability

| Requirement | Phase | Status |
|-------------|-------|--------|
| TENANT-01 | Phase 1 | Complete |
| TENANT-02 | Phase 1 | Complete |
| TENANT-03 | Phase 1 | Complete |
| TENANT-04 | Phase 1 | Complete |
| TENANT-05 | Phase 1 | Complete |
| TENANT-06 | Phase 1 | Complete |
| TENANT-07 | Phase 1 | Complete |
| API-02 | Phase 1 | Complete |
| API-03 | Phase 1 | Complete |
| API-04 | Phase 1 | Complete |
| API-05 | Phase 1 | Complete |
| API-06 | Phase 1 | Complete |
| THEME-01 | Phase 2 | Complete |
| THEME-02 | Phase 2 | Complete |
| THEME-03 | Phase 2 | Complete |
| THEME-04 | Phase 2 | Complete |
| THEME-05 | Phase 2 | Complete |
| THEME-06 | Phase 2 | Complete |
| THEME-07 | Phase 2 | Complete |
| THEME-08 | Phase 2 | Complete |
| PASS-01 | Phase 3 | Complete |
| PASS-02 | Phase 3 | Complete |
| PASS-03 | Phase 3 | Complete |
| PASS-04 | Phase 3 | Complete |
| PASS-05 | Phase 3 | Complete |
| PASS-06 | Phase 3 | Complete |
| PASS-07 | Phase 3 | Complete |
| PASS-08 | Phase 3 | Complete |
| PASS-09 | Phase 3 | Complete |
| PASS-10 | Phase 3 | Complete |
| PASS-11 | Phase 3 | Complete |
| API-01 | Phase 3 | Complete |
| LIFE-01 | Phase 3 | Complete |
| ACALL-01 | Phase 4 | Pending |
| ACALL-02 | Phase 4 | Pending |
| ACALL-03 | Phase 4 | Pending |
| ACALL-04 | Phase 4 | Pending |
| ACALL-05 | Phase 4 | Pending |
| ACALL-06 | Phase 4 | Complete |
| ACALL-07 | Phase 4 | Complete |
| ACALL-08 | Phase 4 | Pending |
| LIFE-02 | Phase 5 | Complete |
| LIFE-03 | Phase 5 | Complete |
| LIFE-04 | Phase 5 | Complete |
| LIFE-05 | Phase 5 | Complete |
| LIFE-06 | Phase 5 | Complete |
| LIFE-07 | Phase 5 | Complete |
| GCALL-01 | Phase 5 | Complete |
| GCALL-02 | Phase 5 | Complete |

**Coverage:**
- v1 requirements: 49 total
- Mapped to phases: 49
- Unmapped: 0

---
*Requirements defined: 2026-03-03*
*Last updated: 2026-03-03 after roadmap creation*
