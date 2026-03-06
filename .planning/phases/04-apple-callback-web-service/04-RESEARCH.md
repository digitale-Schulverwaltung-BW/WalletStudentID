# Phase 4: Apple Callback Web Service - Research

**Researched:** 2026-03-06
**Domain:** Apple PassKit Web Service protocol, APNs push notifications, device registration persistence
**Confidence:** HIGH

---

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Callback URL path:**
- Stable prefix: `/apple-wallet/v1/...` (e.g., `/apple-wallet/v1/devices/{deviceId}/registrations/{passTypeId}/{serial}`)
- Single global URL for all tenants — tenant context is derived from the `authenticationToken` in each request, not from the URL
- Base URL is config-driven via `APPLE_CALLBACK_BASE_URL` env var; dev environments use ngrok or similar tunnel, production uses the real domain
- Pass Type ID is scoped per tenant — each tenant registers their own Apple Developer pass type (e.g., `pass.com.school.tenant`); the callback URL path reflects each tenant's pass type ID

**APNs push triggers:**
- Pushes fire when the SIS calls `PATCH /v1/passes/{id}` — APNs notifications to all registered devices are sent as part of that same request
- Fire and forget: PATCH responds immediately (200), APNs pushes happen in the background
- If APNs reports an invalid token (expired or unregistered device), that device registration is auto-removed from the database immediately
- Pass versioning tracked via `updatedAt` timestamp on the pass record — device sends `If-Modified-Since` header, server returns 304 if unchanged or the new pass if updated

**Device log handling:**
- Apple device diagnostic logs stored in database with 30-day retention
- Each log entry captures: raw message strings from Apple's payload + full request context (IP, User-Agent, timestamp) + parsed Authorization header linking the log to a specific pass and tenant
- Platform admin endpoint: `GET /admin/device-logs` with filter support by pass serial and tenant — platform admin auth required

**Multi-device behavior:**
- All registered devices for a pass receive APNs push notifications on update — no device prioritization
- De-registration (DELETE from device) removes the record cleanly; re-adding the pass later creates a fresh registration with no special handling
- `GET /apple-wallet/v1/devices/{deviceId}/registrations/{passTypeId}` returns exactly what Apple's spec requires — no stale detection or pruning on this call
- Soft limit on device registrations per pass (configurable per tenant, sensible default around 5 devices); platform admin can override per tenant

### Claude's Discretion
- Exact APNs library choice and connection pooling
- Database schema for device registrations and device logs tables
- Cleanup job scheduling for 30-day log retention
- Default device registration cap value (within the "soft limit" decision above)

### Deferred Ideas (OUT OF SCOPE)
- None — discussion stayed within phase scope
</user_constraints>

---

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| ACALL-01 | Device registration endpoint: `POST /v1/devices/{deviceLibraryId}/registrations/{passTypeId}/{serialNumber}` — stores device-to-pass mapping with push token | Apple Web Service spec confirms exact path, POST method, 201/200/401 status codes, JSON body with pushToken |
| ACALL-02 | Device unregistration endpoint: `DELETE` on same path — removes device-pass registration | Apple Web Service spec confirms DELETE on same path, 200 response, 401 on bad token |
| ACALL-03 | Changed passes query: `GET /v1/devices/{deviceLibraryId}/registrations/{passTypeId}?lastTag={tag}` — returns serial numbers changed since tag | Apple spec: query param is `passesUpdatedSince`, response is `{serialNumbers, lastUpdated}`, 200/204 status codes |
| ACALL-04 | Latest pass serving: `GET /v1/passes/{passTypeId}/{serialNumber}` — returns current .pkpass; supports If-Modified-Since for HTTP 304 | Apple spec confirms endpoint, If-Modified-Since header support, 200/304/401 responses; can reuse generateApplePkpass() from Phase 3 |
| ACALL-05 | Error logging: `POST /v1/log` — receives diagnostic logs from Apple devices | Apple spec: POST body is `{logs: string[]}`, returns 200, no auth required |
| ACALL-06 | APNs push notification integration using p8 auth keys (not yearly-expiring certificates) | @parse/node-apn v7.0.1 supports p8 token auth; wallet pass topic = passTypeIdentifier; payload = `{}`; production APNs only (not sandbox) |
| ACALL-07 | Apple callback URL is on a dedicated, version-stable path (no API versioning) | Locked to `/apple-wallet/v1/` prefix; APPLE_WALLET_WEB_SERVICE_URL already baked into every .pkpass in Phase 3 |
| ACALL-08 | Authentication token from pass.json is validated on every callback request | Authorization header format: `ApplePass {token}`; token already stored as `authToken` in `studentData` JSONB; lookup requires matching passTypeIdentifier + serialNumber to pass record |
</phase_requirements>

---

## Summary

Apple's PassKit Web Service is a five-endpoint protocol that devices use to register for updates, query changed passes, fetch the latest pass binary, and report errors. The protocol is strictly defined: exact HTTP methods, paths, status codes, and header formats must match Apple's specification or devices silently stop working. The `authenticationToken` stored in every pass.json is the per-pass shared secret; Apple devices send it as `ApplePass {token}` in the Authorization header on every call. The server must validate it before responding.

APNs push notifications for wallet passes use an empty `{}` payload and set the topic to the pass type identifier (e.g., `pass.com.school.tenant`). Critically, wallet pass push notifications only work against the **production APNs endpoint** — the sandbox does not deliver them. The recommended library is `@parse/node-apn` (the maintained Parse Community fork), which supports p8 token-based auth. One Provider instance per process should be created per pass type identifier, since each tenant has a different pass type ID.

The project already has the foundational pieces: `authToken` is stored in the `studentData` JSONB column, `APPLE_WALLET_WEB_SERVICE_URL` is baked into every .pkpass, and `generateApplePkpass()` handles pass regeneration. Phase 4 adds three things: the five Apple callback routes under `/apple-wallet/v1/`, two new database tables (`device_registrations` and `device_logs`), and the APNs push service that fires on pass updates.

**Primary recommendation:** Build the five Apple callback routes manually (no third-party web service framework needed — the toolkit is overkill for this project's structure and adds an unnecessary dependency). Use `@parse/node-apn` for APNs push with p8 key auth.

---

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `@parse/node-apn` | 7.0.1 | APNs push notifications via HTTP/2 | Actively maintained fork of node-apn; supports p8 token auth, TypeScript types, HTTP/2 APNs API |
| Drizzle ORM | (existing) | `device_registrations` and `device_logs` table definitions | Already in project; consistent with all other tables |
| node:crypto | (built-in) | `timingSafeEqual` for authenticationToken validation | Already used in Phase 1 for API key verification |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `node-cron` | 3.x | Scheduled cleanup of 30-day-old device logs | Simple cron-style scheduler; register as Fastify plugin on startup |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `@parse/node-apn` | `apns2` (v12.x) | apns2 is also HTTP/2-based and maintained; node-apn has wider adoption for wallet passes with confirmed examples |
| `@parse/node-apn` | Raw `node:http2` fetch to APNs | More control, no dependency, but significantly more boilerplate for JWT signing and connection management |
| `fastify-passkit-webservice` | Manual routes | Toolkit is archived/relocated and adds complexity; manual routes are simpler and fully under project control |

**Installation:**
```bash
npm install @parse/node-apn node-cron
npm install --save-dev @types/node-cron
```

---

## Architecture Patterns

### Route Structure

The Apple callback routes must be on a **dedicated path prefix** separate from the existing `/v1/` tenant API routes. The locked decision is `/apple-wallet/v1/` as the prefix. This prefix is **permanently stable** — it is baked into every `.pkpass` file issued.

```
src/
├── routes/
│   ├── apple-wallet/
│   │   └── v1/
│   │       ├── device-registration.ts    # POST + DELETE /apple-wallet/v1/devices/...
│   │       ├── changed-passes.ts         # GET /apple-wallet/v1/devices/.../registrations/:passTypeId
│   │       ├── latest-pass.ts            # GET /apple-wallet/v1/passes/:passTypeId/:serialNumber
│   │       └── device-log.ts             # POST /apple-wallet/v1/log
├── services/
│   └── apns.service.ts                   # APNs push notification service (Provider lifecycle)
└── plugins/
    └── log-cleanup.ts                    # Scheduled 30-day log retention job
```

### Pattern 1: Apple Authorization Header Validation

Every Apple callback endpoint (except `POST /log`) validates the `Authorization` header containing `ApplePass {authenticationToken}`. The token identifies which pass the device is acting on behalf of.

**What:** Extract the token from the Authorization header, look up the pass record by `passTypeIdentifier` + `serialNumber`, compare the stored `authToken` using `timingSafeEqual`.

**When to use:** On every incoming device request before touching the database.

```typescript
// Source: Apple PassKit Web Service Reference + existing Phase 1 timingSafeEqual pattern
function extractApplePassToken(authHeader: string | undefined): string | null {
  if (!authHeader?.startsWith('ApplePass ')) return null;
  return authHeader.slice('ApplePass '.length).trim();
}

async function verifyPassToken(
  db: DrizzleDB,
  passTypeIdentifier: string,
  serialNumber: string,
  incomingToken: string,
): Promise<Pass | null> {
  const [pass] = await db
    .select()
    .from(passes)
    .where(
      and(
        sql`student_data->>'authToken' = ${incomingToken}`,
        eq(passes.id, serialNumber),
        // passTypeIdentifier validated via credential lookup
      )
    )
    .limit(1);
  if (!pass) return null;
  // timingSafeEqual with length guard (Phase 1 pattern)
  const stored = (pass.studentData as StudentData).authToken ?? '';
  const storedBuf = Buffer.from(stored, 'utf8');
  const incomingBuf = Buffer.from(incomingToken, 'utf8');
  if (storedBuf.length !== incomingBuf.length) return null;
  if (!timingSafeEqual(storedBuf, incomingBuf)) return null;
  return pass;
}
```

**Note:** The `serialNumber` in the Apple callback URL is the pass UUID (Phase 3 decision: PASS-10, UUIDs as serial numbers). The `passTypeIdentifier` maps to a tenant credential's `passTypeId` metadata field.

### Pattern 2: APNs Push — One Provider Per Pass Type ID

`@parse/node-apn` requires one `Provider` per `(key, keyId, teamId)` combination. Since each tenant has their own APNs key and pass type ID, the service should maintain a provider map keyed by tenant ID (created lazily on first push, reused thereafter).

```typescript
// Source: @parse/node-apn README + Apple Developer Forums confirmation
import apn from '@parse/node-apn';

const providers = new Map<string, apn.Provider>();

function getProvider(tenantId: string, keyBuffer: Buffer, keyId: string, teamId: string): apn.Provider {
  const existing = providers.get(tenantId);
  if (existing) return existing;
  const provider = new apn.Provider({
    token: { key: keyBuffer, keyId, teamId },
    production: true, // wallet passes ONLY work on production APNs
  });
  providers.set(tenantId, provider);
  return provider;
}

async function sendPassUpdatePush(
  provider: apn.Provider,
  pushToken: string,
  passTypeIdentifier: string,
): Promise<apn.Responses> {
  const note = new apn.Notification();
  note.topic = passTypeIdentifier;  // REQUIRED for token-based auth
  note.payload = {};                // REQUIRED: empty payload for wallet passes
  return provider.send(note, pushToken);
}
```

**Key pitfall:** Setting `production: false` (sandbox) silently fails for wallet pass pushes — APNs sandbox does not deliver wallet update notifications. Always use `production: true`.

### Pattern 3: Five Apple Callback Endpoints

All five endpoints are registered on the `/apple-wallet/v1/` prefix. The `passTypeIdentifier` URL parameter contains dots (e.g., `pass.com.school.tenant`). Fastify's find-my-way router uses `[^/]+` as the default parameter matcher, which **does match dots** — no special regex is needed.

**Endpoint specifications (exact HTTP status codes from Apple spec):**

| Endpoint | Method | Path | 200 | 201 | 204 | 304 | 401 |
|----------|--------|------|-----|-----|-----|-----|-----|
| Register device | POST | `/apple-wallet/v1/devices/:deviceLibraryId/registrations/:passTypeId/:serialNumber` | Already registered | New registration | - | - | Bad token |
| Unregister device | DELETE | `/apple-wallet/v1/devices/:deviceLibraryId/registrations/:passTypeId/:serialNumber` | Success | - | - | - | Bad token |
| Get changed passes | GET | `/apple-wallet/v1/devices/:deviceLibraryId/registrations/:passTypeId` | Has changes | - | No changes | - | - |
| Get latest pass | GET | `/apple-wallet/v1/passes/:passTypeId/:serialNumber` | Pass data | - | - | Not modified | Bad token |
| Device log | POST | `/apple-wallet/v1/log` | Accepted | - | - | - | - |

**Changed passes query:** Uses `?passesUpdatedSince={tag}` query parameter. The tag is an opaque string the server previously returned as `lastUpdated`. If no tag is provided, return all passes registered for this device under this passTypeId. Response:
```json
{ "serialNumbers": ["uuid-1", "uuid-2"], "lastUpdated": "2026-03-06T10:00:00Z" }
```

**Latest pass:** Device sends `If-Modified-Since` header with the `lastUpdated` value. Compare against `passes.updatedAt`. If unchanged, return 304. If changed, regenerate `.pkpass` via existing `generateApplePkpass()` and respond with `Last-Modified` header.

**Device log:** No auth validation. Accept `{ logs: string[] }` and persist to `device_logs` table. Return 200.

### Pattern 4: Admin Auth Exclusion

The Apple callback routes receive requests from Apple devices, not from the SIS or platform admin. They must be excluded from the existing `adminAuthPlugin`. Following the established pattern (same as themes and pass download):

```typescript
// In src/plugins/admin-auth.ts — add to exclusion list:
// '/apple-wallet/' covers all 5 callback endpoints
```

### Anti-Patterns to Avoid

- **Using sandbox APNs for wallet passes:** Wallet pass push notifications are not delivered via the APNs sandbox. Always set `production: true` in the `@parse/node-apn` Provider config.
- **Returning 404 for unknown devices on GET changed-passes:** Apple spec says 204 (no content), not 404. A 404 may confuse Apple devices.
- **Blocking the PATCH response on APNs push:** Send PATCH response immediately; push APNs in background (`void sendPushNotifications(...).catch(logger.error)`).
- **Validating authenticationToken on POST /log:** The log endpoint requires no authentication — Apple devices may call it even when their token is not valid.
- **Creating a new `apn.Provider` per request:** Provider maintains an HTTP/2 connection pool; creating per-request destroys this benefit and leaks connections.
- **Storing authenticationToken separately:** It is already stored in `studentData.authToken` — no new column needed on the passes table.
- **Using the passTypeIdentifier URL param to identify the tenant directly:** The passTypeIdentifier is in the Apple credential's `metadata.passTypeId`. Look up tenant via pass record, then verify the passTypeIdentifier matches the tenant's credential.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| APNs HTTP/2 connection management | Custom HTTP/2 push client | `@parse/node-apn` | JWT signing, connection pooling, retry logic, error parsing are all handled |
| Apple JWT token for APNs | Custom ES256 JWT signing | `@parse/node-apn` token auth | APNs JWT has strict 1-hour expiry; library auto-refreshes |
| Cron scheduling for log cleanup | `setInterval` / ad-hoc timing | `node-cron` | Proper cron syntax, handles server restart gracefully |

**Key insight:** The APNs HTTP/2 connection requires persistent JWT-authenticated sessions. The library handles JWT refresh (APNs JWTs expire every hour) automatically. Building this manually introduces subtle timing bugs.

---

## Common Pitfalls

### Pitfall 1: APNs Sandbox Does Not Deliver Wallet Pass Pushes
**What goes wrong:** Developer sets `production: false` during development; pushes appear to succeed (APNs returns 200) but the device never fetches the updated pass.
**Why it happens:** Apple's APNs sandbox environment does not route wallet pass update notifications to devices.
**How to avoid:** Always use `production: true`. During development, test the update flow by manually calling the GET changed-passes and GET latest-pass endpoints.
**Warning signs:** APNs returns success but Wallet app never fetches updates.

### Pitfall 2: authenticationToken Must Be 16+ Characters
**What goes wrong:** Passes with a short `authToken` fail device registration silently.
**Why it happens:** Apple enforces a minimum 16-character requirement for the `authenticationToken` in pass.json.
**How to avoid:** The current implementation uses `randomUUID()` for authToken (36 characters). This is already correct and satisfies the requirement.
**Warning signs:** Device adds pass to Wallet but never calls the registration endpoint.

### Pitfall 3: passTypeIdentifier Must Match Credential
**What goes wrong:** A device sends a callback with passTypeIdentifier `pass.com.school.a`, but the server looks up the pass by serial number alone and skips passTypeIdentifier validation.
**Why it happens:** The passTypeIdentifier is a tenant-scoped value; not validating it allows cross-tenant token confusion.
**How to avoid:** When processing any callback, look up the pass by serialNumber, then verify that the tenant's active Apple credential `metadata.passTypeId` matches the passTypeIdentifier in the URL.
**Warning signs:** No immediate error, but tenant isolation is violated.

### Pitfall 4: PUT/PATCH vs POST/DELETE Idempotency
**What goes wrong:** Multiple registrations from the same device create duplicate rows.
**Why it happens:** Apple may retry registration if it doesn't receive a 201 in time. The spec says: return 200 if already registered, 201 if new.
**How to avoid:** Use an `ON CONFLICT DO NOTHING` (upsert) or check for existing row before insert. Return 200 if existing row found, 201 if new row inserted.
**Warning signs:** `device_registrations` table grows unbounded with duplicates.

### Pitfall 5: Missing `Last-Modified` Header on Pass Serving
**What goes wrong:** After serving the updated pass, the device sends the wrong `If-Modified-Since` on the next check.
**Why it happens:** The device uses the `Last-Modified` response header value as its next `If-Modified-Since`. If missing, the device may not cache correctly.
**How to avoid:** Always return `Last-Modified` header (RFC 1123 date format) on the GET latest-pass 200 response. Set it to `passes.updatedAt`.
**Warning signs:** Device repeatedly fetches the pass even when nothing changed.

### Pitfall 6: APNs Invalid Token Must Trigger Immediate Deregistration
**What goes wrong:** Stale push tokens accumulate, wasting APNs calls.
**Why it happens:** When Apple deactivates a device token (device unenrolled pass), APNs returns `410 Gone` or `400 BadDeviceToken`.
**How to avoid:** After each APNs send, inspect `provider.send()` results. For `failed` responses with `reason: 'BadDeviceToken'` or `reason: 'Unregistered'`, delete the device registration from the database immediately.
**Warning signs:** Growing `device_registrations` table without corresponding active devices; APNs errors in logs.

### Pitfall 7: The `/apple-wallet/v1/` Route Prefix vs Existing `/v1/` Prefix
**What goes wrong:** Admin auth plugin blocks Apple device requests because they match `/v1/` path prefix.
**Why it happens:** Existing `adminAuthPlugin` guards all routes matching `/v1/`. Apple callbacks at `/apple-wallet/v1/` do not match this prefix — they are automatically excluded.
**How to avoid:** Register apple-wallet routes WITHOUT the `/v1/` prefix option. The route declares its full path: `/apple-wallet/v1/devices/...`. No additional exclusion in adminAuthPlugin is needed — the path prefix is different enough.
**Warning signs:** Apple devices receive 401 on all callback attempts.

---

## Code Examples

### Device Registrations Table Schema

```typescript
// Source: Apple PassKit Web Service Reference — three-entity model (devices, passes, registrations)
// Implemented as a single flat table for simplicity (no separate devices table needed)
export const deviceRegistrations = pgTable(
  'device_registrations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    deviceLibraryIdentifier: text('device_library_identifier').notNull(),
    pushToken: text('push_token').notNull(),
    passTypeIdentifier: text('pass_type_identifier').notNull(),
    passId: uuid('pass_id')
      .notNull()
      .references(() => passes.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // Unique: one registration per device+pass combination
    uniqueIndex('idx_device_registrations_unique')
      .on(table.deviceLibraryIdentifier, table.passId),
    // Lookup: all devices registered for a pass (for APNs push)
    index('idx_device_registrations_pass')
      .on(table.passId),
    // Lookup: all passes for a device under a passTypeId (for GET changed-passes)
    index('idx_device_registrations_device_type')
      .on(table.deviceLibraryIdentifier, table.passTypeIdentifier),
  ],
);
```

### Device Logs Table Schema

```typescript
// Source: CONTEXT.md decisions — 30-day retention, admin-queryable
export const deviceLogs = pgTable(
  'device_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // Raw log messages from Apple device payload
    logs: jsonb('logs').notNull().$type<string[]>(),
    // Request context
    ip: text('ip'),
    userAgent: text('user_agent'),
    // Parsed from Authorization header (may be null if log has no auth)
    authToken: text('auth_token'),
    passId: uuid('pass_id'),   // nullable — resolved from authToken if possible
    tenantId: uuid('tenant_id'), // nullable — resolved from pass if possible
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_device_logs_pass').on(table.passId),
    index('idx_device_logs_tenant').on(table.tenantId),
    index('idx_device_logs_created').on(table.createdAt),
  ],
);
```

### APNs Service — Provider Lifecycle

```typescript
// Source: @parse/node-apn README + Apple Developer Forums issue #758991
import apn from '@parse/node-apn';

export class ApnsService {
  private providers = new Map<string, apn.Provider>();

  getProvider(tenantId: string, p8Key: Buffer, keyId: string, teamId: string): apn.Provider {
    const cached = this.providers.get(tenantId);
    if (cached) return cached;
    const provider = new apn.Provider({
      token: { key: p8Key, keyId, teamId },
      production: true, // wallet passes: sandbox does NOT deliver
    });
    this.providers.set(tenantId, provider);
    return provider;
  }

  async sendPassUpdate(
    provider: apn.Provider,
    pushToken: string,
    passTypeIdentifier: string,
  ): Promise<{ success: boolean; shouldDeregister: boolean }> {
    const note = new apn.Notification();
    note.topic = passTypeIdentifier; // pass type ID, not app bundle ID
    note.rawPayload = {};            // wallet passes use empty payload

    const result = await provider.send(note, pushToken);
    const failed = result.failed?.[0];
    const shouldDeregister = failed?.response?.reason === 'BadDeviceToken'
      || failed?.response?.reason === 'Unregistered';
    return { success: result.sent?.length > 0, shouldDeregister };
  }

  async shutdown(): Promise<void> {
    for (const provider of this.providers.values()) {
      provider.shutdown();
    }
    this.providers.clear();
  }
}
```

### APNs Credential Storage

The existing `tenant_credentials` table stores Apple credentials. The APNs p8 key for push notifications **is a separate key** from the pass-signing p12 certificate. Phase 4 requires a new credential type `'apple-apns'` or storing p8 key data in the existing credential record's metadata.

Decision needed (Claude's discretion): Store APNs p8 key in a separate credential row (`platform: 'apple-apns'`) or as additional fields in the existing `apple` credential row's metadata. Recommendation: **separate row** with `platform: 'apple-apns'` for clean separation and the ability to rotate independently. Store: p8 key bytes (encrypted), keyId, teamId in metadata.

### Registration Route Pattern

```typescript
// Source: Apple PassKit Web Service Reference + existing project patterns
fastify.put(
  '/apple-wallet/v1/devices/:deviceLibraryId/registrations/:passTypeId/:serialNumber',
  async (request, reply) => {
    // Note: Apple spec says POST, but Apple also documents using PUT; use POST per spec
    const { deviceLibraryId, passTypeId, serialNumber } = request.params;
    const { pushToken } = request.body as { pushToken: string };

    // 1. Validate Authorization: ApplePass {token}
    const token = extractApplePassToken(request.headers.authorization);
    if (!token) return reply.status(401).send();

    // 2. Look up pass by serialNumber, verify authToken + passTypeId
    const pass = await verifyPassToken(fastify.db, passTypeId, serialNumber, token);
    if (!pass) return reply.status(401).send();

    // 3. Upsert registration
    const existing = await checkExistingRegistration(fastify.db, deviceLibraryId, pass.id);
    if (existing) {
      // Update push token in case it changed, return 200
      await updatePushToken(fastify.db, existing.id, pushToken);
      return reply.status(200).send();
    }

    // Insert new registration
    await insertRegistration(fastify.db, deviceLibraryId, pushToken, passTypeId, pass.id);
    return reply.status(201).send();
  },
);
```

---

## DB Schema Additions Required

Phase 4 requires two new database tables and new environment variables.

### New Tables
1. `device_registrations` — device-to-pass mapping with push tokens
2. `device_logs` — Apple diagnostic log storage with 30-day retention

### Migration Pattern
New Drizzle migration file: `src/db/migrations/0006_device_registrations_and_logs.sql`

RLS policy on `device_registrations`: these are internal infrastructure rows (no tenant_id column directly, but linked via pass_id → passes.tenant_id). Apply a permissive policy or use a join-based check. Simplest: no RLS on this table (access is controlled at application layer via token verification).

### New Environment Variables

```env
# APNs push notifications (new for Phase 4)
APNS_KEY_ID=                  # 10-char key ID from Apple Developer
APNS_TEAM_ID=                 # 10-char team ID from Apple Developer
APNS_P8_KEY=                  # Contents of APNsAuthKey_XXXXXXXXXX.p8 (base64-encoded)
```

**Note:** The APNs p8 key is tenant-scoped (each tenant has their own pass type and APNs key). Storing globally in env vars only works if all tenants share one key. The correct approach is to store per-tenant in `tenant_credentials` (encrypted, same pattern as p12 + Google service account). A new credential type `platform: 'apple-apns'` is needed in the credentials system.

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Certificate-based APNs auth (yearly-expiring .p12) | Token-based APNs auth (.p8 key, no expiry) | 2016 | p8 keys don't expire; one key works for multiple pass types |
| HTTP/1.1 binary APNs protocol | HTTP/2 provider API | 2015 (legacy EOL Nov 2020) | Must use HTTP/2; all modern libraries default to it |
| `node-apn` (original) | `@parse/node-apn` (Parse Community fork) | 2022 | Original unmaintained; v7.0.1 published recently |

**Deprecated/outdated:**
- `node-apn` (original): Last release 5 years ago, largely unmaintained — use `@parse/node-apn` instead
- Certificate-based APNs: Works but yearly rotation risk — use p8 token auth (ACALL-06 requirement)

---

## Open Questions

1. **APNs p8 key storage — per-tenant credential row or env var?**
   - What we know: Each tenant has their own Apple Developer account and pass type ID; they need their own APNs key
   - What's unclear: The CONTEXT.md says p8 keys (not p8 auth keys) are referenced for APNs; whether the existing tenant credential system should be extended or a new env-var approach used
   - Recommendation: Add `platform: 'apple-apns'` as a new credential type in `tenant_credentials`. Store encrypted p8 bytes + `{keyId, teamId}` in metadata. This is consistent with how Google service accounts are stored. Requires a credential upload endpoint addition (minor scope expansion or defer to Phase 5 admin tooling).

2. **`node-cron` vs a simple DB-query scheduled job for log cleanup**
   - What we know: 30-day retention is required; logs need periodic deletion
   - What's unclear: Whether the cleanup should run in-process (Fastify plugin) or out-of-process (pg_cron or external cron)
   - Recommendation: In-process with `node-cron` — consistent with the project's single-process architecture and simpler to deploy. Run `DELETE FROM device_logs WHERE created_at < NOW() - INTERVAL '30 days'` daily at 3 AM.

3. **Rate limiting Apple callback endpoints**
   - What we know: Existing global rate limit is 100 requests/minute per tenant/IP
   - What's unclear: Whether Apple devices should be subject to the same rate limit (they don't authenticate with a tenant key, so the rate limit falls back to IP)
   - Recommendation: Exclude `/apple-wallet/` from rate limiting entirely, or set a generous per-IP limit (1000/minute) to avoid blocking legitimate Wallet app behavior.

---

## Sources

### Primary (HIGH confidence)
- Apple PassKit Web Service Reference (archive) — complete 5-endpoint spec, HTTP status codes, Authorization header format `ApplePass {token}`, `passesUpdatedSince` parameter, `{serialNumbers, lastUpdated}` response, empty `{}` APNs payload
- Apple Wallet Developer Guide: Updating a Pass — device registration flow, APNs push trigger, If-Modified-Since semantics, database schema pattern (devices/passes/registrations three-entity model)
- Swagger spec gist (tinovyatkin) — confirmed exact status codes: POST 200/201/401, DELETE 200/401, GET changed-passes 200/204, GET latest-pass 200/401, POST log 200
- Project source code (Phase 3) — `studentData.authToken`, `APPLE_WALLET_WEB_SERVICE_URL`, `generateApplePkpass()` all confirmed in passes-download.ts and pass.service.ts

### Secondary (MEDIUM confidence)
- @parse/node-apn GitHub (parse-community/node-apn) — p8 token auth configuration, `production: true` requirement, one Provider per process recommendation, v7.0.1 is current
- Apple Developer Forums thread #758991 — confirmed: wallet pass push notifications work production only, not sandbox
- node-apn issue #469 — confirmed: both token-based (p8) and certificate auth work for wallet passes; empty `{}` payload confirmed; topic must be set to passTypeIdentifier for token auth
- Rahul Nath blog + .NET implementation — confirmed three-entity schema, passesUpdatedSince semantics, Last-Modified header requirement

### Tertiary (LOW confidence — verify before implementation)
- authenticationToken minimum 16-character requirement — found in one source (PKPassValidator); not confirmed in official Apple docs loaded here. The current UUID-based authToken (36 chars) satisfies any reasonable minimum.
- `@parse/node-apn` v7.0.1 exact version — from search results summary; confirm with `npm show @parse/node-apn version` before installing.

---

## Metadata

**Confidence breakdown:**
- Apple Web Service protocol (endpoints, status codes, header format): HIGH — confirmed from official Apple archive docs and Swagger spec
- APNs push (library, p8 auth, topic, payload, production-only): HIGH — multiple confirmed sources
- DB schema design: HIGH — Apple's three-entity model is well-documented; Drizzle schema follows established project patterns
- authenticationToken minimum length: LOW — single unconfirmed source; UUID satisfies any reasonable requirement
- `node-cron` for log cleanup: MEDIUM — standard pattern, not verified against this project's deploy environment

**Research date:** 2026-03-06
**Valid until:** 2026-06-06 (stable Apple protocol, 90 days)
