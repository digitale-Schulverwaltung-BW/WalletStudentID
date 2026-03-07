# Phase 3: Dual-Platform Pass Generation - Research

**Researched:** 2026-03-03
**Domain:** Apple PassKit (.pkpass signing), Google Wallet REST API, HMAC-signed time-limited URLs
**Confidence:** HIGH (standard stack verified via official docs and npm registries)

---

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Image delivery**
- SIS provides images as HTTPS URLs at pass creation time; server fetches at generation time
- Theme stores default image URLs; SIS can override per-pass (theme fallback if not provided)
- Apple requires images fetched into the .pkpass ZIP; if any URL is unreachable, fail the entire pass creation
- Validate via Content-Type header (HEAD request) before downloading — reject non-image/png or non-image/jpeg with a clear error indicating which URL failed
- Apple 2x retina variants: API accepts separate optional `logo_2x_url` / `thumbnail_2x_url` fields; if provided, included in the .pkpass ZIP alongside 1x
- No server-side dimension validation — SIS is responsible for correct per-platform dimensions (trust the caller, per THEME-05)

**Partial failure response**
- If one platform succeeds and the other fails: HTTP 200 with flat response fields
  - `apple_pass_url`: URL or null, `google_save_url`: URL or null
  - Failed platform: corresponding `apple_error` or `google_error` field with `{ code, message }`
- If both platforms fail: HTTP 500 with standard error format `{ error: { code, message, details[] } }` listing both platform failures
- Pass database record is always written on partial success (platforms that succeeded are recorded); enables potential retry in later phases

**Download link behavior**
- Links expire 15 minutes after creation
- Apple pass delivery: our own download endpoint generates and streams the .pkpass on-demand (no S3 storage — satisfies PASS-07 no PII at rest)
  - Route: `GET /v1/passes/{id}/apple.pkpass` with HMAC token in query string
- Link refresh: re-call `POST /v1/passes` with the same `external_id` — idempotency logic detects existing pass and returns fresh 15-minute links
- Full student data snapshot stored in the passes table at creation time — enables on-demand .pkpass regeneration without calling back to the SIS

**Idempotency behavior**
- `external_id` is scoped per-tenant — uniqueness enforced on (tenant_id, external_id)
- On re-call with known `external_id`: return existing pass record
  - If original links still valid: return existing links
  - If links expired: regenerate fresh 15-minute links
- HTTP 200 on both first creation and idempotent re-call — same response shape, no distinguishing flag
- Student data in re-call is ignored (idempotency contract: return what you have), but if the data differs from stored snapshot, include a `warnings` array in the response flagging the mismatch

### Claude's Discretion

- HMAC signing scheme for download links (algorithm, key derivation)
- Google JWT "Add to Wallet" link structure and expiry details
- Exact schema for the `passes` database table (columns, indexes)
- Concurrent generation strategy (Apple and Google in parallel vs sequential)
- HTTP timeout and retry policy for external calls (image fetching, Google API)

### Deferred Ideas (OUT OF SCOPE)

None — discussion stayed within phase scope.
</user_constraints>

---

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| PASS-01 | Apple Wallet .pkpass files are generated with correct PKCS#7 signing, SHA manifest, and ZIP structure using passkit-generator | passkit-generator v3.5.7 PKPass API; node-forge for PEM extraction from stored p12 bytes |
| PASS-02 | Google Wallet passes are generated via REST API using the Generic Private Pass type (Class/Object model) | googleapis walletobjects v1 client; GenericClass + GenericObject REST pattern |
| PASS-03 | A single create API call produces both Apple and Google wallet passes and returns download/save links for both | Promise.allSettled parallel generation; partial-failure response shape |
| PASS-04 | Partial failure handling — if one platform fails, the other still succeeds and the response indicates which failed | Promise.allSettled resolved/rejected pattern; HTTP 200 partial success shape |
| PASS-05 | QR code on pass encodes the externally-provided verification URL | passkit-generator setBarcodes(); Google Wallet barcode.value field |
| PASS-06 | All required student fields are populated: first name, last name, validity, school name, school URL, student shortcode, birthdate, two configurable images | Renderers from Phase 2 bridge; real values substituted at generation time (not placeholders) |
| PASS-07 | .pkpass files are generated on-demand (not cached) to avoid stale PII in storage | On-demand download endpoint; student snapshot stored in DB, .pkpass never persisted |
| PASS-08 | Google Wallet Class IDs follow deterministic scheme: `{issuer_id}.{tenant_id}.{theme_id}` | Google Wallet Class/Object ID format confirmed via official docs |
| PASS-09 | Google Wallet Object IDs follow deterministic scheme: `{issuer_id}.{tenant_id}_{pass_uuid}` | Google Wallet Object ID format confirmed via official docs |
| PASS-10 | Pass serial numbers are UUID-based, never derived from student shortcodes or external IDs | Drizzle uuid() primary key; serial number sourced from passes.id |
| PASS-11 | Pass creation is idempotent — SIS can provide external_id to prevent duplicate creation | Unique index on (tenant_id, external_id); check-before-insert pattern |
| API-01 | RESTful CRUD endpoints for passes: POST (create), GET (read), PATCH (update), DELETE (void) | POST /v1/passes (Phase 3); GET/PATCH/DELETE deferred to Phase 5 |
| LIFE-01 | On create, time-limited download links generated — Apple: HMAC-signed URL; Google: JWT "Add to Google Wallet" save link with expiry | HMAC-SHA256 signed URL (15 min); RS256 JWT for Google Wallet save link |
</phase_requirements>

---

## Summary

Phase 3 builds on the Phase 1 (tenants, credentials, encryption) and Phase 2 (theme system, renderers) foundation to deliver the core pass generation flow. A single `POST /v1/passes` call must fetch the theme, validate/fetch images, generate both an Apple `.pkpass` file and a Google Wallet GenericObject, then return time-limited links for both. The renderers built in Phase 2 produce the canonical JSON structure; Phase 3 replaces placeholder values with real student data, signs the Apple pass, calls the Google Wallet REST API to create the object, and wraps everything in time-limited delivery URLs.

The two critical technical concerns are (1) the Apple pass signing pipeline — extracting PEM cert/key from the tenant's stored encrypted p12, passing them to `passkit-generator`'s PKPass, and fetching images into the ZIP — and (2) the Google Wallet flow — using the googleapis walletobjects client to create/ensure-exists a GenericClass (once per tenant/theme), then inserting a GenericObject, then generating an RS256-signed JWT save link. Both platforms must be attempted in parallel with independent failure handling.

The download link architecture is important: the Apple `.pkpass` is not stored on disk (PASS-07 PII at rest requirement). Instead, the download endpoint (`GET /v1/passes/{id}/apple.pkpass`) regenerates the `.pkpass` on demand using the stored student snapshot. The HMAC token in the query string carries a 15-minute expiry. The Google save link is a JWT embedding the GenericObject reference, also with a 15-minute expiry window the SIS should consume immediately.

**Primary recommendation:** Use `passkit-generator` v3.5.7 for Apple (already has `node-forge` as a peer dep — already installed), add `googleapis` ^147+ for Google Wallet REST API, and add `jsonwebtoken` ^9.0.3 for RS256 Google save link JWT. Run Apple and Google generation in parallel via `Promise.allSettled`.

---

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| passkit-generator | ^3.5.7 | Apple .pkpass ZIP creation + PKCS#7 signing | Official community standard for Node.js; uses node-forge (already installed); v3 is current |
| googleapis | ^147+ (current: 171.4.0) | Google Wallet walletobjects v1 REST API client | Google's official Node.js client; includes TypeScript types; used in official Google Wallet samples |
| jsonwebtoken | ^9.0.3 | RS256 JWT signing for Google "Add to Wallet" save link | Industry standard JWT library; official Google Wallet samples use it for RS256 signing |
| node (built-in crypto) | N/A | HMAC-SHA256 for Apple download link token | No extra dependency; `createHmac('sha256', secret)` + `timingSafeEqual` for verification |

### Already Installed (Phase 1/2)
| Library | Version | Purpose in Phase 3 |
|---------|---------|---------------------|
| node-forge | ^1.3.3 | Extract PEM signerCert + signerKey from stored p12 bytes at generation time |
| google-auth-library | ^9.15.1 | GoogleAuth for googleapis walletobjects client authentication |
| drizzle-orm | ^0.45.1 | Insert passes table records; idempotency lookup |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| @types/jsonwebtoken | ^9.x | TypeScript types for jsonwebtoken | Dev dependency alongside jsonwebtoken |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| googleapis | @googleapis/walletobjects ^8.0.1 | Dedicated walletobjects package; same API surface but narrower scope; either works — `googleapis` preferred since project may use other Google APIs later |
| jsonwebtoken | jose (^6.x) | Modern ESM-native JWT library; slightly different API; `jsonwebtoken` is what official Google samples use so less chance of mismatches |

**Installation:**
```bash
npm install passkit-generator googleapis jsonwebtoken
npm install --save-dev @types/jsonwebtoken
```

---

## Architecture Patterns

### Recommended Project Structure

```
src/
├── db/
│   └── migrations/
│       └── 0002_passes.sql        # passes table migration
├── lib/
│   ├── renderers/                 # Phase 2 — unchanged
│   ├── signers/
│   │   ├── apple.signer.ts        # .pkpass generation with passkit-generator
│   │   └── google.signer.ts       # GenericClass/Object creation + JWT save link
│   └── link-tokens.ts             # HMAC token generation/verification
├── routes/
│   └── v1/
│       ├── passes.ts              # POST /v1/passes (create), GET /v1/passes/:id
│       └── passes-download.ts     # GET /v1/passes/:id/apple.pkpass (on-demand)
└── services/
    └── pass.service.ts            # orchestration: validate, generate both, store, return links
```

### Pattern 1: Apple Pass Signing Pipeline

**What:** Decrypt stored p12 bytes, extract PEM cert/key with node-forge, fetch images as buffers, build PKPass, call getAsBuffer().
**When to use:** Every time a .pkpass is generated (both at creation and at on-demand download endpoint).

```typescript
// Source: passkit-generator wiki + node-forge PKCS12 extraction pattern
import { PKPass } from 'passkit-generator';
import forge from 'node-forge';

async function buildApplePkpass(
  p12Buffer: Buffer,
  passphrase: string,
  wwdrPem: Buffer,            // WWDR G4 stored as env var or embedded asset
  passProps: ApplePassProps,
  images: Record<string, Buffer>,
): Promise<Buffer> {
  // 1. Extract PEM cert + key from p12 using node-forge
  const p12Asn1 = forge.asn1.fromDer(forge.util.createBuffer(p12Buffer.toString('binary')));
  const p12 = forge.pkcs12.pkcs12FromAsn1(p12Asn1, passphrase);

  const certBags = p12.getBags({ bagType: forge.pki.oids.certBag });
  const keyBags  = p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag });

  const signerCert = forge.pki.certificateToPem(
    certBags[forge.pki.oids.certBag]![0]!.cert!
  );
  const signerKey  = forge.pki.privateKeyToPem(
    keyBags[forge.pki.oids.pkcs8ShroudedKeyBag]![0]!.key!
  );

  // 2. Build PKPass with certificates as Buffers
  const pass = new PKPass(
    {},  // no file buffers upfront; images added via addBuffer below
    {
      wwdr:                Buffer.from(wwdrPem),
      signerCert:          Buffer.from(signerCert),
      signerKey:           Buffer.from(signerKey),
      signerKeyPassphrase: passphrase,
    },
    passProps,  // passTypeIdentifier, serialNumber, etc.
  );

  // 3. Set pass structure
  pass.type = 'generic';
  pass.setBarcodes(passProps.barcode.message);

  for (const [field] of passProps.headerFields ?? [])   pass.headerFields.push(field);
  for (const [field] of passProps.primaryFields ?? [])  pass.primaryFields.push(field);
  // ... secondary, auxiliary, back

  // 4. Add images as Buffers
  for (const [filename, buf] of Object.entries(images)) {
    pass.addBuffer(filename, buf);
  }

  return pass.getAsBuffer();
}
```

### Pattern 2: Google Wallet Class Ensure-Exists + Object Creation

**What:** GET class → 404 means create; 200 means already exists (skip). Then INSERT object. Then sign JWT save link.
**When to use:** Every pass creation. Class is permanent once created (never deleted per PASS-08).

```typescript
// Source: Google Wallet official Node.js samples (google-wallet/rest-samples)
import { google } from 'googleapis';
import jwt from 'jsonwebtoken';

const walletClient = google.walletobjects({ version: 'v1', auth: googleAuth });

// Ensure class exists (idempotent — GET first, create if 404)
async function ensureGoogleClass(classId: string): Promise<void> {
  try {
    await walletClient.genericclass.get({ resourceId: classId });
    return; // already exists
  } catch (err: any) {
    if (err?.response?.status !== 404) throw err;
  }
  await walletClient.genericclass.insert({ requestBody: { id: classId } });
}

// Create object
async function createGoogleObject(objectBody: object): Promise<void> {
  await walletClient.genericobject.insert({ requestBody: objectBody });
}

// Generate save link JWT (RS256 signed with service account private key)
function buildGoogleSaveLink(
  serviceAccountEmail: string,
  serviceAccountPrivateKey: string,
  genericObject: object,
): string {
  const claims = {
    iss: serviceAccountEmail,
    aud: 'google',
    typ: 'savetowallet',
    iat: Math.floor(Date.now() / 1000),
    origins: [],  // not required for server-side issuance
    payload: { genericObjects: [genericObject] },
  };
  const token = jwt.sign(claims, serviceAccountPrivateKey, { algorithm: 'RS256' });
  return `https://pay.google.com/gp/v/save/${token}`;
}
```

### Pattern 3: HMAC-Signed Time-Limited Download Token

**What:** Token encodes `passId + expiresAt`, signed with HMAC-SHA256 using a server secret. Verified on download request.
**When to use:** Generating the Apple `.pkpass` download URL at pass creation and on idempotent re-calls.

```typescript
// Source: Node.js built-in crypto docs (https://nodejs.org/api/crypto.html)
import { createHmac, timingSafeEqual } from 'node:crypto';

const LINK_TTL_SECONDS = 15 * 60; // 15 minutes

export function generateDownloadToken(passId: string, secret: string): string {
  const expiresAt = Math.floor(Date.now() / 1000) + LINK_TTL_SECONDS;
  const data = `${passId}:${expiresAt}`;
  const sig = createHmac('sha256', secret).update(data).digest('hex');
  return Buffer.from(JSON.stringify({ passId, expiresAt, sig })).toString('base64url');
}

export function verifyDownloadToken(
  token: string,
  secret: string,
): { passId: string; valid: boolean } {
  try {
    const { passId, expiresAt, sig } = JSON.parse(Buffer.from(token, 'base64url').toString());
    if (Date.now() / 1000 > expiresAt) return { passId, valid: false };

    const data = `${passId}:${expiresAt}`;
    const expected = createHmac('sha256', secret).update(data).digest('hex');
    const valid = timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(expected, 'hex'));
    return { passId, valid };
  } catch {
    return { passId: '', valid: false };
  }
}
```

### Pattern 4: Parallel Generation with Partial Failure

**What:** Run Apple and Google generation concurrently; use `Promise.allSettled` so one failure does not abort the other.
**When to use:** Every `POST /v1/passes` call.

```typescript
// Both platforms attempted concurrently
const [appleResult, googleResult] = await Promise.allSettled([
  generateApplePass(/* ... */),
  generateGooglePass(/* ... */),
]);

const applePassUrl = appleResult.status === 'fulfilled'
  ? buildAppleDownloadUrl(passId)
  : null;
const appleError = appleResult.status === 'rejected'
  ? { code: 'APPLE_GENERATION_FAILED', message: appleResult.reason?.message }
  : undefined;

// Same for google
// If BOTH failed: throw to trigger HTTP 500
if (appleResult.status === 'rejected' && googleResult.status === 'rejected') {
  throw new AppError('BOTH_PLATFORMS_FAILED', '...', 500);
}
```

### Anti-Patterns to Avoid

- **Sequential Apple then Google generation:** Doubles latency; use `Promise.allSettled` for parallel.
- **Storing generated .pkpass on disk:** Violates PASS-07 (PII at rest); always regenerate on demand.
- **Attempting to re-insert an existing Google Class:** Returns 409; use GET-first ensure-exists pattern.
- **Calling Google Wallet API to "build" the save link:** The save link is a self-contained JWT signed locally; no API call needed to generate it.
- **Setting `webServiceURL` in pass.json in Phase 3:** The callback URL is baked permanently into every pkpass; this field must be set in Phase 4 after the callback endpoint is implemented (Phase 4 is `ACALL-01–08`). Passes created in Phase 3 without `webServiceURL` cannot receive push-update callbacks later — see Open Questions.
- **Using `pass.type = 'boardingPass'` or `'eventTicket'`:** Must be `'generic'` for student ID passes (matches Phase 2 renderer).
- **Embedding WWDR G4 cert in source code:** Store as an environment variable or a non-committed asset file; the cert is public but the storage pattern should match how other certs are managed.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| PKCS#7 signing + SHA manifest + ZIP structure | Custom ZIP + crypto pipeline | `passkit-generator` | Apple requires precise SHA-1 manifest + PKCS#7 detached signature; passkit-generator handles this correctly |
| PEM extraction from PKCS#12 | Custom DER parser | `node-forge` (already installed) | P12 format is complex; node-forge already parses it in `validateAppleP12` |
| Google Wallet API HTTP client | Custom fetch wrapper | `googleapis` walletobjects client | Handles auth token refresh, retries, and correct API versioning automatically |
| RS256 JWT signing | Custom crypto | `jsonwebtoken` | RS256 with service account private key has specific ASN.1 format requirements |
| Time-limited URL expiry | Custom JWT or DB TTL column | HMAC token in query string | Simpler than issuing JWTs; DB TTL requires cleanup jobs; HMAC is stateless and verifiable without DB hit |

**Key insight:** The Apple signing pipeline (PKCS#7, SHA manifest, ZIP) is extremely sensitive to byte-level correctness. A single incorrect file name or manifest hash causes the pass to fail installation silently on device. Always use passkit-generator rather than implementing signing from scratch.

---

## Common Pitfalls

### Pitfall 1: WWDR G4 is the Only Accepted Version

**What goes wrong:** Pass signing succeeds server-side but fails on device (silent install failure).
**Why it happens:** Apple only accepts WWDR Certificate G4 (expires 2030-12-10). Using G2, G3, G5, or G6 causes validation failure. G1 expired 2023-02-07.
**How to avoid:** Download G4 from https://www.apple.com/certificateauthority/, convert `.cer` to PEM via `openssl x509 -inform DER -outform PEM -in AppleWWDRCAG4.cer -out wwdr.pem`. Store the PEM content as the `APPLE_WWDR_PEM` environment variable.
**Warning signs:** Pass ZIP generates without error but iOS rejects it during install.

### Pitfall 2: Field Keys Must Be Globally Unique Within a Pass

**What goes wrong:** Pass installs but some fields show wrong values or are swapped.
**Why it happens:** passkit-generator enforces that each `key` property on a field must be unique across ALL field arrays (headerFields, primaryFields, secondaryFields, auxiliaryFields, backFields).
**How to avoid:** Use the `StudentFieldName` value as the key (e.g., `'first_name'`). These are already unique in the canonical model from Phase 2.
**Warning signs:** passkit-generator throws a validation error at `getAsBuffer()` time.

### Pitfall 3: Google GenericClass Must Exist Before GenericObject

**What goes wrong:** Object creation returns 404 or 403 with "class does not exist".
**Why it happens:** The Google Wallet API requires the class to be created (or already exist) before any object referencing it can be created.
**How to avoid:** Always run `ensureGoogleClass(classId)` before `createGoogleObject(...)`. The class ID is deterministic (`{issuer_id}.{tenant_id}.{theme_id}`), so the ensure-exists check is cheap.
**Warning signs:** HTTP 404 on genericobject.insert with a class-not-found message.

### Pitfall 4: Google JWT Save Link Has a 1800-Character Safe Limit

**What goes wrong:** The "Add to Google Wallet" link fails to open in some browsers.
**Why it happens:** Google specifies that the encoded JWT must be ≤ 1800 characters for safe browser link handling. Embedding large inline objects in the JWT payload can exceed this limit.
**How to avoid:** For the save link JWT payload, reference the already-created object by ID (do not embed all object fields inline). Use `{ genericObjects: [{ id: objectId, classId }] }` instead of full object body in the JWT payload. The object is already created via REST API before the JWT is generated.
**Warning signs:** Long JWT token; save link works in Postman but fails in mobile browsers.

### Pitfall 5: webServiceURL Baked Into Every .pkpass Permanently

**What goes wrong:** Passes created in Phase 3 without `webServiceURL` cannot receive APNs update callbacks in Phase 4.
**Why it happens:** Apple Wallet reads `webServiceURL` from the pass when it is first installed. Once installed, the device uses that URL for all future callbacks. If the field was absent or wrong at install time, there is no way to update it without the user re-installing the pass.
**How to avoid:** Set `webServiceURL` to the Phase 4 callback URL in Phase 3 passes, even though the callback endpoint does not exist yet. Apple Wallet will attempt registration and receive errors until Phase 4 is deployed — this is acceptable. The URL must end with `/` and use HTTPS in production.
**Warning signs:** Passes install fine but device never registers; Phase 4 callback endpoint is never called.

### Pitfall 6: Image HEAD Validation Must Check Content-Type, Not Just Status Code

**What goes wrong:** A URL that returns 200 with HTML content (e.g., a redirect to an error page) passes validation but breaks the .pkpass.
**Why it happens:** Some CDNs serve a 200 HTML "file not found" page instead of a 404 for missing images.
**How to avoid:** On the HEAD request, check both HTTP 200 status AND `Content-Type: image/png` or `image/jpeg`. Reject anything else with a clear error naming the failing URL.
**Warning signs:** .pkpass ZIP contains an HTML file where the image should be, causing a visual broken image on the pass.

### Pitfall 7: Google Wallet API Authentication Scope

**What goes wrong:** googleapis client returns 403 PermissionDeniedException.
**Why it happens:** The Google Wallet API requires the `https://www.googleapis.com/auth/wallet_object.issuer` scope. Generic `cloud-platform` scope (used in credential dry-run validation in Phase 1) is insufficient.
**How to avoid:** Initialize `GoogleAuth` with `scopes: ['https://www.googleapis.com/auth/wallet_object.issuer']` when creating the walletobjects client.
**Warning signs:** Credential validation (dry-run auth at upload) succeeds but object creation fails with 403.

---

## Code Examples

Verified patterns from official sources:

### Extracting PEM from Stored p12 via node-forge

```typescript
// Source: node-forge PKCS12 API (same pattern already used in apple-certificate.ts)
import forge from 'node-forge';

export function extractPemFromP12(
  p12Buffer: Buffer,
  passphrase: string,
): { signerCert: string; signerKey: string } {
  const p12Asn1 = forge.asn1.fromDer(forge.util.createBuffer(p12Buffer.toString('binary')));
  const p12 = forge.pkcs12.pkcs12FromAsn1(p12Asn1, passphrase);

  const certBags = p12.getBags({ bagType: forge.pki.oids.certBag });
  const keyBags  = p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag });

  const cert = certBags[forge.pki.oids.certBag]![0]!.cert!;
  const key  = keyBags[forge.pki.oids.pkcs8ShroudedKeyBag]![0]!.key!;

  return {
    signerCert: forge.pki.certificateToPem(cert),
    signerKey:  forge.pki.privateKeyToPem(key),
  };
}
```

### PKPass Construction with Dynamic Fields

```typescript
// Source: passkit-generator wiki API reference
import { PKPass } from 'passkit-generator';

const pass = new PKPass({}, certificates, {
  passTypeIdentifier: 'pass.com.school.studentid',
  serialNumber: passUuid,
  webServiceURL: 'https://api.example.com/wallet/',  // MUST end with /
  authenticationToken: hmacAuthToken,                // used for Phase 4 callbacks
});

pass.type = 'generic';
pass.setBarcodes(verificationUrl);  // QR code value

pass.headerFields.push({ key: 'school_name', label: 'School', value: schoolName });
pass.primaryFields.push({ key: 'last_name', label: 'Name', value: `${firstName} ${lastName}` });
// ... etc

// Add images fetched from URLs
pass.addBuffer('logo.png',      logoBuffer);
pass.addBuffer('logo@2x.png',   logo2xBuffer);   // if provided
pass.addBuffer('icon.png',      iconBuffer);
pass.addBuffer('thumbnail.png', thumbnailBuffer);

const pkpassBuffer = pass.getAsBuffer();
```

### Google Wallet GenericObject Body Structure

```typescript
// Source: Google Wallet REST API reference (developers.google.com/wallet/reference/rest/v1/genericobject)
// Note: header and subheader are REQUIRED per the API; cardTitle is also required.
const genericObject = {
  id:      `${issuerId}.${tenantId}_${passUuid}`,  // PASS-09
  classId: `${issuerId}.${tenantId}.${themeId}`,   // PASS-08
  state:   'ACTIVE',
  cardTitle:  { defaultValue: { language: 'en', value: 'Student ID' } },  // system constant
  header:     { defaultValue: { language: 'en', value: schoolName } },    // rendered from theme.positions.header
  subheader:  { defaultValue: { language: 'en', value: lastName } },      // rendered from theme.positions.primary
  textModulesData: [
    { id: 'student_shortcode', header: 'Student ID', body: shortcode },
    // ... from secondary/auxiliary/back positions
  ],
  barcode: { type: 'QR_CODE', value: verificationUrl },
  hexBackgroundColor: theme.config.colors.background,  // hex, passed directly
  logo:     { sourceUri: { uri: logoUrl }, contentDescription: { defaultValue: { language: 'en', value: 'Logo' } } },
  heroImage: { sourceUri: { uri: heroUrl }, contentDescription: { defaultValue: { language: 'en', value: 'Card Image' } } },
};
```

### Serving .pkpass on Fastify Download Endpoint

```typescript
// Source: Apple Wallet distribution docs + Fastify patterns
fastify.get('/v1/passes/:id/apple.pkpass', async (request, reply) => {
  const { token } = request.query as { token: string };
  const { passId, valid } = verifyDownloadToken(token, process.env.LINK_SIGNING_SECRET!);

  if (!valid) {
    throw new AppError('EXPIRED_LINK', 'This download link has expired', 410);
  }

  const pkpassBuffer = await regenerateApplePkpass(passId);  // uses stored student snapshot

  return reply
    .header('Content-Type', 'application/vnd.apple.pkpass')
    .header('Content-Disposition', `attachment; filename="${passId}.pkpass"`)
    .send(pkpassBuffer);
});
```

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| WWDR G1 certificate | WWDR G4 (expires 2030-12-10) | G1 expired Feb 2023 | Must use G4; any other version fails |
| pass-js / passbook libs | passkit-generator v3 (PKPass class) | v3 released ~2022; v3.5.7 current | Constructor-based API; no model folder required |
| Google Wallet Loyalty/EventTicket | Generic Pass type | 2022+ | Use `genericClass` / `genericobject` API endpoints |
| googleapis monolith only | @googleapis/walletobjects separate | 2022-2023 | Either works; googleapis 171.x includes walletobjects |
| file-based certificate storage | In-memory buffers / env vars | v3 passkit-generator | Certificates accepted as Buffer (not file paths) |

**Deprecated/outdated:**
- WWDR G1: expired 2023-02-07, causes silent install failure
- `pass-js` npm package: unmaintained, use passkit-generator
- Google Wallet "Loyalty" type for generic passes: use `genericClass`/`genericobject` endpoints

---

## passes Table Schema (Recommended)

Based on the locked decisions (student data snapshot, idempotency, partial failure tracking):

```sql
-- passes table
CREATE TABLE passes (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  theme_id        UUID NOT NULL REFERENCES themes(id),
  external_id     TEXT NOT NULL,                   -- caller-provided; uniqueness per tenant
  student_data    JSONB NOT NULL,                  -- full snapshot at creation time
  apple_status    TEXT NOT NULL DEFAULT 'pending', -- 'success' | 'failed' | 'pending'
  google_status   TEXT NOT NULL DEFAULT 'pending', -- 'success' | 'failed' | 'pending'
  apple_error     JSONB,                           -- { code, message } if apple failed
  google_error    JSONB,                           -- { code, message } if google failed
  google_object_id TEXT,                           -- stored for Phase 5 PATCH/DELETE
  links_expire_at TIMESTAMPTZ,                     -- when current links expire
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Idempotency: unique per tenant
CREATE UNIQUE INDEX idx_passes_tenant_external ON passes (tenant_id, external_id);
-- Active pass lookup by tenant
CREATE INDEX idx_passes_tenant ON passes (tenant_id) WHERE apple_status = 'success' OR google_status = 'success';
```

**Key columns:**
- `student_data JSONB` — full snapshot enables on-demand .pkpass regeneration (PASS-07)
- `links_expire_at` — enables the idempotency check "are existing links still valid?"
- `google_object_id` — stores `{issuerId}.{tenantId}_{passUuid}` for Phase 5 PATCH/DELETE
- `apple_status` / `google_status` — enables partial failure tracking (PASS-04)

---

## API Request/Response Shape (POST /v1/passes)

### Request Body

```typescript
interface CreatePassRequest {
  theme_id:    string;        // UUID of the tenant's theme
  external_id: string;        // caller-provided idempotency key (max 255 chars)
  student: {
    first_name:        string;
    last_name:         string;
    student_shortcode: string;
    birthdate:         string;  // ISO 8601 date: "YYYY-MM-DD"
    valid_from:        string;  // ISO 8601 datetime
    valid_until:       string;  // ISO 8601 datetime
    school_name:       string;
    school_url:        string;
    verification_url:  string;  // QR code content (PASS-05)
  };
  // Optional image URL overrides (theme defaults used as fallback)
  logo_url?:         string;
  logo_2x_url?:      string;
  thumbnail_url?:    string;
  thumbnail_2x_url?: string;
  icon_url?:         string;
  hero_url?:         string;
}
```

### Success Response (HTTP 200 — both or one platform succeeded)

```typescript
interface CreatePassResponse {
  id:              string;   // pass UUID
  external_id:     string;
  apple_pass_url:  string | null;   // null if Apple failed
  google_save_url: string | null;   // null if Google failed
  apple_error?:  { code: string; message: string };   // present if Apple failed
  google_error?: { code: string; message: string };   // present if Google failed
  warnings?:     string[];  // present if external_id collision with different student data
  expires_at:    string;    // ISO 8601 — when current links expire (15 min from now)
}
```

### Both Fail (HTTP 500)

```typescript
{
  error: {
    code: 'BOTH_PLATFORMS_FAILED',
    message: 'Pass generation failed on all platforms',
    details: [
      { platform: 'apple',  code: '...', message: '...' },
      { platform: 'google', code: '...', message: '...' },
    ]
  }
}
```

---

## Open Questions

1. **webServiceURL in Phase 3 passes**
   - What we know: `webServiceURL` is optional for pass installation; passes install fine without it. However, if absent, the pass cannot receive APNs callbacks (Phase 4). The URL is permanently baked into the installed pass.
   - What's unclear: Should Phase 3 set `webServiceURL` pointing to a Phase 4 endpoint that does not yet exist? Apple Wallet will try to register and get errors (404 or 500) until Phase 4 is deployed.
   - Recommendation: **Set `webServiceURL` now** to the stable Phase 4 callback URL path. Passes deployed before Phase 4 is live will fail device registration attempts (Apple will retry a few times then stop); this is acceptable. Omitting the field means every pass ever created in Phase 3 would be un-updatable in Phase 4 without user re-installation.

2. **WWDR G4 certificate delivery**
   - What we know: The WWDR G4 PEM content is public (downloadable from Apple PKI). It's ~1.5KB of text.
   - What's unclear: Whether to store it as an environment variable, a committed text file in the repo, or an asset bundled with the project.
   - Recommendation: Commit `src/assets/wwdr-g4.pem` as a non-secret public file — it's Apple's own certificate, not sensitive. Load at startup and cache in memory. Expires 2030-12-10; add a startup log warning if it expires within 90 days.

3. **Google Wallet Issuer ID provisioning**
   - What we know: The Google Wallet issuer ID (a numeric string like `3388000000012345678`) is obtained by registering at https://pay.google.com/gp/m/issuer/. Class IDs use format `{issuerId}.{tenantId}.{themeId}`.
   - What's unclear: Is there one issuer ID per deployment, or one per tenant?
   - Recommendation: One issuer ID per deployment (the platform operator's account). Stored as `GOOGLE_WALLET_ISSUER_ID` environment variable. The per-tenant isolation comes from embedding `tenantId` in the class/object IDs (PASS-08, PASS-09).

4. **HTTP timeouts for image fetching**
   - What we know: Images are fetched at generation time from SIS-provided URLs.
   - What's unclear: What timeout is appropriate? What happens if the CDN is slow?
   - Recommendation: 5-second timeout with no retries. If an image URL times out, fail pass creation with a clear error. Rationale: SIS controls the image URLs; if they're unreachable, it's a SIS-side problem. Don't add retry complexity in Phase 3.

---

## Sources

### Primary (HIGH confidence)
- https://github.com/alexandercerutti/passkit-generator/wiki/API-Documentation-Reference — passkit-generator v3 PKPass API (`addBuffer`, `headerFields.push`, `setBarcodes`, `getAsBuffer`)
- https://github.com/alexandercerutti/passkit-generator — current version 3.5.7 confirmed
- https://developers.google.com/wallet/generic/use-cases/create — GenericClass/Object REST pattern (GET-before-insert, 409 handling)
- https://developers.google.com/wallet/generic/use-cases/jwt — JWT structure for save link (RS256, `iss`, `aud: 'google'`, `typ: 'savetowallet'`, payload)
- https://developers.google.com/wallet/generic/web — 1800-character JWT safe limit for save link URL
- https://developers.google.com/wallet/reference/rest/v1/genericobject — GenericObject field reference (required: id, classId, cardTitle, header, state)
- https://developers.google.com/wallet/generic/resources/error-codes — 409 AlreadyExistsException, 404 NotFoundException handling
- https://nodejs.org/api/crypto.html — Node.js built-in crypto: createHmac, timingSafeEqual

### Secondary (MEDIUM confidence)
- https://www.npmjs.com/package/googleapis — version 171.4.0 current; includes walletobjects v1
- https://www.npmjs.com/package/jsonwebtoken — version 9.0.3 current; RS256 support confirmed
- https://www.npmjs.com/package/passkit-generator — version 3.5.7 confirmed; `node-forge` is a peer dependency (already installed)
- Apple PKI — WWDR G4 (only accepted version) confirmed via passkit-generator discussions; expires 2030-12-10
- https://github.com/google-wallet/rest-samples/blob/main/nodejs/demo-generic.js — Node.js sample pattern for class creation and JWT signing

### Tertiary (LOW confidence, verify during implementation)
- Pitfall 5 (webServiceURL baking) — based on Apple Wallet behavior documentation and forum discussions; verify during Phase 4 integration testing
- JWT payload size pitfall — 1800-char limit is browser-dependent; verify with real data

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — versions verified at npm registry (2026-03-03)
- Architecture: HIGH — patterns from official Google Wallet Node.js samples and passkit-generator wiki
- passes table schema: HIGH — derived directly from locked decisions in CONTEXT.md
- API request/response shape: HIGH — derived directly from locked decisions in CONTEXT.md
- Pitfalls: MEDIUM-HIGH — WWDR G4 and Google class creation pitfalls verified via official docs; webServiceURL pitfall from Apple docs + forum evidence

**Research date:** 2026-03-03
**Valid until:** 2026-04-03 (stable libraries; Google Wallet API changes infrequently)
