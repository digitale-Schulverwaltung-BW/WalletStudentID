# Response Schemas Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add OpenAPI response schemas to all tenant-facing and admin API routes via centralized `$ref` schemas, and normalize 3 error response outliers.

**Architecture:** Create a shared `src/schemas/responses.ts` exporting all JSON Schema objects with `$id`. A Fastify plugin in `src/schemas/index.ts` registers them via `addSchema()`. Each route file then adds a `response` key referencing these schemas. Three error responses are normalized to the standard envelope.

**Tech Stack:** Fastify 5, JSON Schema (AJV), `@fastify/swagger`, TypeScript

**Spec:** `docs/superpowers/specs/2026-03-20-response-schemas-design.md`

---

### Task 1: Create shared response schemas

**Files:**
- Create: `src/schemas/responses.ts`

- [ ] **Step 1: Create `src/schemas/responses.ts` with all schema definitions**

```typescript
// src/schemas/responses.ts
// All shared JSON Schema response definitions for OpenAPI documentation.
// Each exported object has a $id used for $ref resolution.

export const ErrorDetail = {
  $id: 'ErrorDetail',
  type: 'object',
  properties: {
    field:   { type: 'string' },
    code:    { type: 'string' },
    message: { type: 'string' },
  },
  required: ['field', 'code', 'message'],
} as const;

export const ErrorResponse = {
  $id: 'ErrorResponse',
  type: 'object',
  properties: {
    error: {
      type: 'object',
      properties: {
        code:    { type: 'string' },
        message: { type: 'string' },
        details: { type: 'array', items: { $ref: 'ErrorDetail#' } },
      },
      required: ['code', 'message'],
    },
  },
  required: ['error'],
} as const;

export const PassResponse = {
  $id: 'PassResponse',
  type: 'object',
  properties: {
    id:              { type: 'string', format: 'uuid' },
    external_id:     { type: 'string' },
    apple_pass_url:  { type: 'string', format: 'uri', nullable: true },
    google_save_url: { type: 'string', format: 'uri', nullable: true },
    apple_error:     {
      type: 'object',
      properties: { code: { type: 'string' }, message: { type: 'string' } },
    },
    google_error:    {
      type: 'object',
      properties: { code: { type: 'string' }, message: { type: 'string' } },
    },
    warnings:    { type: 'array', items: { type: 'string' } },
    expires_at:  { type: 'string', format: 'date-time' },
    status:      { type: 'string', enum: ['active', 'voided', 'expired'] },
  },
  required: ['id', 'external_id', 'apple_pass_url', 'google_save_url', 'expires_at', 'status'],
} as const;

export const ThemeResponse = {
  $id: 'ThemeResponse',
  type: 'object',
  properties: {
    id:          { type: 'string', format: 'uuid' },
    tenantId:    { type: 'string', format: 'uuid' },
    name:        { type: 'string' },
    description: { type: 'string', nullable: true },
    config:      { type: 'object' },
    isDefault:   { type: 'boolean' },
    createdAt:   { type: 'string', format: 'date-time' },
    updatedAt:   { type: 'string', format: 'date-time' },
  },
  required: ['id', 'name', 'config'],
} as const;

export const ThemeValidationResponse = {
  $id: 'ThemeValidationResponse',
  type: 'object',
  properties: {
    valid:   { type: 'boolean' },
    preview: { type: 'object' },
  },
  required: ['valid', 'preview'],
} as const;

export const TenantResponse = {
  $id: 'TenantResponse',
  type: 'object',
  properties: {
    id:           { type: 'string', format: 'uuid' },
    name:         { type: 'string' },
    slug:         { type: 'string' },
    contactEmail: { type: 'string', format: 'email', nullable: true },
    contactName:  { type: 'string', nullable: true },
    status:       { type: 'string', enum: ['active', 'inactive'] },
    settings:     { type: 'object' },
    createdAt:    { type: 'string', format: 'date-time' },
    updatedAt:    { type: 'string', format: 'date-time' },
  },
  required: ['id', 'name', 'slug', 'status'],
} as const;

export const TenantListItemResponse = {
  $id: 'TenantListItemResponse',
  type: 'object',
  properties: {
    id:                     { type: 'string', format: 'uuid' },
    name:                   { type: 'string' },
    slug:                   { type: 'string' },
    contactEmail:           { type: 'string', format: 'email', nullable: true },
    contactName:            { type: 'string', nullable: true },
    status:                 { type: 'string', enum: ['active', 'inactive'] },
    settings:               { type: 'object' },
    createdAt:              { type: 'string', format: 'date-time' },
    updatedAt:              { type: 'string', format: 'date-time' },
    activePassCount:        { type: 'integer' },
    appleCertDaysRemaining: { type: 'integer', nullable: true },
  },
  required: ['id', 'name', 'slug', 'status', 'activePassCount'],
} as const;

export const CredentialResponse = {
  $id: 'CredentialResponse',
  type: 'object',
  properties: {
    id:        { type: 'string', format: 'uuid' },
    platform:  { type: 'string', enum: ['apple', 'google', 'apple-apns'] },
    status:    { type: 'string', enum: ['active', 'pending', 'previous'] },
    metadata:  { type: 'object' },
    createdAt: { type: 'string', format: 'date-time' },
    updatedAt: { type: 'string', format: 'date-time' },
  },
  required: ['id', 'platform', 'status', 'metadata'],
} as const;

export const CredentialStatusResponse = {
  $id: 'CredentialStatusResponse',
  type: 'object',
  properties: {
    id:            { type: 'string', format: 'uuid' },
    passTypeId:    { type: 'string' },
    status:        { type: 'string' },
    expiresAt:     { type: 'string', format: 'date-time' },
    daysRemaining: { type: 'integer' },
    alertsSent:    { type: 'array', items: { type: 'integer' } },
  },
  required: ['id', 'passTypeId', 'status', 'expiresAt', 'daysRemaining', 'alertsSent'],
} as const;

export const CredentialsByPlatformResponse = {
  $id: 'CredentialsByPlatformResponse',
  type: 'object',
  properties: {
    apple:  { type: 'array', items: { $ref: 'CredentialResponse#' } },
    google: { type: 'array', items: { $ref: 'CredentialResponse#' } },
  },
  required: ['apple', 'google'],
} as const;

export const BulkJobResponse = {
  $id: 'BulkJobResponse',
  type: 'object',
  properties: {
    id:        { type: 'string', format: 'uuid' },
    status:    { type: 'string', enum: ['queued', 'processing', 'completed'] },
    operation: { type: 'string', enum: ['create', 'update', 'delete'] },
    total:     { type: 'integer' },
    succeeded: { type: 'integer' },
    failed:    { type: 'integer' },
    pending:   { type: 'integer' },
    items:     { type: 'array', items: { type: 'object' } },
    createdAt: { type: 'string', format: 'date-time' },
    updatedAt: { type: 'string', format: 'date-time' },
  },
  required: ['id', 'status', 'operation', 'total', 'succeeded', 'failed', 'pending'],
} as const;

export const AdminJobListItemResponse = {
  $id: 'AdminJobListItemResponse',
  type: 'object',
  properties: {
    id:         { type: 'string', format: 'uuid' },
    tenantId:   { type: 'string', format: 'uuid' },
    tenantName: { type: 'string', nullable: true },
    operation:  { type: 'string', enum: ['create', 'update', 'delete'] },
    status:     { type: 'string', enum: ['queued', 'processing', 'completed'] },
    total:      { type: 'integer' },
    succeeded:  { type: 'integer' },
    failed:     { type: 'integer' },
    createdAt:  { type: 'string', format: 'date-time' },
  },
  required: ['id', 'tenantId', 'operation', 'status', 'total', 'succeeded', 'failed'],
} as const;

export const BulkAcceptedResponse = {
  $id: 'BulkAcceptedResponse',
  type: 'object',
  properties: {
    jobId:     { type: 'string', format: 'uuid' },
    statusUrl: { type: 'string', format: 'uri' },
  },
  required: ['jobId', 'statusUrl'],
} as const;

export const ApiKeyResponse = {
  $id: 'ApiKeyResponse',
  type: 'object',
  properties: {
    id:         { type: 'string', format: 'uuid' },
    name:       { type: 'string' },
    keyPrefix:  { type: 'string' },
    keyLast4:   { type: 'string' },
    status:     { type: 'string', enum: ['active', 'revoked'] },
    lastUsedAt: { type: 'string', format: 'date-time', nullable: true },
    createdAt:  { type: 'string', format: 'date-time' },
    revokedAt:  { type: 'string', format: 'date-time', nullable: true },
  },
  required: ['id', 'name', 'keyPrefix', 'keyLast4', 'status', 'createdAt'],
} as const;

export const AdminApiKeyCreatedResponse = {
  $id: 'AdminApiKeyCreatedResponse',
  type: 'object',
  properties: {
    key: {
      type: 'object',
      properties: {
        id:        { type: 'string', format: 'uuid' },
        rawKey:    { type: 'string' },
        keyPrefix: { type: 'string' },
        keyLast4:  { type: 'string' },
      },
      required: ['id', 'rawKey', 'keyPrefix', 'keyLast4'],
    },
  },
  required: ['key'],
} as const;

export const V1ApiKeyCreatedResponse = {
  $id: 'V1ApiKeyCreatedResponse',
  type: 'object',
  properties: {
    id:        { type: 'string', format: 'uuid' },
    tenantId:  { type: 'string', format: 'uuid' },
    name:      { type: 'string' },
    keyPrefix: { type: 'string' },
    key:       { type: 'string', description: 'Raw API key — shown once, never retrievable again' },
    createdAt: { type: 'string', format: 'date-time' },
  },
  required: ['id', 'tenantId', 'name', 'keyPrefix', 'key', 'createdAt'],
} as const;

export const RevokedApiKeyResponse = {
  $id: 'RevokedApiKeyResponse',
  type: 'object',
  properties: {
    id:        { type: 'string', format: 'uuid' },
    keyPrefix: { type: 'string' },
    revokedAt: { type: 'string', format: 'date-time' },
  },
  required: ['id', 'keyPrefix', 'revokedAt'],
} as const;

export const LoginResponse = {
  $id: 'LoginResponse',
  type: 'object',
  properties: {
    token:       { type: 'string' },
    role:        { type: 'string', enum: ['platform_admin', 'tenant_admin'] },
    tenant_id:   { type: 'string', format: 'uuid', nullable: true },
    tenant_slug: { type: 'string', nullable: true },
  },
  required: ['token', 'role', 'tenant_id', 'tenant_slug'],
} as const;

export const ReissuedLinksResponse = {
  $id: 'ReissuedLinksResponse',
  type: 'object',
  properties: {
    appleUrl:  { type: 'string', format: 'uri', nullable: true },
    googleUrl: { type: 'string', format: 'uri', nullable: true },
  },
  required: ['appleUrl', 'googleUrl'],
} as const;
```

- [ ] **Step 2: Commit**

```bash
git add src/schemas/responses.ts
git commit -m "feat: add shared JSON Schema response definitions"
```

---

### Task 2: Create schema registration plugin and wire into app

**Files:**
- Create: `src/schemas/index.ts`
- Modify: `src/app.ts`

- [ ] **Step 1: Create `src/schemas/index.ts`**

```typescript
import fp from 'fastify-plugin';
import type { FastifyInstance } from 'fastify';
import * as schemas from './responses.js';

async function responseSchemas(fastify: FastifyInstance): Promise<void> {
  for (const schema of Object.values(schemas)) {
    fastify.addSchema(schema);
  }
}

export const responseSchemasPlugin = fp(responseSchemas, { name: 'response-schemas' });
```

- [ ] **Step 2: Register plugin in `src/app.ts`**

Add the import at the top of the file with the other imports:

```typescript
import { responseSchemasPlugin } from './schemas/index.js';
```

Add registration **after** the swagger `register` block (line 101) and **before** the helmet `register` (line 113). Insert:

```typescript
  // Register shared response schemas (must be after swagger, before routes)
  await fastify.register(responseSchemasPlugin);
```

- [ ] **Step 3: Verify the app starts without errors**

Run: `npx tsx src/server.ts`
Expected: Server starts, no schema registration errors. Ctrl+C to stop.

- [ ] **Step 4: Commit**

```bash
git add src/schemas/index.ts src/app.ts
git commit -m "feat: register shared response schemas plugin"
```

---

### Task 2b: Register response schemas in all test app builders

**Important:** Test files build standalone Fastify apps that do NOT use `buildApp()` from `app.ts`. Once routes gain `$ref` response schemas, these test apps will fail at `app.ready()` because the schemas are not registered. Every test `buildApp` function must register `responseSchemasPlugin`.

**Files:**
- Modify: `src/routes/v1/passes.test.ts`
- Modify: `src/routes/v1/bulk.test.ts`
- Modify: `src/routes/v1/credential-status.test.ts`
- Modify: `src/routes/admin-api/auth.test.ts`
- Modify: `src/routes/admin-api/tenants.test.ts`
- Modify: `src/routes/admin-api/credentials.test.ts`
- Modify: `src/routes/admin-api/api-keys.test.ts`
- Modify: `src/routes/admin-api/passes.test.ts`
- Modify: `src/routes/admin-api/themes.test.ts`
- Modify: `src/routes/admin-api/jobs.test.ts`

- [ ] **Step 1: In each test file listed above, add the import and registration**

Add this import near the top of each test file:

```typescript
import { responseSchemasPlugin } from '../../schemas/index.js';
```

(For admin-api test files the path is the same: `../../schemas/index.js` since they are at `src/routes/admin-api/`.)

Then in each test file's `buildApp` / `buildXxxApp` function, add this line **after** the `errorHandlerPlugin` registration and **before** registering the route plugin:

```typescript
await app.register(responseSchemasPlugin);
```

For example, in `src/routes/v1/passes.test.ts` the `buildPassApp` function becomes:

```typescript
async function buildPassApp() {
  const app = Fastify({ logger: false });
  await app.register(/* ... db/config decorator ... */);
  await app.register(errorHandlerPlugin);
  await app.register(responseSchemasPlugin);  // <-- ADD THIS LINE
  await app.register(passRoutesPlugin);
  await app.ready();
  return app;
}
```

Apply the same pattern to every test file's app builder.

- [ ] **Step 2: Run full test suite to verify nothing breaks**

Run: `npx vitest run`
Expected: All tests pass (no `$ref` schemas are used yet, so no breakage, but this confirms the plugin loads cleanly in test context).

- [ ] **Step 3: Commit**

```bash
git add src/routes/v1/passes.test.ts src/routes/v1/bulk.test.ts src/routes/v1/credential-status.test.ts src/routes/admin-api/auth.test.ts src/routes/admin-api/tenants.test.ts src/routes/admin-api/credentials.test.ts src/routes/admin-api/api-keys.test.ts src/routes/admin-api/passes.test.ts src/routes/admin-api/themes.test.ts src/routes/admin-api/jobs.test.ts
git commit -m "test: register response schemas plugin in all test app builders"
```

---

### Task 3: Normalize error responses

**Files:**
- Modify: `src/routes/v1/bulk.ts:200-205,243-248,285-290`
- Modify: `src/services/credential.service.ts:327-341`
- Modify: `src/routes/admin-api/credentials.ts:134-146`
- Modify: `src/routes/admin-api/api-keys.ts:57-64`

- [ ] **Step 1: Fix bulk 422 error shape in `src/routes/v1/bulk.ts`**

There are 3 occurrences of the non-standard 422 response. Replace each one.

First occurrence (~line 201, POST `/v1/passes/bulk`):
```typescript
// BEFORE:
        return reply.code(422).send({
          error: 'BULK_LIMIT_EXCEEDED',
          message: `Bulk operations are limited to ${BULK_MAX_ITEMS} items per request`,
          limit: BULK_MAX_ITEMS,
        });
// AFTER:
        return reply.code(422).send({
          error: {
            code: 'BULK_LIMIT_EXCEEDED',
            message: `Bulk operations are limited to ${BULK_MAX_ITEMS} items per request`,
            details: [{ field: 'items', code: 'MAX_ITEMS', message: `Maximum ${BULK_MAX_ITEMS} items per request` }],
          },
        });
```

Second occurrence (~line 244, PATCH `/v1/passes/bulk`):
```typescript
// BEFORE:
        return reply.code(422).send({
          error: 'BULK_LIMIT_EXCEEDED',
          message: `Bulk operations are limited to ${BULK_MAX_ITEMS} items per request`,
          limit: BULK_MAX_ITEMS,
        });
// AFTER:
        return reply.code(422).send({
          error: {
            code: 'BULK_LIMIT_EXCEEDED',
            message: `Bulk operations are limited to ${BULK_MAX_ITEMS} items per request`,
            details: [{ field: 'items', code: 'MAX_ITEMS', message: `Maximum ${BULK_MAX_ITEMS} items per request` }],
          },
        });
```

Third occurrence (~line 286, DELETE `/v1/passes/bulk` — note `field: 'ids'` not `'items'`):
```typescript
// BEFORE:
        return reply.code(422).send({
          error: 'BULK_LIMIT_EXCEEDED',
          message: `Bulk operations are limited to ${BULK_MAX_ITEMS} items per request`,
          limit: BULK_MAX_ITEMS,
        });
// AFTER:
        return reply.code(422).send({
          error: {
            code: 'BULK_LIMIT_EXCEEDED',
            message: `Bulk operations are limited to ${BULK_MAX_ITEMS} items per request`,
            details: [{ field: 'ids', code: 'MAX_ITEMS', message: `Maximum ${BULK_MAX_ITEMS} items per request` }],
          },
        });
```

- [ ] **Step 2: Make `deactivateCredential` return the updated credential**

In `src/services/credential.service.ts`, change the function at line 327:

```typescript
// BEFORE:
export async function deactivateCredential(
  db: Database,
  tenantId: string,
  credentialId: string,
): Promise<void> {
  await db
    .update(tenantCredentials)
    .set({ status: 'previous' })
    .where(
      and(
        eq(tenantCredentials.id, credentialId),
        eq(tenantCredentials.tenantId, tenantId),
      ),
    );
}

// AFTER:
export async function deactivateCredential(
  db: Database,
  tenantId: string,
  credentialId: string,
): Promise<CredentialResponse> {
  const [updated] = await db
    .update(tenantCredentials)
    .set({ status: 'previous' })
    .where(
      and(
        eq(tenantCredentials.id, credentialId),
        eq(tenantCredentials.tenantId, tenantId),
      ),
    )
    .returning({
      id: tenantCredentials.id,
      platform: tenantCredentials.platform,
      status: tenantCredentials.status,
      metadata: tenantCredentials.metadata,
      createdAt: tenantCredentials.createdAt,
      updatedAt: tenantCredentials.updatedAt,
    });

  return {
    id: updated.id,
    platform: updated.platform as CredentialResponse['platform'],
    status: updated.status as CredentialResponse['status'],
    metadata: updated.metadata as CredentialResponse['metadata'],
    createdAt: updated.createdAt,
    updatedAt: updated.updatedAt,
  };
}
```

- [ ] **Step 3: Fix credential deactivate route in `src/routes/admin-api/credentials.ts`**

At ~line 138-145, change the deactivate path:

```typescript
// BEFORE:
      // deactivate
      await deactivateCredential(fastify.db, tenantId, credentialId);
      return reply.code(200).send({ message: 'deactivated' });

// AFTER:
      // deactivate
      const credential = await deactivateCredential(fastify.db, tenantId, credentialId);
      return reply.code(200).send({ credential });
```

- [ ] **Step 4: Fix API key revoke route in `src/routes/admin-api/api-keys.ts`**

At ~line 59-63, change the delete handler:

```typescript
// BEFORE:
      await revokeApiKey(fastify.db, tenantId, keyId);
      return reply.code(200).send({ revoked: true });

// AFTER:
      await revokeApiKey(fastify.db, tenantId, keyId);
      return reply.code(204).send();
```

- [ ] **Step 5: Update test for credential deactivate in `src/routes/admin-api/credentials.test.ts`**

At ~line 317-332, the test "CRED-03: deactivate sets status previous" needs updating:

```typescript
// BEFORE:
    vi.mocked(deactivateCredential).mockResolvedValue(undefined as never);
    // ... (inject call) ...
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as { message: string };
    expect(body.message).toBe('deactivated');

// AFTER:
    vi.mocked(deactivateCredential).mockResolvedValue({
      id: CREDENTIAL_ID,
      platform: 'apple' as const,
      status: 'previous' as const,
      metadata: {},
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date('2026-01-02'),
    });
    // ... (inject call stays the same) ...
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as { credential: { id: string; status: string } };
    expect(body.credential).toBeDefined();
    expect(body.credential.status).toBe('previous');
```

- [ ] **Step 6: Update test for API key revoke in `src/routes/admin-api/api-keys.test.ts`**

At ~line 184-202, the test "KEYS-03: revokes key, returns 200" needs updating:

```typescript
// BEFORE:
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as { revoked: boolean };
    expect(body.revoked).toBe(true);

// AFTER:
    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');
```

- [ ] **Step 7: Run tests**

Run: `npx vitest run`
Expected: All tests pass.

- [ ] **Step 8: Commit**

```bash
git add src/routes/v1/bulk.ts src/services/credential.service.ts src/routes/admin-api/credentials.ts src/routes/admin-api/api-keys.ts src/routes/admin-api/credentials.test.ts src/routes/admin-api/api-keys.test.ts
git commit -m "fix: normalize error responses to standard envelope"
```

---

### Task 4: Add response schemas to v1 pass routes

**Files:**
- Modify: `src/routes/v1/passes.ts`

- [ ] **Step 1: Add response schemas to all 4 route schemas**

In `src/routes/v1/passes.ts`, add `response` to each schema constant:

For `createPassSchema` (~line 10):
```typescript
const createPassSchema = {
  body: { /* ...existing... */ },
  response: {
    200: { $ref: 'PassResponse#' },
    400: { $ref: 'ErrorResponse#' },
    401: { $ref: 'ErrorResponse#' },
    404: { $ref: 'ErrorResponse#' },
    500: { $ref: 'ErrorResponse#' },
  },
} as const;
```

For `getPassSchema` (~line 47):
```typescript
const getPassSchema = {
  params: { /* ...existing... */ },
  response: {
    200: { $ref: 'PassResponse#' },
    401: { $ref: 'ErrorResponse#' },
    404: { $ref: 'ErrorResponse#' },
  },
} as const;
```

For `patchPassSchema` (~line 57):
```typescript
const patchPassSchema = {
  params: { /* ...existing... */ },
  body: { /* ...existing... */ },
  response: {
    200: { $ref: 'PassResponse#' },
    400: { $ref: 'ErrorResponse#' },
    401: { $ref: 'ErrorResponse#' },
    404: { $ref: 'ErrorResponse#' },
  },
} as const;
```

For `deletePassSchema` (~line 93):
```typescript
const deletePassSchema = {
  params: { /* ...existing... */ },
  response: {
    204: { type: 'null', description: 'No content' },
    401: { $ref: 'ErrorResponse#' },
    404: { $ref: 'ErrorResponse#' },
  },
} as const;
```

- [ ] **Step 2: Run tests**

Run: `npx vitest run src/routes/v1/passes.test.ts`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add src/routes/v1/passes.ts
git commit -m "feat: add response schemas to v1 pass routes"
```

---

### Task 5: Add response schemas to v1 theme routes

**Files:**
- Modify: `src/routes/v1/themes.ts`

- [ ] **Step 1: Add response schemas to all 7 route definitions**

In the route handler registrations, add `response` to each `schema` object.

POST `/validate` (~line 137):
```typescript
schema: {
  tags: ['Themes'],
  security: [{ tenantApiKey: [] }],
  body: { /* ...existing... */ },
  response: {
    200: { $ref: 'ThemeValidationResponse#' },
    400: { $ref: 'ErrorResponse#' },
    401: { $ref: 'ErrorResponse#' },
    422: { $ref: 'ErrorResponse#' },
  },
},
```

POST `/` (create, ~line 177):
```typescript
schema: {
  tags: ['Themes'],
  security: [{ tenantApiKey: [] }],
  body: createThemeBodySchema,
  response: {
    201: { $ref: 'ThemeResponse#' },
    400: { $ref: 'ErrorResponse#' },
    401: { $ref: 'ErrorResponse#' },
  },
},
```

GET `/` (list, ~line 205):
```typescript
schema: {
  tags: ['Themes'],
  security: [{ tenantApiKey: [] }],
  response: {
    200: {
      type: 'object',
      properties: { themes: { type: 'array', items: { $ref: 'ThemeResponse#' } } },
      required: ['themes'],
    },
    401: { $ref: 'ErrorResponse#' },
  },
},
```

GET `/:themeId` (~line 220):
```typescript
schema: {
  tags: ['Themes'],
  security: [{ tenantApiKey: [] }],
  params: themeIdParamsSchema,
  response: {
    200: { $ref: 'ThemeResponse#' },
    401: { $ref: 'ErrorResponse#' },
    404: { $ref: 'ErrorResponse#' },
  },
},
```

PATCH `/:themeId` (~line 242):
```typescript
schema: {
  tags: ['Themes'],
  security: [{ tenantApiKey: [] }],
  params: themeIdParamsSchema,
  body: updateThemeBodySchema,
  response: {
    200: { $ref: 'ThemeResponse#' },
    400: { $ref: 'ErrorResponse#' },
    401: { $ref: 'ErrorResponse#' },
    404: { $ref: 'ErrorResponse#' },
  },
},
```

DELETE `/:themeId` (~line 271):
```typescript
schema: {
  tags: ['Themes'],
  security: [{ tenantApiKey: [] }],
  params: themeIdParamsSchema,
  response: {
    204: { type: 'null', description: 'No content' },
    401: { $ref: 'ErrorResponse#' },
    404: { $ref: 'ErrorResponse#' },
  },
},
```

POST `/:themeId/default` (~line 293):
```typescript
schema: {
  tags: ['Themes'],
  security: [{ tenantApiKey: [] }],
  params: themeIdParamsSchema,
  response: {
    200: { $ref: 'ThemeResponse#' },
    401: { $ref: 'ErrorResponse#' },
    404: { $ref: 'ErrorResponse#' },
  },
},
```

- [ ] **Step 2: Run tests**

Run: `npx vitest run`
Expected: All tests pass.

- [ ] **Step 3: Commit**

```bash
git add src/routes/v1/themes.ts
git commit -m "feat: add response schemas to v1 theme routes"
```

---

### Task 6: Add response schemas to v1 bulk routes

**Files:**
- Modify: `src/routes/v1/bulk.ts`

- [ ] **Step 1: Add response schemas to all 4 route definitions**

GET `/v1/jobs/:jobId` (~line 150):
```typescript
schema: { ...getJobSchema, tags: ['Bulk'], security: [{ tenantApiKey: [] }],
  response: {
    200: { $ref: 'BulkJobResponse#' },
    401: { $ref: 'ErrorResponse#' },
    404: { $ref: 'ErrorResponse#' },
  },
},
```

POST `/v1/passes/bulk` (~line 190):
```typescript
schema: { ...bulkCreateSchema, tags: ['Bulk'], security: [{ tenantApiKey: [] }],
  response: {
    202: { $ref: 'BulkAcceptedResponse#' },
    400: { $ref: 'ErrorResponse#' },
    401: { $ref: 'ErrorResponse#' },
    422: { $ref: 'ErrorResponse#' },
  },
},
```

PATCH `/v1/passes/bulk` (~line 236):
```typescript
schema: { ...bulkUpdateSchema, tags: ['Bulk'], security: [{ tenantApiKey: [] }],
  response: {
    202: { $ref: 'BulkAcceptedResponse#' },
    400: { $ref: 'ErrorResponse#' },
    401: { $ref: 'ErrorResponse#' },
    422: { $ref: 'ErrorResponse#' },
  },
},
```

DELETE `/v1/passes/bulk` (~line 278):
```typescript
schema: { ...bulkDeleteSchema, tags: ['Bulk'], security: [{ tenantApiKey: [] }],
  response: {
    202: { $ref: 'BulkAcceptedResponse#' },
    400: { $ref: 'ErrorResponse#' },
    401: { $ref: 'ErrorResponse#' },
    422: { $ref: 'ErrorResponse#' },
  },
},
```

- [ ] **Step 2: Commit**

```bash
git add src/routes/v1/bulk.ts
git commit -m "feat: add response schemas to v1 bulk routes"
```

---

### Task 7: Add response schemas to v1 credential-status, tenants, credentials, api-keys routes

**Files:**
- Modify: `src/routes/v1/credential-status.ts`
- Modify: `src/routes/v1/tenants.ts`
- Modify: `src/routes/v1/credentials.ts`
- Modify: `src/routes/v1/api-keys.ts`

- [ ] **Step 1: Add response schema to `src/routes/v1/credential-status.ts`**

The GET route at line 25 currently has no `schema` option. Add one:

```typescript
  fastify.get('/v1/credentials/status', {
    schema: {
      tags: ['Credentials'],
      security: [{ tenantApiKey: [] }],
      response: {
        200: {
          type: 'object',
          properties: {
            credentials: { type: 'array', items: { $ref: 'CredentialStatusResponse#' } },
          },
          required: ['credentials'],
        },
        401: { $ref: 'ErrorResponse#' },
      },
    },
  }, async (request, reply) => {
```

- [ ] **Step 2: Add response schemas to `src/routes/v1/tenants.ts`**

POST `/tenants` (~line 11) — add to existing schema:
```typescript
response: {
  201: { $ref: 'TenantResponse#' },
  400: { $ref: 'ErrorResponse#' },
  401: { $ref: 'ErrorResponse#' },
  409: { $ref: 'ErrorResponse#' },
},
```

GET `/tenants` (~line 51) — add to existing schema:
```typescript
response: {
  200: {
    type: 'object',
    properties: {
      tenants: { type: 'array', items: { $ref: 'TenantResponse#' } },
      total: { type: 'integer' },
    },
    required: ['tenants', 'total'],
  },
  401: { $ref: 'ErrorResponse#' },
},
```

GET `/tenants/:tenantId` (~line 81) — add to existing schema:
```typescript
response: {
  200: { $ref: 'TenantResponse#' },
  401: { $ref: 'ErrorResponse#' },
  404: { $ref: 'ErrorResponse#' },
},
```

PATCH `/tenants/:tenantId` (~line 103) — add to existing schema:
```typescript
response: {
  200: { $ref: 'TenantResponse#' },
  400: { $ref: 'ErrorResponse#' },
  401: { $ref: 'ErrorResponse#' },
  404: { $ref: 'ErrorResponse#' },
},
```

- [ ] **Step 3: Add response schemas to `src/routes/v1/credentials.ts`**

POST `/tenants/:tenantId/credentials/apple` (~line 27) — add to existing schema:
```typescript
response: {
  201: { $ref: 'CredentialResponse#' },
  400: { $ref: 'ErrorResponse#' },
  401: { $ref: 'ErrorResponse#' },
},
```

POST `/tenants/:tenantId/credentials/google` (~line 99) — add to existing schema:
```typescript
response: {
  201: { $ref: 'CredentialResponse#' },
  400: { $ref: 'ErrorResponse#' },
  401: { $ref: 'ErrorResponse#' },
},
```

GET `/tenants/:tenantId/credentials` (~line 146) — add to existing schema:
```typescript
response: {
  200: { $ref: 'CredentialsByPlatformResponse#' },
  401: { $ref: 'ErrorResponse#' },
},
```

POST `/tenants/:tenantId/credentials/:credentialId/activate` (~line 174) — add to existing schema:
```typescript
response: {
  200: { $ref: 'CredentialResponse#' },
  401: { $ref: 'ErrorResponse#' },
  404: { $ref: 'ErrorResponse#' },
},
```

POST `/tenants/:tenantId/credentials/apple-apns` (~line 209) — add to existing schema:
```typescript
response: {
  201: { $ref: 'CredentialResponse#' },
  400: { $ref: 'ErrorResponse#' },
  401: { $ref: 'ErrorResponse#' },
},
```

- [ ] **Step 4: Add response schemas to `src/routes/v1/api-keys.ts`**

POST `/tenants/:tenantId/api-keys` (~line 7) — add to existing schema:
```typescript
response: {
  201: { $ref: 'V1ApiKeyCreatedResponse#' },
  400: { $ref: 'ErrorResponse#' },
  401: { $ref: 'ErrorResponse#' },
  404: { $ref: 'ErrorResponse#' },
},
```

GET `/tenants/:tenantId/api-keys` (~line 51) — add to existing schema:
```typescript
response: {
  200: {
    type: 'object',
    properties: { apiKeys: { type: 'array', items: { $ref: 'ApiKeyResponse#' } } },
    required: ['apiKeys'],
  },
  401: { $ref: 'ErrorResponse#' },
},
```

DELETE `/tenants/:tenantId/api-keys/:keyId` (~line 78) — add to existing schema:
```typescript
response: {
  200: { $ref: 'RevokedApiKeyResponse#' },
  401: { $ref: 'ErrorResponse#' },
  404: { $ref: 'ErrorResponse#' },
},
```

- [ ] **Step 5: Run tests**

Run: `npx vitest run`
Expected: All tests pass.

- [ ] **Step 6: Commit**

```bash
git add src/routes/v1/credential-status.ts src/routes/v1/tenants.ts src/routes/v1/credentials.ts src/routes/v1/api-keys.ts
git commit -m "feat: add response schemas to v1 credential, tenant, and api-key routes"
```

---

### Task 8: Add response schemas to admin-api auth, tenants, credentials, api-keys routes

**Files:**
- Modify: `src/routes/admin-api/auth.ts`
- Modify: `src/routes/admin-api/tenants.ts`
- Modify: `src/routes/admin-api/credentials.ts`
- Modify: `src/routes/admin-api/api-keys.ts`

- [ ] **Step 1: Add response schema to `src/routes/admin-api/auth.ts`**

At the login route (~line 7), add `response` to the existing schema:

```typescript
schema: {
  body: { /* ...existing... */ },
  response: {
    200: { $ref: 'LoginResponse#' },
    400: { $ref: 'ErrorResponse#' },
    401: { $ref: 'ErrorResponse#' },
  },
},
```

- [ ] **Step 2: Add response schemas to `src/routes/admin-api/tenants.ts`**

GET `/tenants` (~line 15) — no schema object exists, add one inline:
```typescript
fastify.get('/tenants', {
  schema: {
    response: {
      200: {
        type: 'object',
        properties: { tenants: { type: 'array', items: { $ref: 'TenantListItemResponse#' } } },
        required: ['tenants'],
      },
      403: { $ref: 'ErrorResponse#' },
    },
  },
}, async (_request, reply) => {
```

POST `/tenants` (~line 58) — no schema exists, add one:
```typescript
fastify.post('/tenants', {
  schema: {
    response: {
      201: {
        type: 'object',
        properties: { tenant: { $ref: 'TenantResponse#' } },
        required: ['tenant'],
      },
      400: { $ref: 'ErrorResponse#' },
      403: { $ref: 'ErrorResponse#' },
    },
  },
}, async (request, reply) => {
```

PATCH `/tenants/:tenantId` (~line 76) — no schema exists, add one:
```typescript
fastify.patch('/tenants/:tenantId', {
  schema: {
    response: {
      200: {
        type: 'object',
        properties: { tenant: { $ref: 'TenantResponse#' } },
        required: ['tenant'],
      },
      400: { $ref: 'ErrorResponse#' },
      403: { $ref: 'ErrorResponse#' },
      404: { $ref: 'ErrorResponse#' },
    },
  },
}, async (request, reply) => {
```

DELETE `/tenants/:tenantId` (~line 90) — no schema exists, add one:
```typescript
fastify.delete('/tenants/:tenantId', {
  schema: {
    response: {
      204: { type: 'null', description: 'No content' },
      403: { $ref: 'ErrorResponse#' },
      404: { $ref: 'ErrorResponse#' },
    },
  },
}, async (request, reply) => {
```

- [ ] **Step 3: Add response schemas to `src/routes/admin-api/credentials.ts`**

GET `/tenants/:tenantId/credentials` (~line 34) — no response schema, add:
```typescript
response: {
  200: {
    type: 'object',
    properties: { credentials: { type: 'array', items: { $ref: 'CredentialResponse#' } } },
    required: ['credentials'],
  },
  403: { $ref: 'ErrorResponse#' },
},
```

POST `/tenants/:tenantId/credentials` (~line 58) — no response schema, add:
```typescript
response: {
  201: {
    type: 'object',
    properties: { credential: { $ref: 'CredentialResponse#' } },
    required: ['credential'],
  },
  400: { $ref: 'ErrorResponse#' },
  403: { $ref: 'ErrorResponse#' },
},
```

PATCH `/tenants/:tenantId/credentials/:credentialId` (~line 117) — add to existing schema:
```typescript
response: {
  200: {
    type: 'object',
    properties: { credential: { $ref: 'CredentialResponse#' } },
    required: ['credential'],
  },
  400: { $ref: 'ErrorResponse#' },
  403: { $ref: 'ErrorResponse#' },
},
```

- [ ] **Step 4: Add response schemas to `src/routes/admin-api/api-keys.ts`**

GET `/tenants/:tenantId/api-keys` (~line 20) — no response schema, add:
```typescript
response: {
  200: {
    type: 'object',
    properties: { keys: { type: 'array', items: { $ref: 'ApiKeyResponse#' } } },
    required: ['keys'],
  },
  403: { $ref: 'ErrorResponse#' },
},
```

POST `/tenants/:tenantId/api-keys` (~line 33) — no response schema, add:
```typescript
response: {
  201: { $ref: 'AdminApiKeyCreatedResponse#' },
  403: { $ref: 'ErrorResponse#' },
},
```

DELETE `/tenants/:tenantId/api-keys/:keyId` (~line 57) — no response schema, add:
```typescript
response: {
  204: { type: 'null', description: 'No content' },
  403: { $ref: 'ErrorResponse#' },
  404: { $ref: 'ErrorResponse#' },
},
```

- [ ] **Step 5: Run tests**

Run: `npx vitest run`
Expected: All tests pass.

- [ ] **Step 6: Commit**

```bash
git add src/routes/admin-api/auth.ts src/routes/admin-api/tenants.ts src/routes/admin-api/credentials.ts src/routes/admin-api/api-keys.ts
git commit -m "feat: add response schemas to admin-api auth, tenant, credential, and api-key routes"
```

---

### Task 9: Add response schemas to admin-api passes, themes, jobs routes

**Files:**
- Modify: `src/routes/admin-api/passes.ts`
- Modify: `src/routes/admin-api/themes.ts`
- Modify: `src/routes/admin-api/jobs.ts`

- [ ] **Step 1: Add response schemas to `src/routes/admin-api/passes.ts`**

GET `/passes` (~line 17) — no schema exists, add:
```typescript
fastify.get('/passes', {
  schema: {
    response: {
      200: {
        type: 'object',
        properties: {
          passes: { type: 'array', items: { type: 'object' } },
          total: { type: 'integer' },
          page: { type: 'integer' },
          limit: { type: 'integer' },
        },
        required: ['passes', 'total', 'page', 'limit'],
      },
      403: { $ref: 'ErrorResponse#' },
    },
  },
}, async (request, reply) => {
```

GET `/passes/:id` (~line 81) — no schema exists, add:
```typescript
fastify.get('/passes/:id', {
  schema: {
    response: {
      200: {
        type: 'object',
        properties: { pass: { type: 'object' } },
        required: ['pass'],
      },
      403: { $ref: 'ErrorResponse#' },
      404: { $ref: 'ErrorResponse#' },
    },
  },
}, async (request, reply) => {
```

DELETE `/passes/:id` (~line 98) — no schema exists, add:
```typescript
fastify.delete('/passes/:id', {
  schema: {
    response: {
      204: { type: 'null', description: 'No content' },
      403: { $ref: 'ErrorResponse#' },
      404: { $ref: 'ErrorResponse#' },
    },
  },
}, async (request, reply) => {
```

PATCH `/passes/:id` (~line 108) — add `response` to existing schema:
```typescript
response: {
  200: {
    type: 'object',
    properties: { pass: { $ref: 'PassResponse#' } },
    required: ['pass'],
  },
  400: { $ref: 'ErrorResponse#' },
  403: { $ref: 'ErrorResponse#' },
  404: { $ref: 'ErrorResponse#' },
},
```

POST `/passes/:id/reissue-links` (~line 143) — no schema exists, add:
```typescript
fastify.post('/passes/:id/reissue-links', {
  schema: {
    response: {
      200: { $ref: 'ReissuedLinksResponse#' },
      403: { $ref: 'ErrorResponse#' },
      404: { $ref: 'ErrorResponse#' },
    },
  },
}, async (request, reply) => {
```

- [ ] **Step 2: Add response schemas to `src/routes/admin-api/themes.ts`**

GET `/themes` (~line 21) — no schema exists, add:
```typescript
fastify.get('/themes', {
  schema: {
    response: {
      200: {
        type: 'object',
        properties: { themes: { type: 'array', items: { $ref: 'ThemeResponse#' } } },
        required: ['themes'],
      },
      403: { $ref: 'ErrorResponse#' },
    },
  },
}, async (request, reply) => {
```

GET `/themes/:themeId` (~line 28):
```typescript
fastify.get('/themes/:themeId', {
  schema: {
    response: {
      200: {
        type: 'object',
        properties: { theme: { $ref: 'ThemeResponse#' } },
        required: ['theme'],
      },
      403: { $ref: 'ErrorResponse#' },
      404: { $ref: 'ErrorResponse#' },
    },
  },
}, async (request, reply) => {
```

POST `/themes` (~line 36):
```typescript
fastify.post('/themes', {
  schema: {
    response: {
      201: {
        type: 'object',
        properties: { theme: { $ref: 'ThemeResponse#' } },
        required: ['theme'],
      },
      400: { $ref: 'ErrorResponse#' },
      403: { $ref: 'ErrorResponse#' },
    },
  },
}, async (request, reply) => {
```

PATCH `/themes/:themeId` (~line 54):
```typescript
fastify.patch('/themes/:themeId', {
  schema: {
    response: {
      200: {
        type: 'object',
        properties: { theme: { $ref: 'ThemeResponse#' } },
        required: ['theme'],
      },
      400: { $ref: 'ErrorResponse#' },
      403: { $ref: 'ErrorResponse#' },
      404: { $ref: 'ErrorResponse#' },
    },
  },
}, async (request, reply) => {
```

DELETE `/themes/:themeId` (~line 71):
```typescript
fastify.delete('/themes/:themeId', {
  schema: {
    response: {
      204: { type: 'null', description: 'No content' },
      403: { $ref: 'ErrorResponse#' },
      404: { $ref: 'ErrorResponse#' },
    },
  },
}, async (request, reply) => {
```

POST `/themes/:themeId/default` (~line 79):
```typescript
fastify.post('/themes/:themeId/default', {
  schema: {
    response: {
      200: {
        type: 'object',
        properties: { theme: { $ref: 'ThemeResponse#' } },
        required: ['theme'],
      },
      403: { $ref: 'ErrorResponse#' },
      404: { $ref: 'ErrorResponse#' },
    },
  },
}, async (request, reply) => {
```

- [ ] **Step 3: Add response schema to `src/routes/admin-api/jobs.ts`**

GET `/jobs` (~line 12) — no schema exists, add:
```typescript
fastify.get('/jobs', {
  schema: {
    response: {
      200: {
        type: 'object',
        properties: { jobs: { type: 'array', items: { $ref: 'AdminJobListItemResponse#' } } },
        required: ['jobs'],
      },
      403: { $ref: 'ErrorResponse#' },
    },
  },
}, async (_request, reply) => {
```

- [ ] **Step 4: Run tests**

Run: `npx vitest run`
Expected: All tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/routes/admin-api/passes.ts src/routes/admin-api/themes.ts src/routes/admin-api/jobs.ts
git commit -m "feat: add response schemas to admin-api passes, themes, and jobs routes"
```

---

### Task 10: Final verification

**Files:** None (verification only)

- [ ] **Step 1: Run full test suite**

Run: `npx vitest run`
Expected: All tests pass.

- [ ] **Step 2: Verify OpenAPI spec contains response schemas**

Run: `npx tsx -e "import { buildApp } from './src/app.js'; const app = await buildApp(); await app.ready(); const spec = app.swagger(); console.log(JSON.stringify(Object.keys(spec.components?.schemas || {}), null, 2)); await app.close();"`
Expected: Output includes all schema names: `ErrorDetail`, `ErrorResponse`, `PassResponse`, `ThemeResponse`, `TenantResponse`, etc.

- [ ] **Step 3: Spot-check a documented route in the spec**

Run: `npx tsx -e "import { buildApp } from './src/app.js'; const app = await buildApp(); await app.ready(); const spec = app.swagger(); const passes = spec.paths['/v1/passes']; console.log(JSON.stringify(passes?.post?.responses, null, 2)); await app.close();"`
Expected: Output shows `200` response with `$ref` to `PassResponse` and error response refs.

- [ ] **Step 4: Commit all remaining changes (if any)**

```bash
git status
# If clean, nothing to do. Otherwise commit stragglers.
```
