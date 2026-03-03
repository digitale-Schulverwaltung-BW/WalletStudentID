# Feature Landscape

**Domain:** Multi-tenant wallet pass generation platform (Apple Wallet + Google Wallet student/employee IDs)
**Researched:** 2026-03-03
**Overall confidence:** HIGH (Apple Wallet docs verified via fetch; Google Wallet based on training data + partial verification)

## Table Stakes

Features users (school management systems / SIS integrators) expect. Missing = product feels incomplete or unusable.

### Pass Generation Core

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Apple Wallet .pkpass generation | Core deliverable; half of the dual-platform value. iOS dominates in education markets | High | Requires PKCS#7 signing, manifest SHA hashing, ZIP packaging. Must produce icon, logo, strip/thumbnail images at 1x/2x/3x densities. Uses "generic" pass style for student IDs |
| Google Wallet pass generation via API | Core deliverable; the other half. Cannot ignore Android market share | Medium | Uses Google Wallet REST API with JWT-based "Add to Google Wallet" links. Class/Object model: class defines template layout, object is individual pass instance. Simpler than Apple (no local file signing) |
| Dual-platform pass creation in single API call | SIS developers expect one call, two passes back. This is the fundamental product promise | Medium | Orchestrate both generation paths, return both download/save links in one response. Handle partial failures gracefully (one platform succeeds, other fails) |
| QR/barcode embedding | Every student ID needs a scannable verification code | Low | Apple supports QR, PDF417, Aztec, Code128. Google supports QR, PDF417, Aztec, Code128, DataMatrix and more. Use QR as default for the external verification URL specified per pass |
| Pass field population from student data | SIS sends student data, system maps it to platform-specific pass fields | Medium | Must handle: first name, last name, validity (timestamp + human-readable MM/YYYY), external verification URL (QR code), school name, school URL, two configurable image URLs, student shortcode, birthdate. Map to Apple's primary/secondary/auxiliary/header/back fields and Google's equivalent text rows |

### Pass Lifecycle Management

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Pass creation with time-limited download links | SIS creates pass, gets back URLs students use to add passes. Links contain PII so must expire | Medium | Apple: HMAC-signed URL to download .pkpass file. Google: JWT-encoded "Add to Google Wallet" save link (these are inherently time-limited via JWT exp claim). Must support link regeneration for re-download |
| Pass update (data change) | Students change names, photos update, yearly validity renewal | High | Apple: must re-generate .pkpass, then push empty notification to trigger device pull via web service API. Google: PATCH the object via REST API, updates propagate automatically to devices. Both paths from single update API call |
| Pass deletion/voiding | Student leaves school, pass must be invalidated | Medium | Apple: set voided flag or remove registrations and push update. Google: update object state to EXPIRED/INACTIVE or delete object. Must also clean up internal database records |
| Pass expiration handling | Student passes have validity periods (school year) | Low | Set expirationDate (Apple) or validTimeInterval/state (Google). Internal tracking of expired passes. Expiration != deletion -- expired passes show as expired in wallet |
| Pass status tracking | SIS needs to know: was pass created? Downloaded? Installed? | Medium | Track states: created, download-link-generated, downloaded (link accessed), installed (Apple device registration received / Google save callback), expired, voided. Return status via GET endpoint |

### Apple Wallet Web Service API (Callback Protocol)

Without these endpoints, Apple passes are static and can never update. This is non-negotiable for any pass that changes over time.

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Device registration endpoint | Apple protocol requirement for updatable passes | High | `POST /v1/devices/{deviceLibraryId}/registrations/{passTypeId}/{serialNumber}` -- stores device-to-pass mapping with push token. Authorization via authentication token embedded in pass. Database: devices table + registrations join table |
| Device unregistration endpoint | Apple protocol requirement when user removes pass | Low | `DELETE` on same registration path. Remove device-pass registration. Clean up orphaned device records |
| Changed passes query endpoint | Apple protocol requirement; device asks "what changed?" | Medium | `GET /v1/devices/{deviceLibraryId}/registrations/{passTypeId}?lastTag={tag}` -- returns serial numbers of passes changed since the opaque update tag. Must maintain per-pass update tags (timestamps work) |
| Latest pass serving endpoint | Apple protocol requirement; device fetches updated pass | Medium | `GET /v1/passes/{passTypeId}/{serialNumber}` -- returns current .pkpass file. Must support If-Modified-Since header for HTTP 304 responses. Re-generates or serves cached .pkpass |
| APNs push notification sending | Required to trigger pass updates on user devices | High | Send empty-payload push via Apple Push Notification service to registered device tokens. Requires APNs certificate (separate from pass signing cert) or token-based APNs auth. This is what makes updates actually reach users |
| Error logging endpoint | Apple protocol spec; devices report errors here | Low | `POST /v1/log` -- Apple devices send diagnostic logs. Useful for debugging pass issues in production. Low priority but trivial to implement |

### Google Wallet Callbacks

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Google Wallet callback endpoint | Receive save/delete lifecycle events from Google | Medium | Google sends callbacks when users save or delete passes. Register callback URL during class creation. Needed for tracking which passes are actively installed on devices |

### Multi-Tenant Support

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Tenant (school) isolation | Each school's data, credentials, passes, and themes must be completely separate | High | Tenant_id on every table, enforced at query level (PostgreSQL RLS or application middleware). Critical for data protection / GDPR compliance. Cross-tenant data leaks are unacceptable |
| Per-tenant API keys | Each SIS installation authenticates with its own keys | Medium | API key generation (cryptographically random), hashed storage (argon2/bcrypt), validation middleware. Key scoped to exactly one tenant. Support multiple active keys per tenant for rotation |
| Per-tenant Apple signing credentials | Each school needs its own Pass Type ID certificate for signing | High | Secure encrypted storage of PKCS#12 (.p12) certificates, passwords, and Apple WWDR intermediate certificate per tenant. Must validate cert on upload (check expiry, extract Pass Type ID). Certificates expire and must be rotatable |
| Per-tenant Google service account | Each school may have its own Google Cloud project for Wallet API | Medium | Secure encrypted storage of Google service account JSON key files per tenant. Used to authenticate Google Wallet API calls. Must validate credentials on upload |
| Tenant CRUD management | Platform operators must manage tenant configuration | Low | Create/read/update/delete tenants with: name, metadata, credential references, theme assignments. Not self-service in v1.0 -- platform admin only |

### Theme/Template System

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| JSON-based theme definitions | Themes define how student data maps to pass fields and visual styling | Medium | Theme JSON specifies: field-to-pass-position mapping, colors (background, foreground, label), image references, pass style configuration. One theme = one complete visual layout for both platforms |
| Multiple themes per tenant | Schools need different passes for students vs teachers vs branches | Low | Theme belongs to tenant. Pass references one theme. Simple foreign key relationship |
| Theme-controlled field mapping | Theme defines which student data field goes to which pass field position | Medium | E.g., theme says "put studentName in primaryFields[0]" (Apple) and "header row 1" (Google). This is the core abstraction that hides platform differences. Must map to both Apple and Google field structures |
| Theme-controlled visual styling | Colors and image placement per theme | Low | Apple: backgroundColor, foregroundColor, labelColor in rgb() format. Google: hexBackgroundColor, logo, heroImage. Theme JSON holds values for both platforms |
| Image handling for themes | School logos, background images, student photos referenced in themes | Medium | Theme references image URLs or stored image assets. Apple requires specific image types (icon 29x29, logo 160x50, strip 375x98-144, thumbnail 90x90) at 1x/2x/3x densities. Google has its own size requirements. Must at minimum validate dimensions, ideally auto-process |
| Theme validation | Catch configuration errors before they cause runtime failures | Low | Validate theme JSON against schema on upload/change. Check required fields present, image references valid, field mappings complete for both platforms |

### API Design

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| RESTful CRUD for passes | Standard interface SIS developers expect | Medium | POST (create), GET (read), PATCH (update), DELETE. Returns pass data + download links on create. Clear resource hierarchy: /v1/tenants/{id}/passes |
| Request validation | Reject malformed requests with clear errors | Low | Validate required fields, field formats (dates, URLs, image dimensions), tenant authorization, theme reference validity |
| Consistent error responses | SIS developers need predictable error handling | Low | Structured error JSON: { error: { code, message, details: [] } }. HTTP status codes used correctly. Field-level validation errors |
| API versioning | Future-proofing without breaking existing integrations | Low | URL path versioning (/v1/) from day one. No breaking changes within a version |
| Health check endpoint | Operations teams need to verify system is running | Low | GET /health returning system status. Optionally check database connectivity and credential validity |

## Differentiators

Features that set this product apart from using raw Apple/Google APIs directly or from competitors. Not expected by SIS integrators, but provide significant value.

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Unified dual-platform abstraction | SIS sends one request with student data and theme reference; gets both Apple and Google pass links back. Completely hides that Apple is file-based signing and Google is cloud API | High | This is THE primary value proposition. Without it, SIS developers need to learn two completely different paradigms. The theme system's field mapping is what enables this abstraction |
| Automatic dual-platform update propagation | Change student data once via API, both Apple and Google passes update automatically | High | Apple requires the push notification dance (push -> device queries -> device fetches). Google requires API PATCH call. System handles both transparently. SIS just calls PATCH on the pass |
| Credential management abstraction | Tenants upload certs/keys once, system handles all signing/auth complexity | Medium | Apple cert expiration tracking, PKCS#12 parsing, WWDR cert management. Google OAuth token refresh from service account. SIS/tenant never deals with cryptographic operations |
| Validity extension workflow | Yearly pass renewal without re-issuing. Extend validity date, push update, students keep same pass | Medium | Common use case: school year rolls over. Update validity timestamp + human-readable date string, trigger update on both platforms. Students do NOT need to re-add passes each year -- critical UX |
| Theme inheritance / base themes | Base theme + school-specific overrides. Reduces per-school configuration dramatically | Low | JSON deep merge of base template + school overrides. A city with 50 schools shares one base theme, each school overrides logo and colors only. Saves significant onboarding time |
| Credential health monitoring | API endpoint to verify Apple certs are not expired and Google service accounts are functional before they silently fail | Low | Proactive: check cert expiry dates, test Google API auth. Alert before credentials expire. Prevents "passes stopped working and nobody noticed for 2 weeks" |
| Pass generation preview / dry-run | Generate pass preview without signing or creating in Google's system. Useful for theme development and testing | Medium | Generate pass JSON structure without certificate operations. Return structured preview showing how fields would be laid out on both platforms. Saves testing cycles |
| Batch operations | Create/update/delete multiple passes in one API call | Medium | Schools issue hundreds of passes at semester start or expire them all at year end. Batch endpoint with async processing: accept batch, return job ID, poll for completion |
| Webhook notifications to SIS | Notify SIS when passes are installed, removed, or encounter errors | Medium | SIS may want to know: "did student X actually add the pass?" Fire webhooks on lifecycle events (installed, removed, expired, error). Configurable per tenant |
| Automatic image processing | Accept any reasonable image, system produces all required sizes/resolutions | Medium | Apple needs 1x/2x/3x PNGs at specific dimensions per image type (icon, logo, strip, thumbnail, background, footer). Google has its own specs. Auto-resize, crop, and cache processed images. Major DX improvement |

## Anti-Features

Features to explicitly NOT build. These add complexity without proportional value for v1.0, or conflict with the project's architecture.

| Anti-Feature | Why Avoid | What to Do Instead |
|--------------|-----------|-------------------|
| Admin web UI | Out of scope for v1.0 per PROJECT.md. API-first product consumed by SIS. Building UI doubles surface area and delays core API quality | Expose all management via REST API. Defer admin UI to v1.5 |
| Theme visual editor / live preview | Extremely high complexity (WYSIWYG for two different pass rendering engines). Themes are created by developers, not end users | JSON theme files with schema validation. Provide a preview/dry-run endpoint that returns structured data showing field placement |
| Location/beacon functionality | Explicitly excluded per PROJECT.md. Student IDs do not need geofencing or iBeacon proximity | Omit relevantDate, locations, and beacons from theme system entirely. Do not expose these Apple pass fields |
| QR code verification endpoint | System only embeds an external verification URL as QR data. Verification logic is the SIS's domain | Generate QR with provided external URL. Do not build scan/verify infrastructure. The QR code is a pointer, not a feature |
| OAuth/JWT API authentication | Over-engineered for service-to-service calls from SIS. Adds complexity for client developers | API key in Authorization header. Hashed storage. Per-tenant scoping. Revisit only if human-facing admin UI is added |
| Mobile companion app | Apple Wallet and Google Wallet ARE the mobile interface. A separate app adds zero value and significant maintenance burden | The pass itself is the app. Wallet apps handle display, updates, lock screen integration, and notifications natively |
| Self-service tenant onboarding | v1.0 tenants are onboarded by platform operators who configure credentials and themes | Tenant CRUD via API for platform admins. Self-service portal with cert upload wizard is a v2.0+ concern |
| Email/SMS pass delivery | Pass distribution is the SIS's responsibility. They know the students, they have the contact info, they have the notification infrastructure | Return download URLs via API. SIS integrates with their existing notification system to deliver links to students |
| Real-time pass rendering/preview images | Serving pixel-perfect pass previews as images for embedding in SIS UIs | Too many edge cases in rendering fidelity across platforms. Provide structured preview data (JSON showing field placement) instead |
| Multi-language pass content | Apple supports .lproj localization bundles in .pkpass, but it adds significant complexity to the theme system and field mapping | Single-language passes in v1.0. Each theme has one language. Internationalization can be layered on later if needed |
| NFC/tap functionality | Requires special Apple Value Added Services entitlements, merchant terminal integration, and is a completely different use case | Student IDs use QR codes for verification. NFC tap-to-verify is out of scope and requires hardware ecosystem that schools don't have |
| Pass analytics dashboards | Raw event data is captured (device registrations, callbacks), but building analytics/reporting UI is a v1.5+ concern | Log all lifecycle events to database. Expose raw counts via API. Defer visualization |
| Offline pass generation | Generating passes without network access (e.g., for Google Wallet which requires API calls) | Always require network. Apple .pkpass can technically be generated offline, but Google cannot. Simpler to require connectivity for both |

## Feature Dependencies

```
Tenant CRUD API
  |-> Per-tenant API keys (keys belong to tenants)
  |-> Per-tenant Apple signing credentials (certs belong to tenants)
  |-> Per-tenant Google service account (credentials belong to tenants)
  |-> Theme system (themes belong to tenants)

Theme system
  |-> Theme-controlled field mapping (mapping is part of theme definition)
  |-> Theme-controlled visual styling (colors/images are part of theme)
  |-> Image handling (images referenced by themes)

Per-tenant Apple signing credentials + Theme field mapping
  |-> Apple .pkpass generation (needs both cert AND layout)

Per-tenant Google service account + Theme field mapping
  |-> Google Wallet pass generation (needs both auth AND layout)

Apple .pkpass generation + Google Wallet pass generation
  |-> Pass creation API (orchestrates both, returns dual links)

Pass creation API
  |-> Time-limited download links (generated on create)

Apple device registration endpoints (callbacks)
  |-> Pass update flow for Apple (must know which devices to push to)

APNs push notification capability
  |-> Pass update flow for Apple (push triggers device to fetch)

Google Wallet API PATCH
  |-> Pass update flow for Google (simpler, just API call)

Pass update flow (both platforms)
  |-> Pass deletion/voiding (deletion is a special update: void + notify)
  |-> Validity extension (extension is a special update: change dates + notify)

Apple device registration + Google callbacks
  |-> Pass status tracking (installed/removed events come from callbacks)

Pass status tracking
  |-> Webhook notifications to SIS (fires on tracked state changes)

Theme system + Image handling
  |-> Automatic image processing (processes images for theme requirements)
```

## MVP Recommendation

### Phase 1: Foundation + Generation (must ship together)

1. **Tenant management with credential storage** -- everything builds on this
2. **Per-tenant API key authentication** -- gates all API access
3. **Theme/template system with JSON definitions and validation** -- defines pass layout
4. **Apple Wallet .pkpass generation** -- highest complexity, start here
5. **Google Wallet pass generation** -- different paradigm, parallel workstream
6. **Pass creation API with dual-platform orchestration** -- the core product flow
7. **Time-limited download link generation** -- completes the create flow

### Phase 2: Lifecycle (ship shortly after Phase 1)

8. **Apple Wallet web service API (all 5+1 endpoints)** -- required for Apple pass updates
9. **APNs push notification integration** -- makes Apple updates actually work
10. **Google Wallet callback endpoint** -- tracks Google pass lifecycle
11. **Pass update API (data changes)** -- both platforms, triggered by single call
12. **Pass deletion/voiding API** -- student departures are day-one needs
13. **Pass expiration handling** -- school year validity is fundamental
14. **Pass status tracking** -- basic lifecycle state per pass

### Defer to v1.1

- **Batch operations**: Schools can call single-pass API in a loop initially. Optimize when scale demands it
- **Validity extension workflow**: Special case of update. Build after update flow is proven
- **Pass re-download link generation**: Edge case. Workaround: delete and recreate pass
- **Automatic image processing**: v1.0 requires images in correct dimensions per theme docs

### Defer to v1.5+

- **Webhook notifications to SIS**: SIS can poll pass status endpoint initially
- **Credential health monitoring**: Operational concern, not product-critical for launch
- **Theme inheritance / base themes**: Start with flat themes, add inheritance when managing many schools
- **Admin web UI**: After API contract is stable and battle-tested
- **Pass analytics**: After raw event capture is proven

### Defer to v2.0+

- **Multi-language support**: Only if international school deployments demand it
- **Theme editor with live preview**: Only after theme JSON format is stable
- **Self-service tenant onboarding**: Only after operational processes are well-understood

## Complexity Assessment Summary

| Complexity | Count | Key Items |
|------------|-------|-----------|
| **High** | 7 | .pkpass generation (signing/packaging), dual-platform abstraction, Apple web service callbacks (5 endpoints), APNs push integration, per-tenant Apple cert management, tenant data isolation, dual-platform update propagation |
| **Medium** | 15 | Google Wallet generation, field mapping system, download links, image handling, credential management, batch ops, webhooks, Google callbacks, API key management, pass serving endpoint, changed passes query, image processing, pass status tracking, pass creation API, theme definitions |
| **Low** | 11 | QR embedding, expiration handling, theme-to-tenant assignment, visual styling config, error responses, API versioning, error logging endpoint, device unregistration, request validation, health check, theme validation, credential health check, theme inheritance |

## Sources

- Apple Wallet Passes: Pass Design and Creation (developer.apple.com, fetched 2026-03-03) -- HIGH confidence
  - Pass types: generic (used for IDs), boardingPass, coupon, eventTicket, storeCard
  - Field structure: headerFields, primaryFields, secondaryFields, auxiliaryFields, backFields
  - Image types: icon (29x29), logo (160x50), strip (375x98-144), thumbnail (90x90), background (180x220), footer (286x15) at 1x/2x/3x
  - Barcode formats: QR, PDF417, Aztec, Code128
  - Colors: backgroundColor, foregroundColor, labelColor in rgb() format
  - Package: pass.json + manifest.json + signature + images in ZIP renamed to .pkpass
  - Required keys: formatVersion, passTypeIdentifier, serialNumber, teamIdentifier, organizationName, description

- Apple Wallet Passes: Updating a Pass (developer.apple.com, fetched 2026-03-03) -- HIGH confidence
  - Web service API: 5 required endpoints (register, unregister, changed serials, latest pass, log)
  - Push flow: server pushes empty payload -> device queries changed serials -> device fetches latest pass
  - Database schema: devices (deviceLibraryId -> pushToken), passes (passTypeId+serial -> data+updateTag), registrations (device <-> pass)
  - Update tags: opaque tokens for incremental change tracking
  - If-Modified-Since support on pass serving endpoint for 304 responses
  - Authentication: device sends authenticationToken from pass.json in Authorization header

- Google Wallet API (training data, verified patterns) -- MEDIUM confidence
  - Class/Object model: Class = template definition, Object = individual pass instance
  - Generic pass type suitable for student/employee IDs
  - REST API for CRUD on classes and objects
  - JWT-based "Add to Google Wallet" save links with configurable expiry
  - Automatic update propagation when objects are PATCHed via API
  - Callback support for save/delete lifecycle events
  - Service account authentication via Google Cloud IAM
  - Note: Google Wallet specifics should be verified with official docs during implementation

- Competitor platforms (training data) -- MEDIUM confidence
  - PassKit, Passcreator, Wallet Passes, PassSlot -- commercial platforms in this space
  - Common patterns: template systems, multi-tenant, REST APIs, analytics
  - ID-focused platforms emphasize: update workflows, credential management, bulk operations
