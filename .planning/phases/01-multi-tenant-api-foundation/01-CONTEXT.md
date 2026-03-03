# Phase 1: Multi-Tenant API Foundation - Context

**Gathered:** 2026-03-03
**Status:** Ready for planning

<domain>
## Phase Boundary

Platform operators create and manage isolated school tenants with API keys and encrypted wallet credentials (Apple .p12 + Google service account JSON). SIS authenticates via API key and operates within its tenant boundary. PostgreSQL RLS enforces isolation. This phase delivers the foundation — no pass generation, no themes, no callbacks.

</domain>

<decisions>
## Implementation Decisions

### Tenant setup flow
- Both API and CLI for tenant management — API for automation, CLI for manual ops
- Flat tenant model: 1 tenant = 1 school (no organization hierarchy for now)
- Tenants have active/inactive state — inactive tenants exist but API calls are rejected
- Tenant data: Claude's discretion on what fields define a tenant, but must support credential management and pass generation workflows

### API key management
- Multiple active API keys per tenant — supports key rotation without downtime
- Keys have a visible prefix for identification (e.g., `sk_live_abc...`) so they're recognizable in logs and config files
- Keys are shown once on creation and never retrievable again (only hash stored)
- Key format/header: Claude's discretion on whether Bearer token or custom header

### Credential upload
- Both API (multipart file upload) and CLI for credential ingestion
- Thorough validation on upload: parse .p12, verify cert chain, check expiry, extract Pass Type ID; test Google API auth with a dry call
- Credential rotation approach: Claude's discretion on how cert replacement works — priority is preventing outages during yearly Apple cert renewal
- Encryption approach: Claude's discretion — priority is credentials encrypted at rest, never logged, never exposed in API responses

### Error contract
- Developer-friendly error responses — detailed field-level validation errors, suggested fixes, so SIS devs can self-debug
- Machine-readable error codes beyond HTTP status (e.g., INVALID_CERTIFICATE, TENANT_INACTIVE, PASS_NOT_FOUND) — SIS can programmatically switch on them
- Auth error specificity: Claude's discretion — balance security and developer experience
- Rate limit responses: Claude's discretion on retry-after headers and quota info

### Claude's Discretion
- Exact tenant data fields beyond name and contact
- API key format (Bearer vs custom header)
- Credential rotation workflow (upload alongside vs replace in place)
- Encryption implementation (app-level AES vs pgcrypto)
- Auth error detail level (specific reasons vs generic 401)
- Rate limit response headers

</decisions>

<specifics>
## Specific Ideas

- API key prefix pattern (`sk_live_`) for identifiability in SIS configs and logs
- Show-once key delivery model (like Stripe API keys — shown at creation, never again)
- Thorough credential validation catches problems at upload time, not at 3 AM when a pass fails to generate

</specifics>

<deferred>
## Deferred Ideas

- **CLI for tenant management and credential ingestion** — CONTEXT decisions mention "Both API and CLI" for tenant management and credential ingestion. Phase 1 plans deliver the API endpoints. CLI tooling (wrapping the API) is deferred to a follow-up phase or post-Phase 1 improvement. The API is the primary interface; CLI is an operational convenience that can be added once the API is stable and proven. This avoids doubling the implementation surface of Phase 1 for a non-blocking feature.

</deferred>

---

*Phase: 01-multi-tenant-api-foundation*
*Context gathered: 2026-03-03*
