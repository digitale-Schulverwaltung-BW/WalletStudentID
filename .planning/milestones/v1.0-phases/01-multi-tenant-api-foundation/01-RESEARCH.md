# Phase 1 Research: Multi-Tenant API Foundation

**Researched:** 2026-03-03
**Phase scope:** Tenant isolation, API key auth, encrypted credentials, database with RLS, API framework
**NOT in scope:** Pass generation, themes, callbacks, download links (later phases)

---

## 1. PostgreSQL Row-Level Security for Multi-Tenant Isolation

### How RLS Works for Multi-Tenancy

PostgreSQL Row-Level Security (RLS) enforces tenant isolation at the database engine level. Every table that holds tenant-scoped data includes a `tenant_id` column. RLS policies filter rows so that queries can only see rows matching the current tenant context -- even if the application code has a bug that omits a WHERE clause.

The pattern uses session-scoped runtime parameters set per-transaction:

```sql
-- Enable RLS on a table
ALTER TABLE api_keys ENABLE ROW LEVEL SECURITY;

-- Create a policy that checks the session variable
CREATE POLICY tenant_isolation ON api_keys
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', TRUE), '')::uuid);

-- Per-request: set the tenant context before any queries
SET LOCAL app.tenant_id = 'c4062d63-335e-4631-b03c-504d0eb88122';
SELECT * FROM api_keys;  -- only sees rows for that tenant
```

Key points:
- `SET LOCAL` scopes the variable to the current transaction only (safe for connection pooling)
- `current_setting('app.tenant_id', TRUE)` -- the `TRUE` parameter returns NULL instead of erroring if the variable is unset, which means an unset tenant context returns zero rows (fail-safe)
- `NULLIF(..., '')` ensures empty strings also return zero rows
- Every table with tenant data needs its own policy
- The database superuser and table owner bypass RLS by default -- the application should connect as a non-owner role

### Drizzle ORM RLS Support (Verified 2026-03-03)

Drizzle ORM has first-class RLS support as of v1.0.0-beta.1+:

```typescript
import { integer, pgTable, pgPolicy, uuid, text } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

// Option A: Enable RLS with .withRLS() (beta 1+)
export const tenants = pgTable.withRLS('tenants', {
  id: uuid('id').primaryKey(),
  name: text('name').notNull(),
});

// Option B: Define inline policies (adding a policy auto-enables RLS)
export const apiKeys = pgTable('api_keys', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  keyHash: text('key_hash').notNull(),
}, (t) => [
  pgPolicy('tenant_isolation', {
    as: 'permissive',
    for: 'all',
    using: sql`tenant_id = NULLIF(current_setting('app.tenant_id', TRUE), '')::uuid`,
  }),
]);
```

**Transaction pattern for setting tenant context with postgres.js driver:**

```typescript
import { drizzle } from 'drizzle-orm/postgres-js';
import { sql } from 'drizzle-orm';

// Within each request handler, wrap queries in a transaction:
await db.transaction(async (tx) => {
  await tx.execute(sql`SELECT set_config('app.tenant_id', ${tenantId}, TRUE)`);
  // All subsequent queries in this transaction are tenant-scoped by RLS
  const keys = await tx.select().from(apiKeys);
});
```

The `TRUE` parameter in `set_config` means "local to current transaction" -- equivalent to `SET LOCAL`.

### Connection Pooling Warning

`SET LOCAL` and `set_config(..., TRUE)` scope to the current transaction only, so they are safe with connection pools including postgres.js's built-in pool. However, plain `SET` (without LOCAL) persists on the connection and WILL leak tenant context across requests in a pooled environment. Always use `SET LOCAL` or `set_config` with the `is_local` parameter set to `TRUE`.

### Tables That Need RLS Policies

For Phase 1:
- `api_keys` -- must be tenant-scoped (keys belong to tenants)
- `tenant_credentials` -- must be tenant-scoped (credentials belong to tenants)

Tables that do NOT need RLS:
- `tenants` -- the tenant table itself is managed by platform operators, not tenant-scoped queries

Later phases will add RLS to: `themes`, `passes`, `device_registrations`, `download_links`.

### RLS Testing Strategy

Testing that RLS actually works requires running queries against a real PostgreSQL instance with RLS enabled. Vitest + Testcontainers spins up a real PostgreSQL container for integration tests. Key test cases:

1. **No tenant context set -> zero rows returned** (not an error, just empty)
2. **Tenant A context -> only tenant A's rows visible**
3. **Raw SQL without tenant context -> zero rows** (the success criterion from the phase spec)
4. **Cannot update/delete rows belonging to another tenant**

---

## 2. API Key Authentication

### Design Decisions (from CONTEXT.md)

- Multiple active keys per tenant (supports rotation without downtime)
- Visible prefix for identification (e.g., `sk_live_abc...`)
- Show-once: key shown at creation, never retrievable again (only hash stored)
- Header-based authentication (Claude's discretion on format)

### Recommended API Key Format

```
wsi_live_{32 random chars}
```

- `wsi_` -- project prefix (WalletStudentID), makes keys recognizable
- `live_` -- environment indicator (future: `test_`)
- 32 random characters via `nanoid` with a URL-safe alphabet

Total length: ~40 characters. Recognizable in logs, config files, and support tickets without exposing the secret portion.

### Hashing with Argon2

Two packages available:
- `argon2` (v0.44.0) -- C bindings via node-gyp, well-established, 0.44.0 current
- `@node-rs/argon2` (v2.0.2) -- Rust bindings via NAPI-RS, no node-gyp needed, cross-platform, smaller install

**Recommendation: `@node-rs/argon2`** -- avoids node-gyp build complexity in Docker, pre-built binaries for all platforms including Apple Silicon, smaller install footprint.

```typescript
import { hash, verify } from '@node-rs/argon2';

// On key creation:
const rawKey = generateApiKey();  // wsi_live_...
const keyHash = await hash(rawKey);
// Store keyHash in database, return rawKey to user ONCE

// On request authentication:
const isValid = await verify(storedHash, providedKey);
```

**Performance consideration:** Argon2 hashing is intentionally slow (~100-500ms depending on parameters). For API key verification on every request, this latency is acceptable because:
1. It happens once per request, not per query
2. The result can be cached briefly (e.g., LRU cache with 60-second TTL on the resolved tenant)
3. The security benefit (resistant to database leak + brute force) outweighs the latency

### Authentication Hook Placement

Fastify recommends using `onRequest` or `preParsing` hooks for authentication that only needs headers (not the request body). API key auth reads from the `Authorization` header, so it should run at `onRequest` -- before the body is parsed, preventing memory allocation for malicious payloads on unauthenticated requests.

```typescript
// Recommended: onRequest hook (before body parsing)
fastify.addHook('onRequest', async (request, reply) => {
  // Skip for health check and other public routes
  if (request.url === '/health') return;

  const authHeader = request.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    return reply.code(401).send({ error: { code: 'MISSING_API_KEY', message: 'Authorization header required' } });
  }

  const apiKey = authHeader.slice(7);
  const tenant = await resolveTenant(apiKey);  // hash + lookup + cache
  if (!tenant) {
    return reply.code(401).send({ error: { code: 'INVALID_API_KEY', message: 'Invalid API key' } });
  }

  request.tenant = tenant;  // propagate to all downstream code
});
```

### Key Prefix for Fast Rejection

Store a prefix hash or the first 8 characters of the key as a non-secret index column. This allows the database lookup to narrow down which hash to verify against without trying every stored hash:

```sql
-- Find candidate keys by prefix, then verify the full hash in application code
SELECT key_hash, tenant_id FROM api_keys
WHERE key_prefix = 'wsi_live_' AND status = 'active';
```

Actually, a better approach: store a SHA-256 hash of the full key as a lookup column (fast, non-reversible) alongside the Argon2 hash (slow, for security). On auth: SHA-256 the incoming key, look up the row by SHA-256 hash (O(1) indexed lookup), then verify the Argon2 hash as a security confirmation. This avoids trying multiple Argon2 verifications.

**Revised pattern:**
```typescript
// On key creation:
const rawKey = generateApiKey();
const lookupHash = crypto.createHash('sha256').update(rawKey).digest('hex');
const argon2Hash = await hash(rawKey);
// Store both: lookupHash (indexed, for fast lookup) + argon2Hash (for security verification)

// On authentication:
const lookupHash = crypto.createHash('sha256').update(providedKey).digest('hex');
const row = await db.select().from(apiKeys).where(eq(apiKeys.lookupHash, lookupHash));
if (!row) return unauthorized();
const isValid = await verify(row.argon2Hash, providedKey);
if (!isValid) return unauthorized();
```

### Tenant Resolution Caching

After resolving a tenant from an API key, cache the result briefly to avoid hitting the database + Argon2 on every request:

```typescript
// LRU cache: SHA-256(apiKey) -> { tenantId, tenantConfig }
// TTL: 60 seconds (short enough to respect key revocation)
// Max size: 1000 entries (well beyond expected concurrent tenant count)
```

When a key is revoked, the cache naturally expires within 60 seconds. For immediate revocation, clear the specific cache entry on key deletion.

---

## 3. Credential Encryption at Rest

### Requirements (from CONTEXT.md)

- Apple .p12 certificates + passphrase stored encrypted
- Google service account JSON stored encrypted
- Never logged, never exposed in API responses
- Encryption approach: Claude's discretion

### Recommended: Application-Level AES-256-GCM Envelope Encryption

**Why application-level over pgcrypto:**
- pgcrypto requires the encryption key to be passed in SQL queries, which means it appears in PostgreSQL query logs
- Application-level encryption means the key never touches the database
- AES-256-GCM provides authenticated encryption (tamper detection)
- Node.js built-in `crypto` module handles this with zero dependencies

**Envelope encryption pattern:**

```
Master Key (env var / secret manager)
  |
  v
Data Encryption Key (DEK) -- unique per credential record
  |
  v
Encrypted credential data (stored in database)
```

Each credential record stores:
- `encrypted_data` -- AES-256-GCM ciphertext (the .p12 binary or JSON string)
- `iv` -- 12-byte initialization vector (unique per encryption operation)
- `auth_tag` -- 16-byte GCM authentication tag
- `key_id` -- reference to which master key version was used (supports key rotation)

```typescript
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

function encrypt(plaintext: Buffer, masterKey: Buffer): EncryptedPayload {
  const iv = randomBytes(12);  // 96-bit IV for GCM
  const cipher = createCipheriv('aes-256-gcm', masterKey, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return { encrypted, iv, authTag };
}

function decrypt(payload: EncryptedPayload, masterKey: Buffer): Buffer {
  const decipher = createDecipheriv('aes-256-gcm', masterKey, payload.iv);
  decipher.setAuthTag(payload.authTag);
  return Buffer.concat([decipher.update(payload.encrypted), decipher.final()]);
}
```

**Master key management:**
- Phase 1: master key from environment variable (`CREDENTIAL_ENCRYPTION_KEY`)
- The `key_id` column supports future rotation: new credentials use the new key, old credentials are re-encrypted during a migration
- Production upgrade path: AWS KMS, Google Cloud KMS, or HashiCorp Vault

### Database Schema for Credentials

```sql
CREATE TABLE tenant_credentials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  platform TEXT NOT NULL CHECK (platform IN ('apple', 'google')),
  encrypted_data BYTEA NOT NULL,
  iv BYTEA NOT NULL,
  auth_tag BYTEA NOT NULL,
  key_id TEXT NOT NULL DEFAULT 'v1',  -- master key version
  metadata JSONB NOT NULL DEFAULT '{}',  -- non-sensitive: expiry date, Pass Type ID, etc.
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, platform)  -- one credential per platform per tenant
);
```

The `metadata` column stores non-sensitive extracted information:
- Apple: `{ passTypeId, teamId, expiresAt, commonName }`
- Google: `{ clientEmail, projectId }`

This allows queries like "which tenants have certificates expiring soon?" without decrypting.

---

## 4. Credential Upload and Validation

### Apple .p12 Certificate Validation

On upload, parse the .p12 to validate before encrypting and storing:

1. **Parse the PKCS#12 container** using `node-forge` (v1.3.3 current)
2. **Verify the passphrase** -- reject if decryption fails
3. **Extract the certificate chain** -- find the Pass Type ID certificate
4. **Check expiration** -- `validity.notAfter` must be in the future
5. **Extract Pass Type ID** -- from the certificate's subject or extension (e.g., `pass.com.school.studentid`)
6. **Extract Team ID** -- from the Organizational Unit field
7. **Store metadata** alongside encrypted credential

```typescript
import forge from 'node-forge';

function validateAppleP12(p12Buffer: Buffer, passphrase: string): AppleCertMetadata {
  const p12Asn1 = forge.asn1.fromDer(forge.util.createBuffer(p12Buffer));
  const p12 = forge.pkcs12.pkcs12FromAsn1(p12Asn1, passphrase);

  const certBags = p12.getBags({ bagType: forge.pki.oids.certBag });
  const certs = certBags[forge.pki.oids.certBag]?.map(b => b.cert).filter(Boolean);

  if (!certs?.length) throw new ValidationError('INVALID_CERTIFICATE', 'No certificates found in .p12 file');

  const signingCert = certs[0];  // Pass Type ID certificate
  const now = new Date();
  if (signingCert.validity.notAfter < now) {
    throw new ValidationError('CERTIFICATE_EXPIRED', `Certificate expired on ${signingCert.validity.notAfter.toISOString()}`);
  }

  // Extract Pass Type ID and Team ID from subject
  const commonName = signingCert.subject.getField('CN')?.value;  // e.g., "Pass Type ID: pass.com.school.studentid"
  const orgUnit = signingCert.subject.getField('OU')?.value;     // Team ID

  return {
    passTypeId: extractPassTypeId(commonName),
    teamId: orgUnit,
    expiresAt: signingCert.validity.notAfter,
    commonName,
  };
}
```

**WWDR Certificate:** Apple Wallet requires the WWDR G4 intermediate certificate for signing. This certificate is NOT per-tenant -- it is a single Apple-issued cert used by all tenants. It expires 12/10/2030. Pin it in the application deployment (environment variable or bundled file), not uploaded per-tenant.

**OpenSSL 3.0 compatibility note:** macOS Keychain exports .p12 files using the RC2-40-CBC cipher, which OpenSSL 3.0+ does not support by default. If validation fails with a PKCS12 parse error, the .p12 may need re-encryption. node-forge handles this in JavaScript (no OpenSSL dependency), sidestepping the issue.

### Google Service Account Validation

On upload, parse and validate the JSON key file:

1. **Parse JSON** -- reject if malformed
2. **Check required fields** -- `type`, `project_id`, `private_key_id`, `private_key`, `client_email`, `client_id`, `auth_uri`, `token_uri`
3. **Verify `type` is `service_account`**
4. **Validate the private key format** -- must be a valid PEM-encoded RSA private key
5. **Dry-run authentication** -- attempt to get an access token using google-auth-library to verify the credentials are live

```typescript
import { GoogleAuth } from 'google-auth-library';

async function validateGoogleCredentials(keyJson: object): Promise<GoogleCredMetadata> {
  // Structural validation
  const required = ['type', 'project_id', 'private_key', 'client_email'];
  for (const field of required) {
    if (!(field in keyJson)) {
      throw new ValidationError('MISSING_FIELD', `Google service account JSON missing required field: ${field}`);
    }
  }
  if (keyJson.type !== 'service_account') {
    throw new ValidationError('INVALID_CREDENTIAL_TYPE', `Expected type "service_account", got "${keyJson.type}"`);
  }

  // Dry-run: attempt to authenticate
  const auth = new GoogleAuth({
    credentials: keyJson,
    scopes: ['https://www.googleapis.com/auth/wallet_object.issuer'],
  });

  try {
    const client = await auth.getClient();
    await client.getAccessToken();  // will fail if credentials are invalid
  } catch (err) {
    throw new ValidationError('GOOGLE_AUTH_FAILED', `Google authentication failed: ${err.message}. Verify the service account has Wallet API access.`);
  }

  return {
    clientEmail: keyJson.client_email,
    projectId: keyJson.project_id,
  };
}
```

### File Upload via Fastify Multipart

Use `@fastify/multipart` (v9.4.0) for binary file upload:

```typescript
import multipart from '@fastify/multipart';

// Register with limits
fastify.register(multipart, {
  limits: {
    fileSize: 10 * 1024 * 1024,  // 10 MB max (certificates are typically <100KB)
    files: 1,
  },
});

// Route handler for Apple credential upload
fastify.post('/v1/tenants/:tenantId/credentials/apple', async (request, reply) => {
  const data = await request.file();
  if (!data) throw new ValidationError('MISSING_FILE', 'No file uploaded');

  const buffer = await data.toBuffer();
  const passphrase = data.fields.passphrase?.value;

  // Validate, extract metadata, encrypt, store
  const metadata = validateAppleP12(buffer, passphrase);
  const encrypted = encrypt(buffer, masterKey);
  await storeCredential(request.tenant.id, 'apple', encrypted, metadata);

  return { platform: 'apple', ...metadata, encryptedData: undefined };
});
```

### Credential Rotation Strategy

The CONTEXT.md says credential rotation approach is at Claude's discretion. Recommended: **upload-alongside with activation**:

1. Upload new credential -- stored as `pending` alongside the current `active` credential
2. Validate the new credential thoroughly
3. Activate the new credential -- atomically swap `active` to `previous`, `pending` to `active`
4. The `previous` credential is kept for a grace period (e.g., 7 days) then deleted

This approach allows:
- Zero-downtime rotation (new credential is validated before activation)
- Rollback if the new credential has issues
- Yearly Apple cert renewal without service interruption

Schema addition:
```sql
-- Extend the unique constraint to include status
ALTER TABLE tenant_credentials DROP CONSTRAINT tenant_credentials_tenant_id_platform_key;
-- Allow multiple credentials per platform, but only one active
CREATE UNIQUE INDEX idx_active_credential ON tenant_credentials (tenant_id, platform)
  WHERE status = 'active';
```

---

## 5. Fastify API Framework

### Verified Package Versions (npm, 2026-03-03)

| Package | Version | Purpose |
|---------|---------|---------|
| fastify | 5.7.4 | HTTP framework |
| @fastify/multipart | 9.4.0 | File upload (credential upload) |
| @fastify/rate-limit | 10.3.0 | Rate limiting per tenant |
| @fastify/helmet | 13.0.2 | Security headers |
| @fastify/env | 5.0.3 | Environment variable management |
| @fastify/swagger | 9.7.0 | OpenAPI spec generation |
| drizzle-orm | 0.45.1 (stable) / 1.0.0-beta.15 (beta) | Database ORM |
| drizzle-kit | 0.31.9 (stable) / 1.0.0-beta.15 (beta) | Migrations |
| postgres | 3.4.8 | PostgreSQL driver |
| @node-rs/argon2 | 2.0.2 | API key hashing |
| nanoid | 5.1.6 | Secure token generation |
| node-forge | 1.3.3 | .p12 certificate parsing |
| google-auth-library | 10.6.1 | Google credential validation |
| passkit-generator | 3.5.7 | (Phase 3, not Phase 1) |
| typescript | 5.9.3 | Language |
| tsx | 4.21.0 | Development runner |
| tsup | 8.5.1 | Production build |
| vitest | 4.0.18 | Testing |
| @testcontainers/postgresql | 11.12.0 | Integration test containers |
| pino-pretty | 13.1.3 | Dev log formatting |

**Drizzle ORM version decision:** Use `0.45.1` (stable). The 1.0.0-beta has RLS helper APIs like `.withRLS()` and `pgPolicy()`, but the same functionality can be achieved with raw SQL in migrations on the stable version. Using beta in production is risky. Raw SQL migrations for RLS policies are explicit and debuggable.

**Alternative approach if using stable Drizzle:** Define RLS policies in SQL migration files rather than in the Drizzle schema:

```sql
-- In a migration file:
ALTER TABLE api_keys ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON api_keys
  FOR ALL
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', TRUE), '')::uuid);
```

This keeps RLS logic explicit and visible in migrations, regardless of Drizzle version.

### Structured Error Response Format

Requirement API-03 specifies: `{ error: { code, message, details[] } }` with correct HTTP status codes.

```typescript
// Standard error response shape
interface ErrorResponse {
  error: {
    code: string;           // Machine-readable: INVALID_CERTIFICATE, TENANT_INACTIVE, etc.
    message: string;        // Human-readable summary
    details?: ErrorDetail[];// Field-level validation errors
  };
}

interface ErrorDetail {
  field: string;            // JSON path: "body.name", "params.tenantId"
  code: string;             // Validation-specific: REQUIRED, INVALID_FORMAT, TOO_SHORT
  message: string;          // Human-readable: "Name is required"
}
```

Implementation via Fastify's `setErrorHandler`:

```typescript
fastify.setErrorHandler((error, request, reply) => {
  // Validation errors from Ajv
  if (error.validation) {
    const details = error.validation.map(v => ({
      field: `${error.validationContext}.${v.instancePath?.replace('/', '') || v.params?.missingProperty}`,
      code: v.keyword?.toUpperCase() || 'VALIDATION_ERROR',
      message: v.message,
    }));
    return reply.code(400).send({
      error: { code: 'VALIDATION_ERROR', message: 'Request validation failed', details },
    });
  }

  // Application errors with known codes
  if (error.code) {
    return reply.code(error.statusCode || 500).send({
      error: { code: error.code, message: error.message },
    });
  }

  // Unexpected errors
  request.log.error(error);
  return reply.code(500).send({
    error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' },
  });
});
```

### Request Validation with Ajv

Fastify's built-in Ajv integration validates request body, params, query, and headers against JSON Schema before the handler runs. Configure Ajv for maximum developer feedback:

```typescript
const fastify = Fastify({
  ajv: {
    customOptions: {
      allErrors: true,      // Report ALL validation errors, not just the first
      removeAdditional: true, // Strip unknown fields (security)
      coerceTypes: false,    // Strict typing -- don't auto-coerce strings to numbers
    },
  },
});
```

### API Versioning (API-04)

URL path versioning: all Phase 1 routes live under `/v1/`:

```
POST   /v1/tenants                          -- create tenant
GET    /v1/tenants/:tenantId                -- get tenant
PATCH  /v1/tenants/:tenantId                -- update tenant
POST   /v1/tenants/:tenantId/api-keys       -- create API key
DELETE /v1/tenants/:tenantId/api-keys/:keyId -- revoke API key
POST   /v1/tenants/:tenantId/credentials/apple   -- upload Apple cert
POST   /v1/tenants/:tenantId/credentials/google  -- upload Google creds
GET    /v1/tenants/:tenantId/credentials         -- list credential status (no secrets)
GET    /health                               -- health check (no auth)
```

The health check and future Apple callback endpoints live OUTSIDE `/v1/` since they must be version-stable.

### Health Check Endpoint (API-05)

```typescript
fastify.get('/health', async (request, reply) => {
  const dbCheck = await checkDatabaseConnectivity();
  const status = dbCheck.ok ? 'healthy' : 'degraded';

  return reply.code(dbCheck.ok ? 200 : 503).send({
    status,
    timestamp: new Date().toISOString(),
    checks: {
      database: { status: dbCheck.ok ? 'up' : 'down', latencyMs: dbCheck.latencyMs },
    },
  });
});
```

### Plugin Architecture for Multi-Tenancy

Fastify plugins encapsulate functionality with their own scope. Organize the Phase 1 application as:

```
src/
  app.ts                    -- Fastify app factory
  plugins/
    database.ts             -- PostgreSQL connection + Drizzle setup
    auth.ts                 -- API key auth hook + tenant resolution
    error-handler.ts        -- Structured error response formatting
  routes/
    health.ts               -- GET /health (no auth)
    v1/
      tenants.ts            -- Tenant CRUD (platform admin auth)
      api-keys.ts           -- API key management
      credentials.ts        -- Credential upload + management
  services/
    tenant.service.ts       -- Tenant business logic
    api-key.service.ts      -- Key generation, hashing, verification
    credential.service.ts   -- Encryption, validation, storage
  db/
    schema.ts               -- Drizzle schema definitions
    migrations/             -- SQL migration files
  lib/
    encryption.ts           -- AES-256-GCM encrypt/decrypt
    errors.ts               -- Custom error classes with codes
```

---

## 6. Database Schema Design

### Core Tables for Phase 1

```sql
-- Tenants
CREATE TABLE tenants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,            -- URL-friendly identifier
  contact_email TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  settings JSONB NOT NULL DEFAULT '{}', -- extensible config
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- API Keys (tenant-scoped, RLS enforced)
CREATE TABLE api_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,                   -- human label: "Production SIS", "Staging"
  key_prefix TEXT NOT NULL,             -- first 12 chars for identification: "wsi_live_abc"
  lookup_hash TEXT NOT NULL UNIQUE,     -- SHA-256 for fast indexed lookup
  key_hash TEXT NOT NULL,               -- Argon2 for security verification
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  last_used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ
);

ALTER TABLE api_keys ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON api_keys
  FOR ALL USING (tenant_id = NULLIF(current_setting('app.tenant_id', TRUE), '')::uuid);

-- Tenant Credentials (encrypted, tenant-scoped, RLS enforced)
CREATE TABLE tenant_credentials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  platform TEXT NOT NULL CHECK (platform IN ('apple', 'google')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending', 'previous')),
  encrypted_data BYTEA NOT NULL,
  iv BYTEA NOT NULL,
  auth_tag BYTEA NOT NULL,
  key_id TEXT NOT NULL DEFAULT 'v1',
  metadata JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE tenant_credentials ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON tenant_credentials
  FOR ALL USING (tenant_id = NULLIF(current_setting('app.tenant_id', TRUE), '')::uuid);

-- Only one active credential per platform per tenant
CREATE UNIQUE INDEX idx_active_credential
  ON tenant_credentials (tenant_id, platform) WHERE status = 'active';
```

### Forward-Compatible Schema Decisions

These columns/tables are NOT in Phase 1 but the schema should accommodate them without migration pain:

- **passes table** (Phase 3): will reference `tenant_id` and need RLS
- **themes table** (Phase 2): will reference `tenant_id` and need RLS
- **device_registrations table** (Phase 4): will reference tenant via pass -> tenant

The `tenants.settings` JSONB column is extensible for future per-tenant configuration without schema changes.

### Indexes

```sql
-- Fast API key lookup
CREATE INDEX idx_api_keys_lookup_hash ON api_keys (lookup_hash) WHERE status = 'active';

-- Fast tenant lookup by slug
CREATE INDEX idx_tenants_slug ON tenants (slug);

-- Credential lookup by tenant and platform
CREATE INDEX idx_credentials_tenant_platform ON tenant_credentials (tenant_id, platform) WHERE status = 'active';
```

---

## 7. Security Considerations

### Auth Error Specificity

From CONTEXT.md: "Claude's discretion -- balance security and developer experience."

**Recommendation:** Return different error codes for different auth failures, but do NOT reveal whether a specific API key exists:

| Scenario | HTTP Status | Error Code | Message |
|----------|-------------|------------|---------|
| No Authorization header | 401 | MISSING_API_KEY | Authorization header required |
| Malformed header | 401 | INVALID_API_KEY | Invalid API key format |
| Key not found / invalid | 401 | INVALID_API_KEY | Invalid API key |
| Key revoked | 401 | INVALID_API_KEY | Invalid API key |
| Tenant inactive | 403 | TENANT_INACTIVE | Tenant is inactive |
| Wrong tenant for resource | 404 | NOT_FOUND | Resource not found |

Note: "Key not found" and "Key revoked" return the same error code/message. An attacker should not be able to distinguish between a non-existent key and a revoked key.

### Rate Limiting

From CONTEXT.md: "Claude's discretion on retry-after headers and quota info."

`@fastify/rate-limit` (v10.3.0) supports per-key rate limiting:

```typescript
fastify.register(rateLimit, {
  max: 100,                // 100 requests per window
  timeWindow: '1 minute',
  keyGenerator: (request) => request.tenant?.id || request.ip,
  addHeaders: {
    'x-ratelimit-limit': true,
    'x-ratelimit-remaining': true,
    'x-ratelimit-reset': true,
    'retry-after': true,
  },
});
```

Rate limit error response follows the standard error format:
```json
{
  "error": {
    "code": "RATE_LIMIT_EXCEEDED",
    "message": "Too many requests. Retry after 45 seconds.",
    "details": [{ "field": "headers.retry-after", "code": "RETRY_AFTER", "message": "45" }]
  }
}
```

### Credential Security Checklist

- [ ] Credentials encrypted with AES-256-GCM before database storage
- [ ] Master encryption key from environment variable, never in code
- [ ] Credential lookup uses tenant_id from authenticated API key only, never from request body
- [ ] Decrypted credentials never logged (Pino serializer strips them)
- [ ] API responses for credential endpoints return metadata only, never the encrypted data
- [ ] RLS ensures credential queries are tenant-scoped even if application code has a bug
- [ ] .p12 passphrase stored encrypted alongside the .p12 (same encryption, separate field or within the encrypted blob)

---

## 8. Tenant Management

### Tenant Data Fields

From CONTEXT.md: "Exact tenant data fields beyond name and contact are at Claude's discretion."

Recommended fields:

| Field | Type | Required | Purpose |
|-------|------|----------|---------|
| id | UUID | auto | Primary key |
| name | TEXT | yes | School display name |
| slug | TEXT | yes | URL-friendly identifier (unique) |
| contact_email | TEXT | no | Primary contact for operations |
| contact_name | TEXT | no | Contact person name |
| status | TEXT | yes | `active` or `inactive` |
| settings | JSONB | yes | Extensible config (timezone, locale, etc.) |
| created_at | TIMESTAMPTZ | auto | Record creation |
| updated_at | TIMESTAMPTZ | auto | Last modification |

The `settings` JSONB field allows per-tenant configuration without schema changes. Examples of future settings:
- `{ "timezone": "Europe/Berlin" }`
- `{ "defaultThemeId": "..." }` (Phase 2)
- `{ "webhookUrl": "..." }` (v1.1+)

### Platform Admin vs Tenant Auth

Phase 1 has two auth contexts:
1. **Platform admin** -- manages tenants, creates API keys, uploads credentials. Authenticated via a separate admin API key or mechanism.
2. **Tenant SIS** -- uses tenant API keys for pass operations (Phase 3+), but in Phase 1 there are no pass operations yet.

For Phase 1, all endpoints are platform admin operations. The tenant API key auth mechanism is built and tested, but the endpoints it protects (pass CRUD) come in later phases.

**Simplest approach for Phase 1:** A single `PLATFORM_ADMIN_KEY` environment variable for admin operations. Tenant API keys are created and managed but their auth hook is registered on routes that do not exist yet.

---

## 9. CLI for Tenant Management

From CONTEXT.md: "Both API and CLI for tenant management."

Implement as a separate entry point that calls the same service layer:

```
src/
  cli/
    index.ts              -- CLI entry point (commander or yargs)
    commands/
      tenant.ts           -- tenant create/list/update/deactivate
      api-key.ts          -- key create/revoke/list
      credential.ts       -- credential upload/status
```

The CLI imports the service layer directly (no HTTP calls). This ensures parity between API and CLI operations. The CLI reads database connection details from environment variables.

**Package recommendation:** `commander` for CLI parsing -- lightweight, well-maintained, TypeScript support.

---

## 10. Testing Strategy for Phase 1

### Unit Tests (Vitest)

- Encryption/decryption round-trip
- API key generation format validation
- .p12 validation with test certificates
- Google service account JSON structural validation
- Error response formatting
- Tenant data validation

### Integration Tests (Vitest + Testcontainers)

- **RLS enforcement tests** (CRITICAL):
  - Query without tenant context returns zero rows
  - Tenant A's key cannot see Tenant B's data
  - Cross-tenant credential isolation
- API key authentication flow (create key, authenticate with it, verify tenant resolution)
- Credential upload and retrieval (upload .p12, verify encryption, retrieve and decrypt)
- Health check with live database
- Full tenant lifecycle: create, update, deactivate, verify inactive tenant is rejected

### Test Data

- Generate test .p12 certificates using `node-forge` (self-signed, no Apple Developer account needed for testing)
- Generate test Google service account JSON (mock, structural validation only; dry-run auth test mocked)

---

## 11. Risks and Mitigations

| Risk | Likelihood | Impact | Mitigation |
|------|-----------|--------|------------|
| Drizzle ORM 0.45.x missing RLS API | Low | Low | Use raw SQL migrations for RLS policies; Drizzle handles queries, migrations handle policies |
| Argon2 hash verification latency on every request | Medium | Medium | SHA-256 lookup + Argon2 verification pattern; LRU cache with 60s TTL |
| node-forge fails to parse certain .p12 formats | Medium | Medium | Test with certificates from multiple export tools; fall back to spawning `openssl` CLI if needed |
| Google service account dry-run fails in CI (no network) | High | Low | Mock the dry-run validation in unit tests; real validation only in integration/E2E tests |
| postgres.js prepared statements incompatible with RLS SET LOCAL | Low | High | Test in integration tests; `set_config` function call should work within transactions |
| Connection pooling leaks tenant context | Low | Critical | Always use `SET LOCAL` / `set_config(..., TRUE)` within transactions; never plain `SET`; integration test verifies isolation |

---

## 12. Open Questions for Planning

These questions should be resolved during planning, not research:

1. **Drizzle stable vs beta?** Research recommends 0.45.1 stable with raw SQL migrations for RLS. Planning should confirm this choice.
2. **Admin auth mechanism?** Single env var admin key vs. a separate admin role in the database. Phase 1 is admin-only, so this is the primary auth mechanism.
3. **How many plans for Phase 1?** The roadmap has 3 TBD plans. Natural split: (1) Project bootstrap + database + tenants, (2) API key auth + RLS, (3) Credential encryption + upload + validation.
4. **Test certificate generation:** Should we generate test .p12 files as part of the test suite setup, or commit test fixtures?

---

## Sources

### Verified (web-fetched 2026-03-03)
- [Drizzle ORM RLS Documentation](https://orm.drizzle.team/docs/rls) -- pgPolicy API, .withRLS(), transaction patterns for set_config
- [Drizzle ORM PostgreSQL Setup](https://orm.drizzle.team/docs/get-started-postgresql) -- postgres.js driver integration, initialization patterns
- [Fastify Validation and Serialization](https://fastify.dev/docs/latest/Reference/Validation-and-Serialization/) -- Ajv integration, setErrorHandler, validation/validationContext properties, attachValidation, schemaErrorFormatter
- [PostgreSQL RLS for Tenants (Crunchy Data)](https://www.crunchydata.com/blog/row-level-security-for-tenants-in-postgres) -- session variable pattern, current_setting with TRUE parameter, SET vs SET LOCAL
- [PostgreSQL RLS Multi-Tenant Isolation (AWS)](https://aws.amazon.com/blogs/database/multi-tenant-data-isolation-with-postgresql-row-level-security/) -- policy patterns, connection pooling warnings
- [PostgreSQL RLS Documentation](https://www.postgresql.org/docs/current/ddl-rowsecurity.html) -- official reference
- [Apple WWDR Certificates](https://developer.apple.com/help/account/reference/wwdr-intermediate-certificates/) -- G4 confirmed as current for pass signing, expires 12/10/2030
- [passkit-generator Wiki: Certificates](https://github.com/alexandercerutti/passkit-generator/wiki/Generating-Certificates) -- .p12 handling, WWDR cert requirement, OpenSSL 3.0 compatibility notes

### npm Package Versions (verified 2026-03-03)
- fastify: 5.7.4
- drizzle-orm: 0.45.1 (stable), 1.0.0-beta.15 (beta)
- drizzle-kit: 0.31.9 (stable), 1.0.0-beta.15 (beta)
- postgres: 3.4.8
- @node-rs/argon2: 2.0.2
- nanoid: 5.1.6
- node-forge: 1.3.3
- google-auth-library: 10.6.1
- @fastify/multipart: 9.4.0
- @fastify/rate-limit: 10.3.0
- @fastify/helmet: 13.0.2
- @fastify/env: 5.0.3
- @fastify/swagger: 9.7.0
- typescript: 5.9.3
- vitest: 4.0.18
- @testcontainers/postgresql: 11.12.0

### Training Data (medium confidence)
- Node.js crypto module AES-256-GCM API -- standard library, high confidence
- Fastify plugin architecture and hook lifecycle -- confirmed against official docs
- Argon2 hashing parameters and timing -- general security knowledge
- Google service account JSON key file structure -- based on google-auth-library documentation

---

*Research completed: 2026-03-03*
*Ready for planning: yes*
