# Domain Pitfalls

**Domain:** Multi-tenant wallet pass generation (Apple Wallet + Google Wallet) for student IDs
**Researched:** 2026-03-03
**Confidence note:** Based on training data for Apple Wallet PassKit and Google Wallet API. Web verification tools were unavailable during research. Recommend verifying certificate/API specifics against current Apple and Google documentation before implementation.

---

## Critical Pitfalls

Mistakes that cause rewrites, production failures, or security incidents.

---

### Pitfall 1: Apple Pass Signing Chain Errors

**What goes wrong:** The .pkpass file is a signed ZIP archive. Apple Wallet silently rejects passes with incorrect signing. The signing chain requires three elements in exact order: your Pass Type ID certificate, your private key, and the Apple WWDR (Worldwide Developer Relations) intermediate certificate. Missing or using the wrong WWDR certificate (Apple has issued multiple versions, including G1 through G4), using an expired certificate, or incorrect ordering causes passes that download but never open in Wallet -- with zero error feedback to the user.

**Why it happens:** Apple provides no meaningful error messages when a pass fails to open. The device simply shows "Pass could not be added" or silently fails. Developers test with self-signed or development certificates, then discover production signing works differently. The WWDR intermediate certificate has changed multiple times (G4 is current as of 2024), and old tutorials reference obsolete versions.

**Consequences:** Passes appear to generate correctly server-side but fail silently on devices. Debugging requires examining the pass binary, the certificate chain, and testing on physical devices (Simulator behavior differs). Can block an entire launch.

**Warning signs:**
- Passes work in development/testing but fail on customer devices
- "Pass could not be added" with no server-side error
- Passes work on some iOS versions but not others (WWDR cert version mismatch)
- `openssl` verification passes but Wallet still rejects

**Prevention:**
- Build a signing verification step into the pass generation pipeline that validates the full chain (`openssl cms -verify`) before serving the pass
- Pin the exact WWDR certificate version in your deployment (do NOT download dynamically from Apple)
- Store the certificate chain as environment/secret config, not bundled in code
- Build an automated integration test that generates a pass and validates its signature against the same verification that Apple Wallet uses
- Test on PHYSICAL devices across at least two iOS versions before going live

**Phase relevance:** Must be addressed in the first phase (core pass generation). This is the single most common failure mode in Apple Wallet projects.

---

### Pitfall 2: Pass Type ID vs Team ID Confusion

**What goes wrong:** Apple requires a `passTypeIdentifier` (e.g., `pass.com.yourcompany.studentid`) and a `teamIdentifier` in every pass. In a multi-tenant system, the question is: one Pass Type ID per school (tenant) or one shared Pass Type ID? The certificate used to sign the pass MUST match the `passTypeIdentifier` in the pass.json. If you use per-tenant Pass Type IDs, each tenant needs its own certificate. If you use a shared Pass Type ID, all tenants share one certificate but lose the ability to have separate APNs push topics.

**Why it happens:** The Apple documentation is clear in isolation but does not address multi-tenant patterns. Developers often start with a single Pass Type ID, then discover they cannot send targeted push updates (push notifications for pass updates go to a topic derived from the Pass Type ID). Alternatively, they start with per-tenant IDs and discover the operational burden of managing dozens or hundreds of Apple certificates.

**Consequences:** Architecture locked into a credential model that either limits push notification targeting or creates unsustainable certificate management overhead. Switching models later requires re-issuing all existing passes.

**Warning signs:**
- Uncertainty about whether to use one or many Pass Type IDs
- Push notifications updating wrong tenants' passes
- Certificate management becoming unmanageable at 10+ tenants

**Prevention:**
- The PROJECT.md already plans for per-school credentials -- this is the correct starting point for tenant isolation
- Design the credential store abstractly from day one: each tenant has a `signing_config` that references a Pass Type ID + certificate pair
- Plan the migration path to shared credentials: document what would need to change (Pass Type ID in pass.json, certificate reference, APNs topic)
- Consider a "credential pool" architecture: tenants reference a credential set (which could be per-school, per-city, or platform-wide) rather than owning credentials directly

**Phase relevance:** Architecture decision needed in phase 1, but the abstraction layer that enables future credential consolidation should be designed upfront even if not implemented until later.

---

### Pitfall 3: Apple Callback Protocol (Web Service API) Implemented Incorrectly

**What goes wrong:** Apple Wallet devices communicate with your server through a specific REST API (the "web service" interface). The device registers for updates, requests the latest pass version, and unregisters when the pass is removed. The exact URL structure, HTTP methods, response codes, and headers are rigidly specified. Getting any of these wrong means pass updates silently stop working.

**Why it happens:** The callback protocol requires implementing five specific endpoints:
1. `POST /v1/devices/{deviceLibraryIdentifier}/registrations/{passTypeIdentifier}/{serialNumber}` - device registration
2. `GET /v1/devices/{deviceLibraryIdentifier}/registrations/{passTypeIdentifier}` - list updated passes
3. `GET /v1/passes/{passTypeIdentifier}/{serialNumber}` - get latest pass
4. `DELETE /v1/devices/{deviceLibraryIdentifier}/registrations/{passTypeIdentifier}/{serialNumber}` - unregister
5. `POST /v1/log` - logging

Each has specific authentication requirements (the `authenticationToken` from pass.json must be sent as `ApplePass {token}`), specific response codes (e.g., 200 vs 204 vs 304), and the `If-Modified-Since` / `Last-Modified` header dance for the pass delivery endpoint. Most developers implement these endpoints casually, missing edge cases.

**Consequences:** Passes install fine initially but never update. When student data changes (name correction, yearly validity extension), the pass on the device remains stale. Users must manually delete and re-add the pass, which destroys the user experience.

**Warning signs:**
- Pass updates work in testing (manual download) but not via push
- Device registrations appear in the database but updates never trigger
- Apple's log endpoint receives errors you never see
- The `authenticationToken` in pass.json does not match what your server expects

**Prevention:**
- Implement the log endpoint (`POST /v1/log`) FIRST -- Apple devices send error logs here, and this is your only debugging channel
- Build a conformance test suite that simulates the exact Apple device callback sequence
- Use the `authenticationToken` from pass.json consistently -- it must be unique per pass and stored in your database
- Return exact HTTP status codes: 200 for success with body, 204 for success without body, 304 for not modified, 401 for auth failure
- The `webServiceURL` in pass.json must be HTTPS and must NOT include a trailing slash
- Store device registrations in a many-to-many table (one device can have many passes, one pass can be on many devices)

**Phase relevance:** Must be implemented in the pass update phase (likely phase 2). Design the database schema for device registrations in phase 1.

---

### Pitfall 4: Google Wallet Class vs Object Model Misunderstood

**What goes wrong:** Google Wallet uses a two-level model: a "Class" defines the template/layout, and "Objects" are individual pass instances. Developers either create one Class per pass (wasting resources and hitting quota limits) or one Class for everything (losing the ability to customize per-school). The Class ID and Object ID must be globally unique within your issuer account, and once created, Classes and Objects cannot be deleted -- only archived.

**Why it happens:** The Class/Object distinction does not map intuitively to most developers' mental models. Apple Wallet has no equivalent concept (each .pkpass is self-contained). Developers coming from Apple first often treat Google Wallet as "just generate a different format" and miss the state management implications.

**Consequences:**
- Creating too many Classes hits Google's rate limits and quota
- Using too few Classes means all schools share visual layout and cannot be independently updated
- IDs that are not globally unique cause silent overwrites of other tenants' passes
- Attempting to "delete and recreate" a pass fails because Google does not support hard deletion

**Warning signs:**
- Google API returning 409 Conflict errors
- Pass layouts unexpectedly changing across tenants
- Quota exceeded errors during normal operation
- Attempting DELETE calls and getting 404 or 405 responses

**Prevention:**
- Map one Google Wallet Class per school theme (not per pass, not per school). This aligns with the project's theme system
- Use a deterministic ID scheme: `{issuer_id}.{tenant_id}.{theme_id}` for Classes, `{issuer_id}.{tenant_id}.{pass_id}` for Objects
- Build a Class cache: check if a Class exists before creating, update if it does
- Never attempt to delete Classes or Objects -- use state field to mark as inactive/expired
- Design the ID scheme before writing any Google Wallet code; changing IDs later is impossible without re-issuing all passes

**Phase relevance:** Architecture decision required in phase 1. The ID naming scheme is foundational and cannot be changed later.

---

### Pitfall 5: Credential Security in Multi-Tenant Systems

**What goes wrong:** Each tenant has Apple certificates (.p12 files with private keys) and Google service account JSON files. These are the most sensitive assets in the system. Common failures: storing credentials in the database as plaintext blobs, including credentials in application logs, exposing credentials through API responses, or failing to isolate credentials between tenants so that a bug in tenant A's flow could use tenant B's signing certificate.

**Why it happens:** The path of least resistance is storing credential files in a database blob or filesystem directory. During development, credentials are often passed around as files. The multi-tenant dimension adds complexity: you need to load the right credential for the right tenant on every request, and any confusion in this lookup is a security incident.

**Consequences:** Leaked signing credentials allow an attacker to forge passes that appear to come from a legitimate school. Leaked Google service account keys allow full access to that school's Google Wallet integration. Cross-tenant credential confusion means passes signed with the wrong school's identity.

**Warning signs:**
- Credentials stored in database without encryption
- Credential file paths appearing in error logs
- No test verifying tenant isolation of credentials
- Loading credentials from disk on every request (performance and security)

**Prevention:**
- Encrypt credentials at rest using a key management approach (even a simple envelope encryption with a master key is better than plaintext)
- Load and cache credentials per-tenant at startup or first use, never per-request from disk
- The credential lookup must use the tenant ID from the authenticated API key, NEVER from request body parameters (a tenant could send another tenant's ID)
- Add an integration test that verifies: tenant A's API key cannot generate a pass with tenant B's credentials
- Consider a dedicated credential service/module with a strict interface: `getAppleCertificate(tenantId)` and `getGoogleServiceAccount(tenantId)` -- no other access pattern allowed
- Log credential usage (which tenant, which operation) but NEVER log credential content
- Apple .p12 files contain private keys -- store the passphrase separately from the .p12 file

**Phase relevance:** Must be addressed in the multi-tenant foundation phase (phase 1). Retrofitting security around credentials is significantly harder than building it in.

---

### Pitfall 6: .pkpass File Structure Errors

**What goes wrong:** A .pkpass file is a ZIP archive with a specific structure. The `pass.json` file must be at the root of the ZIP (not in a subdirectory). The `manifest.json` must contain SHA-1 hashes of every file in the archive. The `signature` file must sign the manifest. Images must be at specific names (`icon.png`, `icon@2x.png`, `icon@3x.png`, `logo.png`, `strip.png`, etc.) and follow specific size constraints. Getting any of this wrong results in silent rejection.

**Why it happens:** ZIP libraries in different languages handle directory structure differently. Some add a root directory by default. Image naming and sizing requirements differ between pass styles (generic, boardingPass, storeCard, etc.). The manifest hash must be SHA-1 (not SHA-256), which is counterintuitive given SHA-1's deprecation elsewhere.

**Consequences:** Passes fail to install on devices with no meaningful error. The failure mode is identical to signing failures, making debugging doubly difficult.

**Warning signs:**
- Passes work on some devices/OS versions but not others
- Adding a new image field breaks existing passes
- Manifest generation code manually listing files instead of enumerating the archive
- Using a ZIP library without verifying the internal path structure

**Prevention:**
- Build the .pkpass generation as a deterministic pipeline: create temp directory, write pass.json, copy images with exact names, generate manifest by hashing every file, sign manifest, ZIP with no root directory
- Validate the manifest against the actual ZIP contents as a post-generation step
- Pin image dimensions in the theme system: the theme JSON should specify which image slots to use and enforce size constraints before generation
- Use the `generic` pass style for student IDs -- it is the most flexible and maps well to ID cards
- Write a unit test that unpacks a generated .pkpass, verifies the ZIP structure, validates manifest hashes, and checks that pass.json conforms to Apple's schema

**Phase relevance:** Core phase 1 implementation. Build the generation pipeline with validation from the start.

---

## Moderate Pitfalls

---

### Pitfall 7: Push Notification Complexity for Pass Updates

**What goes wrong:** When student data changes, the backend must notify Apple devices to re-fetch the pass. This requires sending an APNs (Apple Push Notification service) push to each registered device. The push uses a different certificate or key than pass signing (APNs auth key or APNs certificate), the push topic must match the Pass Type ID, and the push payload is intentionally empty (just a signal to the device to call your web service). Developers often conflate pass signing credentials with push credentials, use the wrong push topic, or send a non-empty payload.

**Why it happens:** Apple's push notification system for passes is distinct from the regular APNs used for app notifications, yet uses the same infrastructure. The documentation for pass push notifications is separate from the main APNs docs. The push payload being empty (literally `{}`) is surprising and poorly documented.

**Prevention:**
- Use APNs auth keys (p8 files) instead of APNs certificates for push -- they do not expire (unlike certificates which expire yearly) and one key works across all Pass Type IDs
- Store the APNs push token from device registration, NOT the pass serial number, as the push target
- Send an empty JSON object `{}` as the push body
- Implement exponential backoff and handle APNs feedback for removed devices
- Consider batching push notifications: when a school updates many students at once, throttle APNs calls

**Phase relevance:** Phase 2 (pass updates). Must have the device registration database schema from phase 1.

---

### Pitfall 8: Google Wallet JWT Signing vs REST API Confusion

**What goes wrong:** Google Wallet supports two integration methods: (1) JWT-based "Save to Google Wallet" links where you sign a JWT containing the pass data, and (2) REST API where you create the Class/Object server-side and generate a thin JWT link. Developers often mix these approaches inconsistently, or build entirely on JWT-only (which means pass state only exists in the JWT, not on Google's servers, making updates impossible).

**Why it happens:** Google's documentation presents both approaches. The JWT-only method is simpler for one-off passes but does not support server-initiated updates. For a student ID system that needs to push updates (name changes, yearly renewals), the REST API method is required.

**Prevention:**
- Use the REST API approach: create Classes and Objects via the API, then generate a JWT link pointing to the existing Object ID
- Store the Google Wallet Object ID in your database alongside the pass record
- When pass data changes, update the Object via REST API -- the pass on the user's device updates automatically (no push notification needed, unlike Apple)
- The JWT for the "Add to Google Wallet" link should reference the Object ID, not contain all the pass data
- Note: Google Wallet updates are eventually consistent (can take minutes to propagate to devices)

**Phase relevance:** Architecture decision in phase 1. Must choose REST API approach from the start.

---

### Pitfall 9: Time-Limited Download Links That Break

**What goes wrong:** The project requires time-limited download links. Common implementation mistakes: using predictable tokens (sequential IDs, simple base64 of pass ID), not handling the case where a link expires but the user bookmarked it, or signing URLs with a key that rotates and invalidates all outstanding links.

**Why it happens:** URL signing is deceptively simple in concept but has many edge cases. The "time-limited" requirement interacts with the user experience: a school management system generates links and potentially emails them to students. If the link expires before the student opens their email, they get a broken link with no recovery path.

**Prevention:**
- Use cryptographically random tokens (UUID v4 or similar), not derived from pass data
- Store link metadata in the database: token, pass ID, created_at, expires_at, used_at
- Provide a clear error page when a link expires, with instructions for the school to generate a new one
- Consider a "refresh" mechanism: if an expired link is accessed, the school management system can be notified via webhook to generate a new link
- Set expiration to hours (not minutes) for initial distribution, with the understanding that the pass itself is what matters, not the link
- Apple and Google links are separate: generate one of each, return both in the API response

**Phase relevance:** Phase 1 implementation detail. Simple but must be designed correctly from the start.

---

### Pitfall 10: Theme System That Cannot Map to Both Wallet Formats

**What goes wrong:** Apple Wallet and Google Wallet have fundamentally different layout models. Apple uses predefined pass styles (generic, boardingPass, etc.) with fixed field positions (headerFields, primaryFields, secondaryFields, auxiliaryFields, backFields). Google Wallet uses a more flexible but different template system with rows and sections. A theme JSON designed around one format cannot easily map to the other.

**Why it happens:** Developers design the theme system around whichever wallet format they implement first, then discover the other format has incompatible layout constraints. Apple's field positions are fixed (you cannot reorder headerFields and primaryFields), while Google's layout is more flexible but has its own constraints.

**Prevention:**
- Design the theme JSON as an abstract definition: "this field goes in position X with style Y" -- then have per-format renderers that map abstract positions to Apple/Google specific positions
- Define a canonical set of positions: `header`, `primary`, `secondary`, `auxiliary`, `back` -- these map naturally to Apple's model and can be translated to Google's rows
- Keep image specifications abstract in the theme: `logo`, `strip`, `thumbnail` -- with per-format image processing (Apple requires specific pixel dimensions, Google uses different aspect ratios)
- Build both renderers in parallel from the start, not sequentially -- designing for one format first will bias the abstraction

**Phase relevance:** Phase 1 architecture. The theme abstraction is foundational and directly affects how both wallet formats are generated.

---

### Pitfall 11: Certificate Expiration and Rotation

**What goes wrong:** Apple Pass Type ID certificates expire after one year. When a certificate expires, you can still use existing passes (they continue to work in Wallet), but you cannot sign new passes or push updates. In a multi-tenant system with dozens of schools, tracking certificate expiration across all tenants is an operational nightmare.

**Why it happens:** Certificate expiration is easy to forget in development and staging. Production certificates are set up once and work for a year. The expiration hits without warning unless you build monitoring.

**Prevention:**
- Store certificate expiration date in the tenant configuration and check it on every signing operation
- Build an alerting mechanism: warn at 60 days, 30 days, and 7 days before expiration
- Expose a health/status API endpoint that returns the certificate status for all tenants
- Document the certificate renewal process as an operational runbook
- When a certificate is renewed, existing passes continue to work -- you do NOT need to re-sign existing passes (they are verified at install time, not on every display)
- For Google service accounts, keys can be rotated without a fixed expiration, but plan for key rotation anyway

**Phase relevance:** Operational concern to design for in phase 1 (store expiry metadata), implement monitoring in a later phase.

---

### Pitfall 12: Pass Serial Number and Identifier Collisions

**What goes wrong:** Every Apple pass needs a unique `serialNumber` combined with `passTypeIdentifier`. Every Google pass needs a globally unique Object ID. In a multi-tenant system, if two schools happen to have a student with ID "12345" and the serial number is derived from the student ID without tenant scoping, you get collisions that overwrite passes or cause cryptic errors.

**Why it happens:** Developers use "obvious" identifiers (student number, database row ID) as serial numbers without considering multi-tenant uniqueness requirements.

**Prevention:**
- Generate serial numbers as `{tenant_id}_{pass_uuid}` or use UUIDs directly
- Never use student-facing identifiers (student number, shortcode) as serial numbers
- For Google Wallet, prepend the issuer ID: `{issuer_id}.{tenant_id}_{pass_uuid}`
- Add a unique constraint in the database on `(tenant_id, serial_number)` as a safety net
- The serial number is visible in pass.json but not displayed to users, so aesthetics do not matter

**Phase relevance:** Phase 1 database schema design. Trivial to get right upfront, extremely painful to change later.

---

## Minor Pitfalls

---

### Pitfall 13: Apple Pass Image DPI and Size Requirements

**What goes wrong:** Apple requires images at 1x, 2x, and 3x resolutions with specific naming (`icon.png`, `icon@2x.png`, `icon@3x.png`). If images are missing or wrong size, passes may display incorrectly or fail to install on certain devices. The `strip` image is particularly tricky -- its display depends on the pass style and iOS version.

**Prevention:**
- Define exact pixel dimensions per image slot in the theme system
- Validate image dimensions before including in the .pkpass
- Generate 1x/2x/3x from a high-resolution source image using server-side image processing
- For student ID passes using the `generic` style: focus on `logo` (for the school logo) and `thumbnail` (for the student photo, if applicable)
- The icon is required (Wallet uses it in notifications and the pass list)

**Phase relevance:** Phase 1 pass generation. Include image validation in the pipeline.

---

### Pitfall 14: Testing Without Physical Devices

**What goes wrong:** The iOS Simulator can add passes but does not fully replicate real device behavior (push notifications, callback timing, visual rendering differences). Android emulators often lack Google Play Services, making Google Wallet testing impossible.

**Prevention:**
- Maintain at least one physical iOS device and one physical Android device for integration testing
- Use Apple's PassKit validation tool (`signpass` from the Apple developer resources) for structural validation
- For Google Wallet, use the "test" issuer mode before going to production
- Build a local test harness that validates .pkpass structure without needing a device for unit tests
- Real device testing is mandatory before each release; do not rely solely on automated tests

**Phase relevance:** All phases. Set up the test device workflow before phase 1 implementation begins.

---

### Pitfall 15: Ignoring Pass Deletion and Revocation

**What goes wrong:** When a student leaves a school or a pass should be invalidated, simply deleting the database record is insufficient. The pass remains on the user's device. For Apple, you must push an update that the device will fetch, and then your server returns a 401 (causing the device to show the pass as "expired" or display an error). For Google, you update the Object state to `EXPIRED` or `INACTIVE`. Developers often implement deletion as a database operation only.

**Prevention:**
- Pass deletion is a multi-step workflow: mark as deleted in database, push update to Apple devices, update Google Object state, then optionally purge the database record after a retention period
- For Apple: when the device requests the pass after deletion, return 401 Unauthorized -- this causes the device to invalidate the pass
- For Google: PATCH the Object with `state: "EXPIRED"` or `state: "INACTIVE"`
- Keep a soft-delete record for a retention period to handle late-arriving device registrations or sync delays
- Expose deletion status in the API response so the calling SIS knows whether device-side invalidation succeeded

**Phase relevance:** Phase 2 or 3 (pass lifecycle management). Design the soft-delete schema in phase 1.

---

## Phase-Specific Warnings

| Phase Topic | Likely Pitfall | Mitigation |
|-------------|---------------|------------|
| Core pass generation (Phase 1) | Signing chain errors, .pkpass structure | Build validation pipeline that checks pass before serving; test on physical devices |
| Multi-tenant foundation (Phase 1) | Credential isolation, ID collisions | Strict tenant-scoped credential lookup; UUID-based serial numbers; tenant isolation tests |
| Theme system (Phase 1) | Single-format bias in theme abstraction | Design abstract theme model and build both Apple/Google renderers in parallel |
| Apple callback protocol (Phase 2) | Silent failures in web service endpoints | Implement log endpoint first; build conformance test suite |
| Push notifications (Phase 2) | Wrong credentials/topic for APNs, empty payload | Use APNs auth keys (p8); verify topic matches Pass Type ID; empty payload `{}` |
| Google Wallet updates (Phase 2) | JWT-only approach blocking updates | Use REST API from day one; store Object IDs |
| Pass deletion/revocation (Phase 2-3) | Database-only deletion leaving passes on devices | Multi-step deletion workflow; Apple 401 response; Google state update |
| Certificate rotation (Operations) | Expired certificates blocking new pass creation | Store expiry metadata; build monitoring and alerting; document renewal runbook |
| Download links (Phase 1) | Predictable tokens, ungraceful expiration | Cryptographic tokens; clear error pages; reasonable expiration window |
| Scale to many tenants (Phase 3+) | Certificate management overhead | Abstract credential store supporting per-tenant and shared models |

---

## Sources

- Apple Developer Documentation: Wallet Passes (developer.apple.com/documentation/walletpasses) -- MEDIUM confidence (based on training data, not verified against current docs)
- Apple Developer Documentation: PassKit Web Service Reference -- MEDIUM confidence
- Google Wallet API Documentation (developers.google.com/wallet) -- MEDIUM confidence (based on training data, not verified against current docs)
- General domain knowledge from wallet pass generation ecosystem -- MEDIUM confidence

**Note:** Web research tools were unavailable during this research session. All findings are based on training data knowledge of Apple PassKit and Google Wallet APIs. Recommend verifying critical implementation details (especially certificate chain requirements, WWDR certificate version, and Google Wallet API specifics) against current official documentation before implementation.
