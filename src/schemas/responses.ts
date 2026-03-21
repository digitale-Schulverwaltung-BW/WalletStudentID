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
    config:      { type: 'object', additionalProperties: true },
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
    preview: { type: 'object', additionalProperties: true },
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
    settings:     { type: 'object', additionalProperties: true },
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
    metadata:  { type: 'object', additionalProperties: true },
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
    items:     { type: 'array', items: { type: 'object', additionalProperties: true } },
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
