# Response Schemas for OpenAPI Documentation

**Date:** 2026-03-20
**Goal:** Add `response` schemas to all tenant-facing (`/v1/*`) and admin API (`/admin/api/*`) routes so the Swagger/Scalar docs at `/docs` show exact response shapes. Normalize the three error response outliers to the standard `{ error: { code, message, details? } }` envelope.

**Approach:** Centralized JSON Schema definitions registered via `fastify.addSchema()` + `$ref`, matching the existing inline JSON Schema pattern used for request validation.

---

## 1. Shared Schema Definitions

New file `src/schemas/responses.ts` defines all reusable response schemas as plain JSON Schema objects. New file `src/schemas/index.ts` exports a Fastify plugin that registers them with `addSchema()`.

### 1.1 Error Schemas

**`ErrorDetail`** — a single field-level validation error:

```json
{
  "$id": "ErrorDetail",
  "type": "object",
  "properties": {
    "field":   { "type": "string" },
    "code":    { "type": "string" },
    "message": { "type": "string" }
  },
  "required": ["field", "code", "message"]
}
```

**`ErrorResponse`** — the standard error envelope used by all error responses:

```json
{
  "$id": "ErrorResponse",
  "type": "object",
  "properties": {
    "error": {
      "type": "object",
      "properties": {
        "code":    { "type": "string" },
        "message": { "type": "string" },
        "details": {
          "type": "array",
          "items": { "$ref": "ErrorDetail#" }
        }
      },
      "required": ["code", "message"]
    }
  },
  "required": ["error"]
}
```

### 1.2 Domain Schemas

Each schema uses a `$id` so routes can reference it as `{ $ref: '<id>#' }`.

**`PassResponse`** — returned by POST/GET/PATCH `/v1/passes`:

```json
{
  "$id": "PassResponse",
  "type": "object",
  "properties": {
    "id":              { "type": "string", "format": "uuid" },
    "external_id":     { "type": "string" },
    "apple_pass_url":  { "type": "string", "format": "uri", "nullable": true },
    "google_save_url": { "type": "string", "format": "uri", "nullable": true },
    "apple_error":     {
      "type": "object",
      "properties": {
        "code":    { "type": "string" },
        "message": { "type": "string" }
      }
    },
    "google_error":    {
      "type": "object",
      "properties": {
        "code":    { "type": "string" },
        "message": { "type": "string" }
      }
    },
    "warnings":        { "type": "array", "items": { "type": "string" } },
    "expires_at":      { "type": "string", "format": "date-time" },
    "status":          { "type": "string", "enum": ["active", "voided", "expired"] }
  },
  "required": ["id", "external_id", "apple_pass_url", "google_save_url", "expires_at", "status"]
}
```

**`ThemeResponse`** — returned by theme CRUD endpoints:

```json
{
  "$id": "ThemeResponse",
  "type": "object",
  "properties": {
    "id":          { "type": "string", "format": "uuid" },
    "tenantId":    { "type": "string", "format": "uuid" },
    "name":        { "type": "string" },
    "description": { "type": "string", "nullable": true },
    "config":      { "type": "object" },
    "isDefault":   { "type": "boolean" },
    "createdAt":   { "type": "string", "format": "date-time" },
    "updatedAt":   { "type": "string", "format": "date-time" }
  },
  "required": ["id", "name", "config"]
}
```

**`TenantResponse`** — returned by tenant CRUD endpoints:

```json
{
  "$id": "TenantResponse",
  "type": "object",
  "properties": {
    "id":        { "type": "string", "format": "uuid" },
    "name":      { "type": "string" },
    "slug":      { "type": "string" },
    "createdAt": { "type": "string", "format": "date-time" },
    "updatedAt": { "type": "string", "format": "date-time" }
  },
  "required": ["id", "name", "slug"]
}
```

**`TenantListItemResponse`** — extended tenant with stats for the admin list endpoint:

```json
{
  "$id": "TenantListItemResponse",
  "type": "object",
  "properties": {
    "id":                      { "type": "string", "format": "uuid" },
    "name":                    { "type": "string" },
    "slug":                    { "type": "string" },
    "createdAt":               { "type": "string", "format": "date-time" },
    "updatedAt":               { "type": "string", "format": "date-time" },
    "activePassCount":         { "type": "integer" },
    "appleCertDaysRemaining":  { "type": "integer", "nullable": true }
  },
  "required": ["id", "name", "slug", "activePassCount"]
}
```

**`CredentialResponse`** — returned by credential endpoints:

```json
{
  "$id": "CredentialResponse",
  "type": "object",
  "properties": {
    "id":        { "type": "string", "format": "uuid" },
    "platform":  { "type": "string", "enum": ["apple", "google"] },
    "status":    { "type": "string", "enum": ["active", "pending", "previous"] },
    "metadata":  { "type": "object" },
    "createdAt": { "type": "string", "format": "date-time" },
    "updatedAt": { "type": "string", "format": "date-time" }
  },
  "required": ["id", "platform", "status", "metadata"]
}
```

**`CredentialStatusResponse`** — returned by GET `/v1/credentials/status`:

```json
{
  "$id": "CredentialStatusResponse",
  "type": "object",
  "properties": {
    "id":            { "type": "string", "format": "uuid" },
    "passTypeId":    { "type": "string" },
    "status":        { "type": "string" },
    "expiresAt":     { "type": "string", "format": "date-time" },
    "daysRemaining": { "type": "integer" },
    "alertsSent":    { "type": "array", "items": { "type": "integer" } }
  },
  "required": ["id", "passTypeId", "status", "expiresAt", "daysRemaining", "alertsSent"]
}
```

**`BulkJobResponse`** — returned by GET `/v1/jobs/:jobId`:

```json
{
  "$id": "BulkJobResponse",
  "type": "object",
  "properties": {
    "id":        { "type": "string", "format": "uuid" },
    "status":    { "type": "string", "enum": ["pending", "processing", "completed", "failed"] },
    "operation": { "type": "string", "enum": ["create", "update", "delete"] },
    "total":     { "type": "integer" },
    "succeeded": { "type": "integer" },
    "failed":    { "type": "integer" },
    "pending":   { "type": "integer" },
    "items":     { "type": "array", "items": { "type": "object" } },
    "createdAt": { "type": "string", "format": "date-time" },
    "updatedAt": { "type": "string", "format": "date-time" }
  },
  "required": ["id", "status", "operation", "total", "succeeded", "failed", "pending"]
}
```

**`BulkAcceptedResponse`** — returned by POST/PATCH/DELETE `/v1/passes/bulk` (202):

```json
{
  "$id": "BulkAcceptedResponse",
  "type": "object",
  "properties": {
    "jobId":     { "type": "string", "format": "uuid" },
    "statusUrl": { "type": "string", "format": "uri" }
  },
  "required": ["jobId", "statusUrl"]
}
```

**`ApiKeyResponse`** — masked key (list endpoint):

```json
{
  "$id": "ApiKeyResponse",
  "type": "object",
  "properties": {
    "id":        { "type": "string", "format": "uuid" },
    "name":      { "type": "string" },
    "keyPrefix": { "type": "string" },
    "keyLast4":  { "type": "string" },
    "createdAt": { "type": "string", "format": "date-time" }
  },
  "required": ["id", "keyPrefix", "keyLast4"]
}
```

**`ApiKeyCreatedResponse`** — includes rawKey (creation only):

```json
{
  "$id": "ApiKeyCreatedResponse",
  "type": "object",
  "properties": {
    "key": {
      "type": "object",
      "properties": {
        "id":        { "type": "string", "format": "uuid" },
        "rawKey":    { "type": "string" },
        "keyPrefix": { "type": "string" },
        "keyLast4":  { "type": "string" }
      },
      "required": ["id", "rawKey", "keyPrefix", "keyLast4"]
    }
  },
  "required": ["key"]
}
```

**`LoginResponse`** — returned by POST `/admin/api/auth/login`:

```json
{
  "$id": "LoginResponse",
  "type": "object",
  "properties": {
    "token":       { "type": "string" },
    "role":        { "type": "string", "enum": ["platform_admin", "tenant_admin"] },
    "tenant_id":   { "type": "string", "format": "uuid", "nullable": true },
    "tenant_slug": { "type": "string", "nullable": true }
  },
  "required": ["token", "role"]
}
```

**`ThemeValidationResponse`** — returned by POST `/v1/themes/validate`:

```json
{
  "$id": "ThemeValidationResponse",
  "type": "object",
  "properties": {
    "valid":   { "type": "boolean" },
    "preview": { "type": "object" }
  },
  "required": ["valid", "preview"]
}
```

**`ReissuedLinksResponse`** — returned by POST `/admin/api/passes/:id/reissue-links`:

```json
{
  "$id": "ReissuedLinksResponse",
  "type": "object",
  "properties": {
    "appleUrl":  { "type": "string", "format": "uri", "nullable": true },
    "googleUrl": { "type": "string", "format": "uri", "nullable": true }
  },
  "required": ["appleUrl", "googleUrl"]
}
```

---

## 2. Schema Registration Plugin

New file `src/schemas/index.ts`:

- Exports a Fastify plugin that imports all schemas from `responses.ts` and calls `fastify.addSchema()` for each.
- Registered in `app.ts` **after** swagger but **before** routes, so `$ref` resolution works.

```typescript
// src/schemas/index.ts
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

---

## 3. Error Normalization

Three responses need fixing to match the standard `{ error: { code, message, details? } }` envelope:

### 3.1 Bulk 422 (src/routes/v1/bulk.ts)

**Before:**
```typescript
reply.code(422).send({
  error: 'BULK_LIMIT_EXCEEDED',
  message: `Bulk operations are limited to ${BULK_MAX_ITEMS} items per request`,
  limit: BULK_MAX_ITEMS,
});
```

**After:**
```typescript
reply.code(422).send({
  error: {
    code: 'BULK_LIMIT_EXCEEDED',
    message: `Bulk operations are limited to ${BULK_MAX_ITEMS} items per request`,
    details: [{ field: 'items', code: 'MAX_ITEMS', message: `Maximum ${BULK_MAX_ITEMS} items per request` }],
  },
});
```

Applies to all three bulk endpoints (POST, PATCH, DELETE).

### 3.2 Credential Deactivate (src/routes/admin-api/credentials.ts)

**Before:**
```typescript
reply.code(200).send({ message: 'deactivated' });
```

**After:**
```typescript
const credential = await deactivateCredential(fastify.db, tenantId, credentialId);
reply.code(200).send({ credential });
```

Requires `deactivateCredential` to return the updated credential. Check if it already does; if not, add a `RETURNING` clause.

### 3.3 API Key Revoke (src/routes/admin-api/api-keys.ts)

**Before:**
```typescript
reply.code(200).send({ revoked: true });
```

**After:**
```typescript
reply.code(204).send();
```

---

## 4. Route-by-Route Response Schema Mapping

### 4.1 Tenant-Facing Routes (`/v1/*`)

| Route | Method | Status | Response Schema |
|-------|--------|--------|-----------------|
| `/v1/passes` | POST | 200 | `{ $ref: 'PassResponse#' }` |
| `/v1/passes/:id` | GET | 200 | `{ $ref: 'PassResponse#' }` |
| `/v1/passes/:id` | PATCH | 200 | `{ $ref: 'PassResponse#' }` |
| `/v1/passes/:id` | DELETE | 204 | *(no body)* |
| `/v1/themes/validate` | POST | 200 | `{ $ref: 'ThemeValidationResponse#' }` |
| `/v1/themes` | POST | 201 | `{ $ref: 'ThemeResponse#' }` (wrapped or direct depending on service return) |
| `/v1/themes` | GET | 200 | `{ type: 'object', properties: { themes: { type: 'array', items: { $ref: 'ThemeResponse#' } } } }` |
| `/v1/themes/:themeId` | GET | 200 | `{ $ref: 'ThemeResponse#' }` |
| `/v1/themes/:themeId` | PATCH | 200 | `{ $ref: 'ThemeResponse#' }` |
| `/v1/themes/:themeId` | DELETE | 204 | *(no body)* |
| `/v1/themes/:themeId/default` | POST | 200 | `{ $ref: 'ThemeResponse#' }` |
| `/v1/passes/bulk` | POST | 202 | `{ $ref: 'BulkAcceptedResponse#' }` |
| `/v1/passes/bulk` | PATCH | 202 | `{ $ref: 'BulkAcceptedResponse#' }` |
| `/v1/passes/bulk` | DELETE | 202 | `{ $ref: 'BulkAcceptedResponse#' }` |
| `/v1/jobs/:jobId` | GET | 200 | `{ $ref: 'BulkJobResponse#' }` |
| `/v1/credentials/status` | GET | 200 | `{ type: 'object', properties: { credentials: { type: 'array', items: { $ref: 'CredentialStatusResponse#' } } } }` |

All routes also document common error codes: `400: { $ref: 'ErrorResponse#' }`, `401: { $ref: 'ErrorResponse#' }`, etc.

### 4.2 Admin API Routes (`/admin/api/*`)

| Route | Method | Status | Response Schema |
|-------|--------|--------|-----------------|
| `/admin/api/auth/login` | POST | 200 | `{ $ref: 'LoginResponse#' }` |
| `/admin/api/auth/login` | POST | 401 | `{ $ref: 'ErrorResponse#' }` |
| `/admin/api/tenants` | GET | 200 | `{ type: 'object', properties: { tenants: { type: 'array', items: { $ref: 'TenantListItemResponse#' } } } }` |
| `/admin/api/tenants` | POST | 201 | `{ type: 'object', properties: { tenant: { $ref: 'TenantResponse#' } } }` |
| `/admin/api/tenants/:tenantId` | PATCH | 200 | `{ type: 'object', properties: { tenant: { $ref: 'TenantResponse#' } } }` |
| `/admin/api/tenants/:tenantId` | DELETE | 204 | *(no body)* |
| `/admin/api/tenants/:tenantId/credentials` | GET | 200 | `{ type: 'object', properties: { credentials: { type: 'array', items: { $ref: 'CredentialResponse#' } } } }` |
| `/admin/api/tenants/:tenantId/credentials` | POST | 201 | `{ type: 'object', properties: { credential: { $ref: 'CredentialResponse#' } } }` |
| `/admin/api/tenants/:tenantId/credentials/:credentialId` | PATCH | 200 | `{ type: 'object', properties: { credential: { $ref: 'CredentialResponse#' } } }` |
| `/admin/api/tenants/:tenantId/api-keys` | GET | 200 | `{ type: 'object', properties: { keys: { type: 'array', items: { $ref: 'ApiKeyResponse#' } } } }` |
| `/admin/api/tenants/:tenantId/api-keys` | POST | 201 | `{ $ref: 'ApiKeyCreatedResponse#' }` |
| `/admin/api/tenants/:tenantId/api-keys/:keyId` | DELETE | 204 | *(no body)* |
| `/admin/api/passes` | GET | 200 | `{ type: 'object', properties: { passes: { type: 'array', items: { type: 'object' } }, total: { type: 'integer' }, page: { type: 'integer' }, limit: { type: 'integer' } } }` |
| `/admin/api/passes/:id` | GET | 200 | `{ type: 'object', properties: { pass: { type: 'object' } } }` |
| `/admin/api/passes/:id` | PATCH | 200 | `{ type: 'object', properties: { pass: { $ref: 'PassResponse#' } } }` |
| `/admin/api/passes/:id` | DELETE | 204 | *(no body)* |
| `/admin/api/passes/:id/reissue-links` | POST | 200 | `{ $ref: 'ReissuedLinksResponse#' }` |
| `/admin/api/themes` | GET | 200 | `{ type: 'object', properties: { themes: { type: 'array', items: { $ref: 'ThemeResponse#' } } } }` |
| `/admin/api/themes/:themeId` | GET | 200 | `{ type: 'object', properties: { theme: { $ref: 'ThemeResponse#' } } }` |
| `/admin/api/themes` | POST | 201 | `{ type: 'object', properties: { theme: { $ref: 'ThemeResponse#' } } }` |
| `/admin/api/themes/:themeId` | PATCH | 200 | `{ type: 'object', properties: { theme: { $ref: 'ThemeResponse#' } } }` |
| `/admin/api/themes/:themeId` | DELETE | 204 | *(no body)* |
| `/admin/api/themes/:themeId/default` | POST | 200 | `{ type: 'object', properties: { theme: { $ref: 'ThemeResponse#' } } }` |
| `/admin/api/jobs` | GET | 200 | `{ type: 'object', properties: { jobs: { type: 'array', items: { $ref: 'BulkJobResponse#' } } } }` |

---

## 5. File Changes Summary

### New Files

| File | Purpose |
|------|---------|
| `src/schemas/responses.ts` | All shared JSON Schema definitions |
| `src/schemas/index.ts` | Fastify plugin registering schemas via `addSchema()` |

### Modified Files

| File | Change |
|------|--------|
| `src/app.ts` | Register `responseSchemasPlugin` after swagger, before routes |
| `src/routes/v1/passes.ts` | Add `response` to 4 route schemas |
| `src/routes/v1/themes.ts` | Add `response` to 6 route schemas |
| `src/routes/v1/bulk.ts` | Add `response` to 4 route schemas + normalize 422 error (3 occurrences) |
| `src/routes/v1/credential-status.ts` | Add `response` to GET schema |
| `src/routes/admin-api/auth.ts` | Add `response` to login schema |
| `src/routes/admin-api/tenants.ts` | Add `response` to 4 route schemas |
| `src/routes/admin-api/credentials.ts` | Add `response` to 4 route schemas + fix deactivate response |
| `src/routes/admin-api/api-keys.ts` | Add `response` to 3 route schemas + change revoke to 204 |
| `src/routes/admin-api/passes.ts` | Add `response` to 5 route schemas |
| `src/routes/admin-api/themes.ts` | Add `response` to 6 route schemas |
| `src/routes/admin-api/jobs.ts` | Add `response` to GET schema |

### Not Touched

- Apple Wallet callback routes (`src/routes/apple-wallet/`)
- Google Wallet callback routes (`src/routes/google-wallet/`)
- Health check (`src/routes/health.ts`)
- Admin SPA (`src/routes/admin-spa.ts`)
- Download route (`src/routes/v1/passes-download.ts`) — binary response
- Device log routes (`src/routes/admin/device-logs.ts`)

---

## 6. Verification

After implementation:

1. Start the server and visit `/docs` — confirm every documented route shows its response schema in the Scalar UI.
2. Fetch `/openapi.json` and confirm `components.schemas` contains all shared schema definitions.
3. Run existing test suite — response serialization must not break any tests.
4. Manually test one of the normalized error responses (bulk 422) to confirm the new shape.
