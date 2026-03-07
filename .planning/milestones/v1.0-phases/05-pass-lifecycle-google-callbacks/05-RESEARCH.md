# Phase 5: Pass Lifecycle + Google Callbacks - Research

**Researched:** 2026-03-06
**Domain:** Pass lifecycle management, Google Wallet PATCH API, Google callback JWT verification, Apple pass expiration, Drizzle schema migration
**Confidence:** HIGH (core APIs verified via official docs; callback JWT verification has one MEDIUM-confidence area)

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Pass status tracking (LIFE-06)**
- Add a top-level `status` column to the passes table: `active | voided | expired`
- Unified status — both platforms follow the same lifecycle. Per-platform generation outcome stays in the existing `appleStatus`/`googleStatus` columns unchanged
- `installed` state is derived, not stored as a column: Apple-installed = a `device_registrations` row exists for this pass; Google-installed = tracked via `google_installed_at` timestamp (set by Google callback OBJECT_SAVE event)
- `downloaded` state tracked by recording when the Apple on-demand download endpoint is hit (a `apple_downloaded_at` timestamp or similar)
- Expiry is a concept tracked on the pass data (valid_until field); expiration != deletion — expired passes stay in wallets as expired/grayed-out. No auto-void job

**PATCH scope (LIFE-02, LIFE-03, LIFE-04)**
- PATCH accepts student data only — same fields as POST. Theme and external_id are immutable after creation
- Full replacement: PATCH accepts the complete student object and replaces the stored snapshot entirely (no sparse merge)
- Only updates platforms that originally succeeded (appleStatus='success' or googleStatus='success') — no retry of previously failed platforms
- PATCH response includes fresh `apple_pass_url` and `google_save_url` with refreshed TTLs (same as POST response shape)
- APNs push is fire-and-forget: PATCH responds immediately (200 with fresh links), APNs notifications sent in background

**Deletion/voiding (LIFE-05)**
- Soft delete: DELETE marks the pass `status='voided'` with a `voided_at` timestamp — row is kept in DB
- On void: call Google Wallet PATCH API to set the GenericObject `state=INACTIVE` (fire-and-forget — if Google call fails, pass is still marked voided in DB)
- Apple: the `/apple-wallet/v1/passes/:passTypeId/:serial` (latest-pass) endpoint returns 401 for voided passes — this is how Apple Wallet removes the pass from the device on next sync
- DELETE HTTP response: 204 No Content
- `device_registrations` are cascade-deleted when the pass row is deleted, but since we soft-delete, they remain until a device tries to fetch (returning 401) at which point Apple removes the registration

**Google Wallet callbacks (GCALL-01, GCALL-02)**
- Callback path: `/google-wallet/v1/callbacks` — mirrors Apple's `/apple-wallet/v1/...` pattern; stable, version-tagged
- Authentication: verify the Google-signed JWT on every callback request (Google provides public key / kid for verification)
- Track both events: `OBJECT_SAVE` and `OBJECT_DELETE`
  - `OBJECT_SAVE` → record `google_installed_at` timestamp on the pass (or set status to reflect installed)
  - `OBJECT_DELETE` → record that the pass was removed from the student's Android device
- Tenant resolution: extract `tenantId` and `passUuid` from the `objectId` in the callback payload using the deterministic scheme: `{issuerId}.{tenantId}_{passUuid}` — no extra DB lookup needed for tenant routing

### Claude's Discretion
- Exact schema migration: column names and types for `status`, `voided_at`, `google_installed_at`, `apple_downloaded_at`
- Whether `apple_downloaded_at` is a timestamp column or a boolean flag
- Exact Google JWT verification implementation (which Google JWKS endpoint to use)
- Whether to add a `google_removed_at` timestamp for OBJECT_DELETE events or just update status
- Error response if PATCH is called on a voided pass (likely 404 or 409)

### Deferred Ideas (OUT OF SCOPE)
None — discussion stayed within phase scope
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| LIFE-02 | Pass data can be updated via API — single API call updates both platforms | Google GenericObject PATCH API (state + textModulesData), APNs push trigger pattern already in codebase |
| LIFE-03 | Apple pass updates trigger APNs push → device query → device fetch flow | `apnsService.sendPassUpdatesToAllDevices` exists and is ready; just needs calling from PATCH handler |
| LIFE-04 | Google pass updates use PATCH on the PassObject via REST API | `PATCH /genericObject/{objectId}` with `textModulesData` replacement; need new `walletPatch` helper |
| LIFE-05 | Passes can be deleted/voided — DB record marked, Apple 401, Google INACTIVE | Google PATCH state=INACTIVE, Apple 401 from latest-pass, soft-delete pattern established |
| LIFE-06 | Pass status tracked through lifecycle states | Schema migration: `status`, `voided_at`, `google_installed_at`, `apple_downloaded_at` columns |
| LIFE-07 | Pass expiration handled correctly — expirationDate (Apple) and validTimeInterval (Google) | Apple: W3C date in pass.json props; Google: validTimeInterval.end.date on GenericObject creation |
| GCALL-01 | Callback endpoint receives Google Wallet save/delete lifecycle events | POST /google-wallet/v1/callbacks; ECv2SigningOnly JWT verification with ECDSA P-256 |
| GCALL-02 | Lifecycle events update pass status in database (installed, removed) | `google_installed_at` on OBJECT_SAVE; optional `google_removed_at` on OBJECT_DELETE |
</phase_requirements>

---

## Summary

Phase 5 turns passes into living documents. The primary technical work splits into three areas: (1) a PATCH/DELETE endpoint pair that updates student data across both platforms and handles the pass void lifecycle, (2) wiring Apple's APNs push flow (already built in Phase 4's `apnsService`) into the PATCH handler, and (3) implementing the Google Wallet callback endpoint that receives `save`/`del` lifecycle events from Android devices.

The Google Wallet GenericObject PATCH API is straightforward — send a PATCH request to the same base URL with just the fields to update (textModulesData and/or state). The complexity is in the callback endpoint: Google sends a cryptographically signed payload using ECv2SigningOnly protocol (ECDSA P-256), and verification requires fetching Google's public keys and constructing a specific byte string for signature validation. The recommended approach uses the Tink library (Java-only); in Node.js this must be implemented with the built-in `crypto` module or a third-party ECDSA library. This is the highest-risk implementation area.

The schema migration is well-understood and follows established project patterns: `status text NOT NULL DEFAULT 'active'`, `voided_at TIMESTAMPTZ`, `google_installed_at TIMESTAMPTZ`, `apple_downloaded_at TIMESTAMPTZ`. No RLS changes are needed (passes table already has RLS; new columns inherit it). The `callbackOptions` URL must be set on each GenericClass — this means the PATCH handler that updates a class (at pass creation time or retroactively) needs to include `callbackOptions.url`.

**Primary recommendation:** Build in this sequence: (1) schema migration + Drizzle types, (2) `walletPatch` helper + Google void PATCH, (3) PATCH/DELETE route handlers, (4) voided status check in latest-pass route, (5) Google callback endpoint with ECv2SigningOnly verification.

---

## Standard Stack

### Core (all already in package.json)
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `drizzle-orm` | 0.45.1 | Schema migration, typed DB updates | Already established in project |
| `google-auth-library` (JWT) | Installed | Service account auth for Google API calls | Already used in `google.signer.ts` |
| `node:crypto` | Built-in | ECDSA P-256 signature verification for Google callbacks | No Tink library for Node.js |
| `passkit-generator` | Installed | Apple pass generation including expirationDate prop | Already used in `apple.signer.ts` |

### No New Packages Needed
All required functionality is achievable with existing dependencies. The Google callback JWT verification uses Node's built-in `crypto` module (ECDSA verify with P-256 keys), so no new npm install is required.

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `node:crypto` for callback verification | `@tink-crypto/tink-node` | Tink is Java-first; Node.js port is experimental and poorly maintained — `node:crypto` with ECDSA is the standard approach |
| Manual fetch for Google PATCH | googleapis client | Same ESM/CJS interop issue documented in project memory; stick with direct fetch pattern |

---

## Architecture Patterns

### Recommended Project Structure Changes
```
src/
├── lib/signers/
│   └── google.signer.ts        # add walletPatch() helper (alongside walletGet/walletPost)
├── services/
│   └── pass.service.ts         # add updatePass(), voidPass()
├── routes/
│   ├── v1/passes.ts            # add PATCH /v1/passes/:id, DELETE /v1/passes/:id
│   └── google-wallet/
│       └── v1/callbacks.ts     # new: Google callback endpoint (POST /google-wallet/v1/callbacks)
├── routes/apple-wallet/
│   └── v1/latest-pass.ts       # modify: check status !== 'voided' before serving
└── db/
    └── migrations/
        └── 0004_pass_lifecycle.sql  # new: status, voided_at, google_installed_at, apple_downloaded_at
```

### Pattern 1: Google GenericObject PATCH
**What:** Send a PATCH request to update specific fields on an existing GenericObject. Arrays are fully replaced (not merged).
**When to use:** Updating student data (full textModulesData replacement) or setting state=INACTIVE/EXPIRED.

```typescript
// Source: https://developers.google.com/wallet/generic/use-cases/updates
// walletPatch helper — follows existing walletGet/walletPost pattern in google.signer.ts
async function walletPatch(path: string, token: string, body: unknown): Promise<number> {
  const res = await fetch(`${WALLET_BASE}${path}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Wallet API PATCH ${path} failed ${res.status}: ${detail}`);
  }
  return res.status;
}

// Usage — void a pass (fire-and-forget pattern, same as APNs pushes in Phase 4)
await walletPatch(`/genericObject/${encodeURIComponent(objectId)}`, accessToken, {
  state: 'INACTIVE',
});

// Usage — update student data on PATCH /v1/passes/:id
await walletPatch(`/genericObject/${encodeURIComponent(objectId)}`, accessToken, {
  textModulesData: buildTextModules(updatedStudent, themeConfig),
  // IMPORTANT: arrays are fully replaced in PATCH — include ALL modules, not just changed ones
});
```

### Pattern 2: Apple Pass Voiding via 401
**What:** Return HTTP 401 from the latest-pass endpoint for voided passes. Apple Wallet detects this on next sync and marks the pass as unavailable.
**When to use:** After a pass is soft-deleted (status='voided').

```typescript
// Source: Apple PassKit Web Service spec (existing latest-pass.ts pattern)
// Add this check BEFORE the If-Modified-Since check in latest-pass.ts:
const pass = await verifyApplePassToken(fastify.db, passTypeId, serialNumber, token);
if (!pass) return reply.code(401).send();

// NEW: check voided status after pass lookup
if ((pass as Pass).status === 'voided') return reply.code(401).send();
```

### Pattern 3: Google Callback ECv2SigningOnly Verification
**What:** Verify the ECDSA P-256 signature on Google's callback payload before processing.
**When to use:** Every POST /google-wallet/v1/callbacks request.

The callback body Google sends:
```json
{
  "signature": "<base64-encoded ECDSA signature>",
  "intermediateSigningKey": {
    "signedKey": "{\"keyValue\":\"<base64 EC public key>\",\"keyExpiration\":\"<millis>\"}",
    "signatures": ["<base64 ECDSA signature>"]
  },
  "protocolVersion": "ECv2SigningOnly",
  "signedMessage": "{\"classId\":\"...\",\"objectId\":\"...\",\"eventType\":\"save\",\"nonce\":\"...\",\"expTimeMillis\":...}"
}
```

After verification, the `signedMessage` JSON (parsed) contains:
| Field | Value |
|-------|-------|
| `classId` | `{issuerId}.{tenantId}.{themeId}` |
| `objectId` | `{issuerId}.{tenantId}_{passUuid}` |
| `eventType` | `"save"` or `"del"` |
| `nonce` | Unique string for deduplication |
| `expTimeMillis` | Expiration timestamp in milliseconds |

Verification steps using `node:crypto`:
```typescript
// Source: https://developers.google.com/pay/api/android/guides/resources/payment-data-cryptography
// + https://gist.github.com/pc-coholic/125340e91b237d4eed9e94f50915048c

import { createVerify } from 'node:crypto';

// Step 1: Fetch Google root public keys
const keysRes = await fetch('https://pay.google.com/gp/m/issuer/keys');
const { keys } = await keysRes.json() as { keys: Array<{ keyValue: string; protocolVersion: string }> };

// Step 2: Build signed string for intermediate key verification
// Format: length(4 LE) || sender_id || length(4 LE) || protocol_version || length(4 LE) || signed_key
function buildSignedString(...parts: string[]): Buffer {
  const buffers: Buffer[] = [];
  for (const part of parts) {
    const encoded = Buffer.from(part, 'utf8');
    const len = Buffer.alloc(4);
    len.writeUInt32LE(encoded.length, 0);
    buffers.push(len, encoded);
  }
  return Buffer.concat(buffers);
}

const SENDER_ID = 'GooglePayPasses';   // not 'Google' — specific to Wallet passes
const ISSUER_ID = process.env.GOOGLE_WALLET_ISSUER_ID!;

// Step 3: Verify intermediate key against Google root keys
const signedKeyStr = body.intermediateSigningKey.signedKey;
const intermediateMsg = buildSignedString(SENDER_ID, 'ECv2SigningOnly', signedKeyStr);
// Try each root key until one validates
// ...then extract intermediateKey.keyValue (EC public key in SPKI format)

// Step 4: Verify signedMessage against intermediate key
const messageMsg = buildSignedString(SENDER_ID, ISSUER_ID, 'ECv2SigningOnly', body.signedMessage);
const verify = createVerify('SHA256');
verify.update(messageMsg);
const valid = verify.verify(
  { key: intermediateKeyPem, format: 'der', type: 'spki', dsaEncoding: 'der' },
  Buffer.from(body.signature, 'base64'),
);

// Step 5: Parse signedMessage and validate expiration
const payload = JSON.parse(body.signedMessage);
if (Date.now() > payload.expTimeMillis) throw new Error('Callback expired');
```

**Confidence: MEDIUM** — the exact byte-string construction and DER/PEM key format handling requires careful testing. The algorithm is documented but Node.js crypto's handling of raw EC public key bytes (base64 encoded, uncompressed point format) vs SPKI format needs validation.

### Pattern 4: Drizzle Partial Update
**What:** Update specific columns on a pass row using Drizzle ORM.
**When to use:** All status/timestamp column updates in pass service.

```typescript
// Source: Drizzle ORM docs (established pattern in pass.service.ts)
await withTenant(db, tenantId, async (tx) => {
  await tx.update(passes)
    .set({
      status:    'voided',
      voidedAt:  new Date(),
      updatedAt: new Date(),
    })
    .where(and(eq(passes.id, passId), eq(passes.tenantId, tenantId)));
});
```

### Pattern 5: callbackOptions on GenericClass
**What:** Set the callback URL on a GenericClass so Google sends lifecycle events.
**When to use:** At class creation time (in `ensureGoogleClass`) or retroactively via PATCH.

```typescript
// Source: https://developers.google.com/wallet/reference/rest/v1/CallbackOptions
// PATCH /genericClass/{classId} with callbackOptions
await walletPatch(`/genericClass/${encodeURIComponent(classId)}`, accessToken, {
  callbackOptions: {
    url: `${process.env.APPLE_WALLET_WEB_SERVICE_URL}google-wallet/v1/callbacks`,
    // updateRequestUrl is deprecated — omit
  },
});
```

**Note:** `callbackOptions` must be set per-class. The `ensureGoogleClass` function currently only creates the class with `{ id: classId }` — it should be updated to include `callbackOptions` at class creation, or a separate PATCH call must set it after class creation.

### Pattern 6: Apple expirationDate in pass.json (LIFE-07)
**What:** Set the pass expiration date in the PKPass props.
**When to use:** At pass creation time when `student.valid_until` is present.

```typescript
// Source: passkit-generator type definitions + Apple PassKit Bundle spec
// Format: W3C date "YYYY-MM-DDTHH:MM:SS±HH:MM" or "YYYY-MM-DDTHH:MMZ"
// Pass expirationDate as a top-level prop (not a field position)

pass = new PKPass(
  {},
  { /* signer certs */ },
  {
    passTypeIdentifier: ...,
    // ...other required props...
    expirationDate: new Date(input.student.valid_until).toISOString(),
    // ISO 8601 string is W3C-compliant: "2025-07-31T23:59:59.000Z"
  },
);
```

**Note on `voided` prop:** passkit-generator v3+ removed the `.void()` method. To set `voided: true` on a pass (causing it to appear as voided in the wallet), pass `voided: true` in the PKPass constructor's third argument. However, the project uses the 401 approach (server returns 401 from latest-pass endpoint) rather than embedding `voided: true` in the .pkpass itself. These are two different mechanisms — the 401 approach is the correct one per the locked decisions.

### Pattern 7: Google validTimeInterval (LIFE-07)
**What:** Set time-based auto-expiration on a Google GenericObject.
**When to use:** At pass creation time; Google auto-moves the pass to "Expired" section up to 24h after the end date passes.

```typescript
// Source: https://developers.google.com/wallet/generic/use-cases/expired-passes
const genericObject = {
  id: objectId,
  classId: classId,
  state: 'ACTIVE',
  // ...other fields...
  validTimeInterval: {
    end: {
      date: input.student.valid_until,  // ISO 8601 string, e.g. "2025-07-31T23:59:59Z"
    },
  },
};
```

### Anti-Patterns to Avoid
- **Sparse-merging textModulesData on Google PATCH:** Google's PATCH replaces arrays in full. If you send only the changed modules, the others disappear. Always rebuild the complete `textModulesData` array.
- **Calling walletPatch with a 404 objectId:** The objectId may not exist if Google generation originally failed (`googleStatus='failed'`). Always check `googleStatus === 'success'` before calling Google PATCH.
- **APNs push inside the PATCH transaction:** APNs is network I/O and fire-and-forget. Call it after the DB update is committed, not inside `withTenant()`.
- **Using the googleapis client for PATCH:** The ESM/CJS interop issue documented in project memory makes Authorization headers unreliable. Use direct `fetch` + `walletPatch` helper.
- **Verifying Google callback without checking `expTimeMillis`:** Even if the signature is valid, an expired message should be rejected.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Service account token acquisition | Custom OAuth2 flow | `JWT` from `google-auth-library` (already in use) | Handles token refresh, expiry, caching |
| HMAC link token refresh on PATCH | New token module | `buildAppleDownloadUrl()` from `link-tokens.ts` | Already exists, tested |
| Google JWT save link re-signing | New JWT module | Existing pattern from `pass.service.ts` `loadGoogleCredentials()` + `jsonwebtoken` | Already exists, tested |
| APNs push broadcast | Custom APNs client | `apnsService.sendPassUpdatesToAllDevices()` | Already built and tested in Phase 4 |
| DB partial updates | Raw SQL SET | Drizzle `.update().set({...})` | Type-safe, established pattern |

---

## Common Pitfalls

### Pitfall 1: textModulesData Array Replacement
**What goes wrong:** PATCH sends only the field that changed; other student fields disappear from the Google pass.
**Why it happens:** Google Wallet PATCH replaces arrays entirely — it does not merge array elements.
**How to avoid:** Always rebuild the complete `textModulesData` array from the updated student snapshot using `buildTextModules()` before calling `walletPatch`.
**Warning signs:** Fields missing from Google pass after an update.

### Pitfall 2: Google Callback Signature Verification Failure
**What goes wrong:** `createVerify` throws or returns `false` even with a valid Google callback.
**Why it happens:** The intermediate key's `keyValue` is a base64-encoded EC public key in uncompressed point format (65 bytes: 04 || x || y). Node.js `crypto.createVerify` expects SPKI-formatted keys, not raw EC points. Need to wrap the raw bytes in an SPKI envelope.
**How to avoid:** Convert the base64 keyValue to SPKI format before passing to `createVerify`, or use `crypto.createPublicKey({ key: Buffer.from(keyValue, 'base64'), format: 'der', type: 'spki' })` if the key is already in SPKI format (which Google's keys.json provides).
**Warning signs:** Verification always fails; check the key encoding format in the Google keys endpoint response.

### Pitfall 3: callbackOptions Not Set on Class
**What goes wrong:** No Google callbacks are received — passes are created but `OBJECT_SAVE` events never arrive.
**Why it happens:** The `callbackOptions.url` must be explicitly set on each GenericClass. New classes created by `ensureGoogleClass` do not get callbacks unless the URL is included at creation or set via a subsequent PATCH.
**How to avoid:** Update `ensureGoogleClass` to include `callbackOptions` at class creation time, or add a separate PATCH call after class creation.
**Warning signs:** `/google-wallet/v1/callbacks` endpoint is never called even after students add passes.

### Pitfall 4: Voided Pass Download Still Works
**What goes wrong:** A voided pass can still be downloaded via the HMAC-token download endpoint.
**Why it happens:** The download endpoint `/v1/passes/:id/apple.pkpass` only checks `appleStatus === 'success'`, not `status !== 'voided'`.
**How to avoid:** Add a `status !== 'voided'` check in `passes-download.ts` after loading the pass record.
**Warning signs:** Students can still download fresh .pkpass for voided passes.

### Pitfall 5: PATCH on Voided Pass
**What goes wrong:** SIS calls PATCH after DELETE — student data is updated on a voided pass.
**Why it happens:** No guard in the PATCH handler against voided status.
**How to avoid:** PATCH handler must check `pass.status !== 'voided'`; return 409 CONFLICT with code `PASS_VOIDED` if the pass is already voided.
**Warning signs:** Updated data appears on a pass that should be inactive.

### Pitfall 6: Google callback nonce not deduped
**What goes wrong:** Duplicate OBJECT_SAVE callbacks set `google_installed_at` multiple times (low severity but wasteful).
**Why it happens:** Google callbacks are delivered on a best-effort basis with retries — duplicates are expected.
**How to avoid:** Either deduplicate via the nonce field (store seen nonces in a short-lived cache or table), or use a DB upsert (`UPDATE ... WHERE google_installed_at IS NULL` or `ON CONFLICT DO NOTHING`). The simplest approach: only update `google_installed_at` if it is currently NULL (`SET google_installed_at = NOW() WHERE id = :passId AND google_installed_at IS NULL`).

---

## Code Examples

### Schema Migration (0004_pass_lifecycle.sql)
```sql
-- Phase 5: Pass lifecycle status tracking
ALTER TABLE passes
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS voided_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS google_installed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS apple_downloaded_at TIMESTAMPTZ;

-- Index for status lookups (voided pass guard in latest-pass)
CREATE INDEX IF NOT EXISTS idx_passes_status ON passes(status) WHERE status != 'active';
```

### Drizzle Schema Addition (schema.ts)
```typescript
// Add to passes table definition (Claude's discretion on column names — these are recommended)
status: text('status')
  .notNull()
  .default('active')
  .$type<'active' | 'voided' | 'expired'>(),
voidedAt:          timestamp('voided_at',           { withTimezone: true }),
googleInstalledAt: timestamp('google_installed_at', { withTimezone: true }),
appleDownloadedAt: timestamp('apple_downloaded_at', { withTimezone: true }),
```

**Recommendation on `apple_downloaded_at`:** Use a timestamp column, not a boolean. A timestamp gives you "when was it first downloaded" for free (NULL = never downloaded), and records the most recent download when updated. No additional boolean column needed.

**Recommendation on `google_removed_at`:** Add a `google_removed_at TIMESTAMPTZ` column (nullable). Storing the timestamp when OBJECT_DELETE is received is more useful than just updating status, since the pass stays `active` in the DB after the student removes it from their Android wallet (only SIS DELETE voids a pass).

### objectId Parsing in Google Callbacks
```typescript
// Parse {issuerId}.{tenantId}_{passUuid} from callback payload
// Source: CONTEXT.md decision — deterministic scheme from PASS-09
function parseObjectId(objectId: string): { tenantId: string; passUuid: string } | null {
  // objectId format: "3388000000023079735.{tenantId}_{passUuid}"
  const dotIdx = objectId.indexOf('.');
  if (dotIdx === -1) return null;
  const rest = objectId.slice(dotIdx + 1);  // "{tenantId}_{passUuid}"
  const underscoreIdx = rest.indexOf('_');
  if (underscoreIdx === -1) return null;
  return {
    tenantId: rest.slice(0, underscoreIdx),
    passUuid: rest.slice(underscoreIdx + 1),
  };
}
```

### PATCH Service Function (pass.service.ts)
```typescript
// updatePass — full student data replacement, fire-and-forget APNs + Google PATCH
export async function updatePass(
  db: FastifyInstance['db'],
  passId: string,
  tenantId: string,
  config: FastifyInstance['config'],
  student: CreatePassInput['student'],
  apnsService: ApnsService,
): Promise<PassResponse> {
  // 1. Load existing pass (same RLS pattern as getPass)
  // 2. Guard: pass must be active (not voided) — return 409 if voided
  // 3. Update studentData snapshot in DB (withTenant, full replacement)
  // 4. If googleStatus='success': walletPatch textModulesData (fire-and-forget)
  // 5. If appleStatus='success': load APNs credential, sendPassUpdatesToAllDevices (fire-and-forget)
  // 6. Build and return PassResponse with fresh links (same shape as createPass response)
}
```

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Embedding full GenericObject in JWT save link | Referencing object by ID only (PASS-09) | Phase 3 decision | Avoids 1800-char JWT limit; object lives in Google's system |
| googleapis client for Wallet API calls | Direct `fetch` with Bearer token | Phase 3 (MEMORY.md) | Fixes ESM/CJS interop issue; same pattern applies to PATCH |
| Apple void via `voided: true` in .pkpass | Server returns 401 from latest-pass endpoint | Standard Apple spec | Cleaner — pass removal happens on device's next sync, not requiring a new .pkpass |
| passkit-generator `.void()` method | `voided` prop in PKPass constructor third arg | v3 breaking change | API changed; our project uses the 401 approach anyway |

---

## Open Questions

1. **Google callback verification: raw EC key vs SPKI format**
   - What we know: Google's public keys endpoint (`https://pay.google.com/gp/m/issuer/keys`) returns keys; `intermediateSigningKey.signedKey` contains a `keyValue` field
   - What's unclear: Whether `keyValue` is in raw uncompressed EC point format (04||x||y, 65 bytes) or already in SPKI format (which `node:crypto` can accept directly)
   - Recommendation: Write a small test that fetches the keys endpoint and inspects the keyValue byte count. If it is 65 bytes it is raw EC; if it is 91 bytes it is SPKI-wrapped. Use `crypto.createPublicKey({ key: rawBytes, format: 'der', type: 'spki' })` for the SPKI case, or manually construct SPKI wrapper for raw case.

2. **callbackOptions: per-class or per-issuer?**
   - What we know: `callbackOptions` is set on the GenericClass resource
   - What's unclear: Whether it needs to be updated if the callback URL changes, and whether existing passes on already-created classes will start getting callbacks after a PATCH to the class
   - Recommendation: Set `callbackOptions` when creating each GenericClass. For existing classes (created in Phase 3), add a one-time migration PATCH in the Wave 0 task that sets `callbackOptions` on all existing classes.

3. **PATCH response shape for `status` field**
   - What we know: POST response includes `id`, `external_id`, `apple_pass_url`, `google_save_url`, `expires_at`
   - What's unclear: Whether the GET and PATCH responses should also expose `status`, `google_installed_at`, `apple_downloaded_at` to SIS
   - Recommendation: Add `status` to the PassResponse type (as `'active' | 'voided' | 'expired'`) so SIS can confirm the current state. Timestamps (`google_installed_at`, `apple_downloaded_at`) are optional additions that could be included in GET but are not strictly needed in PATCH.

---

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest 4.x |
| Config file | none — discovered via `package.json` `"test": "vitest run"` |
| Quick run command | `npx vitest run --reporter=verbose src/services/pass.service.test.ts` |
| Full suite command | `npx vitest run` |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| LIFE-02 | PATCH /v1/passes/:id updates student data and returns fresh links | unit | `npx vitest run src/services/pass.service.test.ts` | Wave 0 |
| LIFE-03 | PATCH triggers APNs sendPassUpdatesToAllDevices for apple-success passes | unit (mock) | `npx vitest run src/services/pass.service.test.ts` | Wave 0 |
| LIFE-04 | PATCH calls walletPatch with rebuilt textModulesData for google-success passes | unit (mock) | `npx vitest run src/lib/signers/google.signer.test.ts` | Wave 0 |
| LIFE-05 | DELETE soft-deletes pass (status=voided), calls Google PATCH state=INACTIVE | unit | `npx vitest run src/services/pass.service.test.ts` | Wave 0 |
| LIFE-05 | latest-pass returns 401 for voided passes | unit | `npx vitest run src/routes/apple-wallet/v1/latest-pass.test.ts` | ✅ (modify) |
| LIFE-06 | GET /v1/passes/:id response includes `status` field | unit | `npx vitest run src/routes/v1/passes.test.ts` | Wave 0 |
| LIFE-07 | Apple pass includes expirationDate in PKPass props | unit | `npx vitest run src/lib/signers/apple.signer.test.ts` | ✅ (modify) |
| LIFE-07 | Google GenericObject includes validTimeInterval.end.date | unit | `npx vitest run src/lib/signers/google.signer.test.ts` | ✅ (modify) |
| GCALL-01 | POST /google-wallet/v1/callbacks rejects invalid/expired JWT | unit | `npx vitest run src/routes/google-wallet/v1/callbacks.test.ts` | Wave 0 |
| GCALL-02 | OBJECT_SAVE callback sets google_installed_at on pass | unit | `npx vitest run src/routes/google-wallet/v1/callbacks.test.ts` | Wave 0 |
| GCALL-02 | OBJECT_DELETE callback sets google_removed_at on pass | unit | `npx vitest run src/routes/google-wallet/v1/callbacks.test.ts` | Wave 0 |

### Sampling Rate
- **Per task commit:** `npx vitest run --reporter=verbose <specific test file>`
- **Per wave merge:** `npx vitest run`
- **Phase gate:** Full suite green before `/gsd:verify-work`

### Wave 0 Gaps
- [ ] `src/services/pass.service.test.ts` — covers LIFE-02, LIFE-03, LIFE-04, LIFE-05 (updatePass, voidPass)
- [ ] `src/routes/v1/passes.test.ts` — covers LIFE-06 (PATCH/DELETE route handlers)
- [ ] `src/routes/google-wallet/v1/callbacks.test.ts` — covers GCALL-01, GCALL-02
- [ ] `src/lib/signers/google.signer.test.ts` — covers LIFE-04, LIFE-07 (walletPatch helper, validTimeInterval)

Existing test files that need modification (not creation):
- `src/routes/apple-wallet/v1/latest-pass.test.ts` — add test case for 401 on voided passes (LIFE-05)
- `src/lib/signers/apple.signer.test.ts` — add test for expirationDate in PKPass props (LIFE-07)

---

## Sources

### Primary (HIGH confidence)
- https://developers.google.com/wallet/generic/use-cases/updates — GenericObject PATCH semantics; array replacement behavior
- https://developers.google.com/wallet/generic/use-cases/expired-passes — state=INACTIVE/EXPIRED, validTimeInterval
- https://developers.google.com/wallet/generic/use-cases/use-callbacks-for-saves-and-deletions — callback payload fields (classId, objectId, eventType, nonce, expTimeMillis)
- https://developers.google.com/wallet/reference/rest/v1/CallbackOptions — callbackOptions.url structure
- https://developers.google.com/pay/api/android/guides/resources/payment-data-cryptography — ECv2SigningOnly verification algorithm, byte-string construction
- Project codebase: `src/lib/signers/google.signer.ts` — walletGet/walletPost pattern; `src/services/apns.service.ts` — fire-and-forget APNs; `src/db/schema.ts` — existing column patterns

### Secondary (MEDIUM confidence)
- https://gist.github.com/pc-coholic/125340e91b237d4eed9e94f50915048c — ECv2SigningOnly Node.js implementation (Python example, but byte-string construction is language-agnostic; confirmed by official cryptography docs)
- https://developers.google.com/wallet/generic-private-pass/use-cases/use-callbacks-for-saves-and-deletions — callback setup, `externalPassId` field name (note: official docs use `externalPassId`, community examples show `objectId` — confirm from actual Google Wallet developer console)
- Search result: expirationDate is W3C date format (ISO 8601 with timezone); confirmed with passkit-generator type definitions

### Tertiary (LOW confidence)
- Notificare blog post (2022) on Node.js Google Wallet callback handling — referenced but article content was CSS-only at fetch time; algorithm details validated against official Google cryptography docs instead

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — all packages already installed, patterns established in project
- Architecture: HIGH — Google PATCH API and Apple 401 mechanism are well-documented; follows established project patterns
- Google callback ECv2 verification: MEDIUM — algorithm is documented but Node.js crypto implementation details (key format) need validation during implementation
- callbackOptions setup: MEDIUM — behavior documented but "does retroactive class PATCH cause existing passes to start delivering callbacks" is not explicitly confirmed
- Pitfalls: HIGH — derived from official docs and existing project decisions

**Research date:** 2026-03-06
**Valid until:** 2026-06-06 (Google Wallet API is stable; ECv2 verification algorithm is unlikely to change)
