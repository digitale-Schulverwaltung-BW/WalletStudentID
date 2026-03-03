# Architecture Patterns

**Domain:** Multi-tenant wallet pass generation (Apple Wallet + Google Wallet) for student IDs
**Researched:** 2026-03-03
**Overall Confidence:** MEDIUM (based on training data; unable to verify against live Apple/Google docs in this session)

## Recommended Architecture

A layered backend API with clear separation between tenant management, pass generation (Apple vs Google), credential storage, callback handling, and download link management. The system is structured around the fundamental asymmetry between Apple and Google's wallet architectures: Apple requires server-side pass file construction and signing (.pkpass), while Google requires API calls to Google's servers to create pass classes and objects.

```
                    School Management Systems (SIS)
                              |
                         [API Gateway]
                     API Key Auth + Tenant Resolution
                              |
                    +--------------------+
                    |    Pass Service    |
                    | (Orchestration)    |
                    +--------------------+
                     /        |         \
            +--------+  +---------+  +------------+
            | Apple  |  | Google  |  | Theme      |
            | Pass   |  | Wallet  |  | Engine     |
            | Builder|  | Client  |  | (JSON->    |
            | (.pkpass)|  | (API)  |  |  layout)   |
            +--------+  +---------+  +------------+
                 |            |             |
            +--------+  +---------+        |
            | Signing|  | Google  |        |
            | Service|  | Wallet  |        |
            | (certs)|  | API     |        |
            +--------+  +---------+        |
                 \           |            /
                  +----------+-----------+
                  |    Credential Vault   |
                  | (per-tenant certs &   |
                  |  service accounts)    |
                  +-----------------------+
                              |
                  +-----------------------+
                  |      Database         |
                  | Tenants, Passes,      |
                  | Devices, Themes       |
                  +-----------------------+
                              |
              +---------------+----------------+
              |                                |
     +------------------+           +-------------------+
     | Apple Callback   |           | Google Callback   |
     | Web Service      |           | Webhook Handler   |
     | (device reg,     |           | (pass state       |
     |  serial lookup,  |           |  updates)         |
     |  push updates)   |           |                   |
     +------------------+           +-------------------+
```

### Component Boundaries

| Component | Responsibility | Communicates With |
|-----------|---------------|-------------------|
| **API Gateway / Router** | Authentication (API key validation), tenant resolution, request routing, rate limiting | All inbound HTTP -> Pass Service |
| **Pass Service (Orchestrator)** | CRUD operations on passes; coordinates theme resolution, pass building, download link creation; handles update/delete lifecycle | Theme Engine, Apple Pass Builder, Google Wallet Client, Database, Download Link Service |
| **Apple Pass Builder** | Constructs .pkpass bundles (manifest, pass.json, images, signature) | Signing Service, Theme Engine, Credential Vault |
| **Google Wallet Client** | Creates/updates/disables pass classes and pass objects via Google Wallet REST API | Google Wallet API (external), Credential Vault |
| **Theme Engine** | Resolves theme JSON to platform-specific pass layouts; maps student data fields to pass fields; resolves images | Pass Service (provides student data + theme ref) |
| **Signing Service** | Loads Apple certificates per-tenant; signs .pkpass manifests; handles certificate lifecycle | Credential Vault, Apple Pass Builder |
| **Credential Vault** | Stores and retrieves per-tenant Apple certificates (PEM/P12) and Google service account JSON; encryption at rest | All services needing credentials |
| **Download Link Service** | Generates time-limited signed URLs for .pkpass file download; validates/expires links | Pass Service, Object Storage (for .pkpass files) |
| **Apple Callback Web Service** | Implements Apple's required web service endpoints (device registration, pass delivery, serial number listing, log collection) | Database (device registry, pass lookup), APNs (push notifications) |
| **Google Callback Handler** | Receives Google Wallet webhook notifications for pass save/delete events | Database (pass state updates) |
| **Database** | Stores tenants, passes, device registrations, themes metadata, download links | All services |
| **Object Storage** | Stores generated .pkpass files and theme image assets | Apple Pass Builder (writes), Download Link Service (reads) |

### Data Flow

#### Pass Creation Flow (Primary Flow)

```
1. SIS -> POST /api/v1/passes
   Body: { student data, theme_id }
   Header: X-API-Key: <school-api-key>

2. API Gateway:
   - Validate API key -> resolve tenant_id
   - Attach tenant context to request

3. Pass Service:
   a. Validate student data against schema
   b. Resolve theme (tenant_id + theme_id -> theme JSON)
   c. Store pass record in DB (status: "generating")
   d. Generate pass_serial (UUID)

4. Fork: Apple + Google generation (can be parallel)

   4a. Apple Pass Builder:
       i.   Load theme -> map fields to pass.json structure
       ii.  Download/resolve images from theme image URLs
       iii. Build pass.json with student data
       iv.  Create manifest.json (SHA1 hashes of all files)
       v.   Load tenant Apple certificate from Credential Vault
       vi.  Sign manifest -> signature file (PKCS#7 detached)
       vii. Package into .pkpass (ZIP with specific structure)
       viii.Store .pkpass in Object Storage
       ix.  Generate time-limited download URL

   4b. Google Wallet Client:
       i.   Load Google service account from Credential Vault
       ii.  Create/update PassClass if needed (defines shared layout)
       iii. Create PassObject (student-specific data)
       iv.  Generate "Add to Google Wallet" JWT/URL
       (Note: Google does NOT use file downloads; it uses signed JWTs
        that link to Google's servers)

5. Pass Service:
   a. Update DB record (status: "active", store both URLs)
   b. Return response with:
      - apple_download_url (time-limited link to .pkpass)
      - google_wallet_url (Add to Google Wallet link)
      - pass_id, serial, expiry info
```

#### Apple Callback Flow (Device Registration + Updates)

Apple Wallet requires a **web service** at a URL embedded in every pass. This is one of the most architecturally significant requirements. The base URL is set in the pass.json `webServiceURL` field.

```
Required Apple Web Service Endpoints:
  POST   /v1/devices/{deviceLibraryIdentifier}/registrations/{passTypeIdentifier}/{serialNumber}
  DELETE /v1/devices/{deviceLibraryIdentifier}/registrations/{passTypeIdentifier}/{serialNumber}
  GET    /v1/devices/{deviceLibraryIdentifier}/registrations/{passTypeIdentifier}
  GET    /v1/passes/{passTypeIdentifier}/{serialNumber}
  POST   /v1/log

Flow when a student adds a pass to Apple Wallet:
1. Wallet app calls POST .../registrations/... with device token
2. Server stores device registration (device_id <-> pass_serial)
3. When pass data changes (SIS calls update API):
   a. Pass Service rebuilds .pkpass with new data
   b. Pass Service sends push notification via APNs to registered devices
   c. Wallet app receives push -> calls GET .../registrations/...
      to check for updated serials (using If-Modified-Since)
   d. Wallet app calls GET .../passes/.../serial to download updated .pkpass
```

**Critical architectural implication:** The Apple callback web service URL must be publicly accessible and stable. Every pass ever issued contains this URL. Changing it invalidates all outstanding passes. This URL should be on a dedicated, version-stable path.

#### Google Wallet Update Flow

```
Google Wallet updates are simpler — server-initiated:
1. SIS calls PUT /api/v1/passes/{id}
2. Pass Service updates DB
3. Google Wallet Client calls Google Wallet API to PATCH the PassObject
4. Google automatically pushes update to user's device
   (No callback protocol needed for updates — Google handles delivery)

Google Wallet callbacks (optional):
- Google can send webhook notifications when users save or delete passes
- Used for tracking, not for triggering updates
```

#### Pass Deletion Flow

```
1. SIS -> DELETE /api/v1/passes/{id}

2. Pass Service:
   a. Mark pass as "revoked" in DB
   b. Apple: Send push notification -> device fetches update ->
      server returns 401 (auth token removed) causing pass to show as "unavailable"
      OR: rebuild pass with voided appearance
   c. Google: Call Google Wallet API to update PassObject state to "inactive"/"expired"
   d. Delete .pkpass from Object Storage
   e. Invalidate any active download links
```

## Patterns to Follow

### Pattern 1: Platform Adapter Pattern

**What:** Abstract Apple and Google wallet operations behind a common interface, with platform-specific adapters.
**When:** Every pass operation (create, update, delete) needs platform-specific logic.
**Why:** The two platforms have fundamentally different models (file-based vs API-based), but the orchestration layer should not care.

```typescript
// Common interface
interface WalletPlatformAdapter {
  createPass(passData: PassRecord, theme: ResolvedTheme, credentials: TenantCredentials): Promise<PlatformPassResult>;
  updatePass(passData: PassRecord, theme: ResolvedTheme, credentials: TenantCredentials): Promise<PlatformPassResult>;
  deletePass(passData: PassRecord, credentials: TenantCredentials): Promise<void>;
}

// Apple adapter builds .pkpass files
class AppleWalletAdapter implements WalletPlatformAdapter {
  async createPass(passData, theme, credentials): Promise<PlatformPassResult> {
    const passJson = this.themeEngine.buildApplePassJson(passData, theme);
    const pkpass = await this.pkpassBuilder.build(passJson, theme.images, credentials.appleCert);
    const url = await this.storage.store(pkpass);
    const downloadUrl = await this.downloadLinks.create(url, { expiresIn: '24h' });
    return { type: 'apple', downloadUrl };
  }
}

// Google adapter calls Google Wallet API
class GoogleWalletAdapter implements WalletPlatformAdapter {
  async createPass(passData, theme, credentials): Promise<PlatformPassResult> {
    const client = this.getAuthedClient(credentials.googleServiceAccount);
    await this.ensurePassClass(client, theme, credentials);
    const passObject = this.themeEngine.buildGooglePassObject(passData, theme);
    await client.createPassObject(passObject);
    const saveUrl = this.buildSaveUrl(passObject, credentials);
    return { type: 'google', saveUrl };
  }
}
```

### Pattern 2: Tenant Context Propagation

**What:** Resolve tenant from API key once at the gateway, then propagate tenant context through all layers without re-querying.
**When:** Every API request.
**Why:** Tenant isolation is a security boundary. Propagating context ensures every database query, credential lookup, and theme resolution is scoped.

```typescript
// Middleware resolves tenant from API key
async function tenantMiddleware(req, res, next) {
  const apiKey = req.headers['x-api-key'];
  const tenant = await tenantService.resolveByApiKey(apiKey);
  if (!tenant) return res.status(401).json({ error: 'Invalid API key' });
  req.tenant = tenant; // Propagate
  next();
}

// All downstream queries are tenant-scoped
class PassRepository {
  async findById(tenantId: string, passId: string): Promise<Pass | null> {
    return db.passes.findOne({ id: passId, tenantId }); // Always scoped
  }
}
```

### Pattern 3: Credential Isolation with Lazy Loading

**What:** Load tenant credentials on-demand, cache briefly in memory, never persist decrypted credentials beyond request scope.
**When:** Building/signing passes requires certificates and service accounts.
**Why:** Credentials are the most sensitive data in the system. They must be encrypted at rest and have minimal exposure in memory.

```typescript
class CredentialVault {
  private cache = new LRU<string, TenantCredentials>({ maxAge: 5 * 60 * 1000 });

  async getCredentials(tenantId: string): Promise<TenantCredentials> {
    const cached = this.cache.get(tenantId);
    if (cached) return cached;

    const encrypted = await db.credentials.findOne({ tenantId });
    const decrypted = await this.decrypt(encrypted);
    this.cache.set(tenantId, decrypted);
    return decrypted;
  }
}
```

### Pattern 4: Idempotent Pass Generation

**What:** Make pass creation idempotent using external IDs provided by the SIS.
**When:** SIS retries on timeout or network failure.
**Why:** Generating duplicate passes for the same student wastes resources and creates confusion. The SIS should be able to safely retry.

```typescript
// SIS provides an idempotency key or external student reference
// POST /api/v1/passes
// Body: { external_id: "school-123-student-456", ... }

async createPass(tenantId: string, data: CreatePassRequest): Promise<Pass> {
  const existing = await passRepo.findByExternalId(tenantId, data.external_id);
  if (existing) return existing; // Idempotent return
  // ... create new pass
}
```

### Pattern 5: Theme Resolution as a Pure Function

**What:** Theme resolution takes (theme JSON + student data) and produces platform-specific pass definitions. No side effects.
**When:** During pass creation and updates.
**Why:** Themes are the most complex configuration in the system. Keeping resolution pure makes it testable and debuggable.

```typescript
// Theme JSON defines field mappings
interface ThemeDefinition {
  id: string;
  name: string;
  apple: {
    passType: 'generic'; // Apple pass style
    headerFields: FieldMapping[];
    primaryFields: FieldMapping[];
    secondaryFields: FieldMapping[];
    auxiliaryFields: FieldMapping[];
    backFields: FieldMapping[];
    backgroundColor: string;
    foregroundColor: string;
    images: { logo: string; icon: string; strip?: string; thumbnail?: string };
  };
  google: {
    cardTitle: string;
    header: FieldMapping;
    rows: FieldMapping[][];
    heroImage?: string;
    hexBackgroundColor: string;
  };
}

// Pure function: data + theme -> platform pass definition
function resolveApplePass(student: StudentData, theme: ThemeDefinition): ApplePassJson {
  // Map student fields to pass fields according to theme
}
```

## Anti-Patterns to Avoid

### Anti-Pattern 1: Shared Apple Certificate Across Tenants

**What:** Using a single Apple Pass Type ID certificate to sign all tenants' passes.
**Why bad:** Apple Pass Type ID certificates are tied to a specific pass type identifier. If the certificate is revoked or expires, ALL tenants' passes break. Also, Apple's terms may restrict this usage. Furthermore, the Pass Type ID appears on the pass itself and in the device registrations, making tenant isolation difficult.
**Instead:** Each tenant gets their own Apple Pass Type ID and certificate. The architecture should support this from day one, even if a "shared" mode is added later.

### Anti-Pattern 2: Storing .pkpass Files Permanently

**What:** Keeping every generated .pkpass file in storage indefinitely.
**Why bad:** .pkpass files contain personal data (names, birthdates) and become stale immediately after any update. Storing old versions is a privacy liability and storage cost with no benefit.
**Instead:** Store .pkpass files temporarily (for the download window), then delete. Regenerate on-demand when Apple devices request updates via the callback web service.

### Anti-Pattern 3: Synchronous Pass Generation in the API Response

**What:** Building both Apple and Google passes inline during the HTTP request and returning only when both complete.
**Why bad:** Apple pass signing involves crypto operations and file packaging. Google API calls have external latency. Combined, this makes API response times unpredictable (2-10+ seconds). If one platform fails, the entire request fails.
**Instead:** Two viable approaches depending on latency requirements:
- **Option A (simpler, recommended for v1):** Generate both synchronously but with timeouts and partial success handling. Return whatever completed. This is simpler and acceptable if generation takes <3 seconds.
- **Option B (scalable):** Return immediately with a pass ID, generate asynchronously, provide a status polling endpoint or webhook. More complex but handles scale better.

### Anti-Pattern 4: Embedding Tenant Credentials in Configuration Files

**What:** Storing Apple certificates and Google service account JSON in config files, environment variables, or the application codebase.
**Why bad:** Credentials need to be per-tenant, rotatable, and encrypted. Config files do not support dynamic addition of tenants or credential rotation without redeployment.
**Instead:** Store encrypted credentials in the database with a dedicated credential management API (internal, not exposed to SIS).

### Anti-Pattern 5: Coupling Apple Callback URLs to Application Versioning

**What:** Including API version or application-specific paths in the Apple Wallet web service URL (e.g., `https://api.example.com/api/v2/apple-callback`).
**Why bad:** The webServiceURL is baked into every pass ever distributed. If you change API versions or restructure routes, existing passes stop receiving updates. Apple Wallet devices will call the URL that was in the pass at the time of installation.
**Instead:** Use a dedicated, version-free, stable base URL for Apple callbacks: `https://wallet.example.com`. Route internally to the appropriate handler version.

## Key Architectural Decisions

### Decision 1: Apple Callback URL Strategy

The Apple Wallet web service URL is the single most architecturally constrained decision. It is embedded in every .pkpass file and cannot be changed after distribution.

**Recommendation:** Use a dedicated subdomain (`wallet.yourdomain.com`) that serves only the Apple (and optionally Google) callback endpoints. Keep this URL completely independent from the main API versioning scheme. Internally, the callback service can share code with the main application, but its external URL must be permanent.

### Decision 2: .pkpass File Lifecycle

**Recommendation:** Generate .pkpass files on-demand rather than caching. Store the structured pass data in the database; build the .pkpass at two points:
1. On initial creation (for the download link)
2. On Apple device update request (callback GET endpoint)

This avoids storing stale personal data and reduces storage complexity. The generation is fast enough (typically <100ms) to serve synchronously from the callback endpoint.

### Decision 3: Google Wallet Pass Class Management

Google Wallet uses a two-tier model: PassClass (shared template/layout) and PassObject (individual pass instance). A PassClass must exist before PassObjects can reference it.

**Recommendation:** Map each tenant theme to a Google PassClass. Create/update the PassClass when a theme is first used or when the theme changes. Cache the PassClass ID. PassObjects reference the class and contain student-specific data.

### Decision 4: Database Schema Strategy

The multi-tenant pass system has these core entities:

```
tenants
  - id, name, api_key_hash, settings, created_at

tenant_credentials  (encrypted)
  - tenant_id, platform (apple|google), encrypted_data, metadata, expires_at

themes
  - id, tenant_id, name, theme_json, status, created_at

passes
  - id, tenant_id, theme_id, external_id, serial_number
  - student_data (JSONB - first_name, last_name, birthdate, etc.)
  - apple_pass_type_id, google_pass_class_id, google_pass_object_id
  - status (active|expired|revoked)
  - valid_from, valid_until, created_at, updated_at

device_registrations  (Apple-specific)
  - device_library_id, pass_serial, push_token, tenant_id, registered_at

download_links
  - token, pass_id, expires_at, accessed_at
```

### Decision 5: Multi-Tenant Isolation Model

**Recommendation:** Use shared database with tenant_id column on every table (row-level isolation). This is the right balance for v1 -- simpler than separate databases, sufficient isolation for the use case. Every query must be tenant-scoped; enforce this at the repository layer, not ad-hoc.

If scale demands it later, sharding by tenant_id is straightforward from this model.

## Scalability Considerations

| Concern | At 10 schools (100s of passes) | At 100 schools (10K passes) | At 1000+ schools (100K+ passes) |
|---------|-------------------------------|-----------------------------|---------------------------------|
| **Pass generation** | Synchronous in request, trivial load | Synchronous still fine, parallel Apple+Google | Consider async queue for burst generation (start-of-school-year) |
| **Apple callbacks** | Minimal traffic, shared process | Moderate traffic, still shared | Dedicated callback service, possibly separate deployment |
| **Credential storage** | In-memory cache per-process works | Need proper encrypted vault, cache eviction | External secret manager (Vault, cloud KMS) |
| **Database** | Single PostgreSQL, no partitioning | Add indexes, monitor query plans | Partition by tenant_id, read replicas |
| **Object storage** | Local filesystem adequate | S3/MinIO for durability | S3 with lifecycle policies for .pkpass cleanup |
| **Push notifications (APNs)** | Direct HTTP/2 calls, negligible volume | Connection pooling for APNs | Dedicated push notification worker |

## Suggested Build Order

Build order is dictated by dependencies. Here is the recommended sequence, noting what each component unblocks:

```
Phase 1: Foundation
  [Database Schema] -> [Tenant Management] -> [API Key Auth]
  Rationale: Everything depends on having tenants and auth.

Phase 2: Theme System + Apple Pass Builder
  [Theme Engine] -> [Apple Pass Builder] -> [Signing Service]
  Rationale: Apple is the more complex platform. Building it first
  exercises the theme system and credential vault deeply.
  The .pkpass format is well-documented and testable locally
  without any external service dependency.

Phase 3: Google Wallet Integration
  [Google Wallet Client] -> [Pass Class Management] -> [Pass Object Creation]
  Rationale: Requires external API access (Google Cloud project setup).
  Can be built after Apple because the Theme Engine and Pass Service
  orchestration patterns are already established.

Phase 4: Download Links + CRUD API
  [Download Link Service] -> [Pass CRUD endpoints]
  Rationale: Now both platforms work. Wire up the full create/read/
  update/delete API that the SIS will call.

Phase 5: Apple Callback Web Service
  [Device Registration] -> [Pass Update Push (APNs)] -> [Pass Delivery]
  Rationale: This is the Apple-specific protocol. It needs working
  Apple passes to test against. Build after Apple pass generation
  is solid.

Phase 6: Google Callbacks + Lifecycle
  [Google Webhooks] -> [Pass Expiry/Renewal] -> [Pass Revocation]
  Rationale: Complete the lifecycle management for both platforms.
```

**Key dependency insight:** The Apple Callback Web Service (Phase 5) should be considered part of the core MVP, not an afterthought. Without it, Apple passes cannot be updated after initial installation, which makes the yearly validity extension requirement impossible to fulfill.

## Sources

- Apple Wallet (PassKit) documentation: developer.apple.com/documentation/walletpasses (MEDIUM confidence -- based on training data, not live-verified)
- Apple Wallet web service reference: developer.apple.com/documentation/walletpasses/adding-a-web-service-to-update-passes (MEDIUM confidence -- based on training data)
- Google Wallet API documentation: developers.google.com/wallet (MEDIUM confidence -- based on training data)
- Google Wallet Generic Passes: developers.google.com/wallet/generic (MEDIUM confidence -- based on training data)
- Multi-tenant SaaS architecture patterns (general knowledge, HIGH confidence on patterns, MEDIUM on wallet-specific application)

**Note:** Web search and Context7 tools were unavailable during this research session. All findings are based on training data (cutoff ~May 2025). Key claims that should be verified against current documentation before implementation:
1. The exact set of required Apple Web Service endpoints (the path format may have evolved)
2. Google Wallet API endpoint URLs and authentication flow
3. Whether Google Wallet now supports generic pass types for student IDs (it did as of 2024)
4. Current Apple Wallet pass.json schema version and supported fields
