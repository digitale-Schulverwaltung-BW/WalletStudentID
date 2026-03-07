# Phase 4: Apple Callback Web Service - Context

**Gathered:** 2026-03-04
**Status:** Ready for planning

<domain>
## Phase Boundary

Apple Wallet devices can register with the server, receive APNs push notifications for updates, and fetch the latest pass version through Apple's required 5-endpoint web service protocol. Pass update triggering (PATCH endpoint) and the actual pass regeneration logic are part of Phase 5's lifecycle concerns — this phase focuses on the callback infrastructure Apple devices use.

</domain>

<decisions>
## Implementation Decisions

### Callback URL path
- Stable prefix: `/apple-wallet/v1/...` (e.g., `/apple-wallet/v1/devices/{deviceId}/registrations/{passTypeId}/{serial}`)
- Single global URL for all tenants — tenant context is derived from the `authenticationToken` in each request, not from the URL
- Base URL is config-driven via `APPLE_CALLBACK_BASE_URL` env var; dev environments use ngrok or similar tunnel, production uses the real domain
- Pass Type ID is scoped per tenant — each tenant registers their own Apple Developer pass type (e.g., `pass.com.school.tenant`); the callback URL path reflects each tenant's pass type ID

### APNs push triggers
- Pushes fire when the SIS calls `PATCH /v1/passes/{id}` — APNs notifications to all registered devices are sent as part of that same request
- Fire and forget: PATCH responds immediately (200), APNs pushes happen in the background
- If APNs reports an invalid token (expired or unregistered device), that device registration is auto-removed from the database immediately
- Pass versioning tracked via `updatedAt` timestamp on the pass record — device sends `If-Modified-Since` header, server returns 304 if unchanged or the new pass if updated

### Device log handling
- Apple device diagnostic logs stored in database with 30-day retention
- Each log entry captures: raw message strings from Apple's payload + full request context (IP, User-Agent, timestamp) + parsed Authorization header linking the log to a specific pass and tenant
- Platform admin endpoint: `GET /admin/device-logs` with filter support by pass serial and tenant — platform admin auth required

### Multi-device behavior
- All registered devices for a pass receive APNs push notifications on update — no device prioritization
- De-registration (DELETE from device) removes the record cleanly; re-adding the pass later creates a fresh registration with no special handling
- `GET /apple-wallet/v1/devices/{deviceId}/registrations/{passTypeId}` returns exactly what Apple's spec requires — no stale detection or pruning on this call
- Soft limit on device registrations per pass (configurable per tenant, sensible default around 5 devices); platform admin can override per tenant

### Claude's Discretion
- Exact APNs library choice and connection pooling
- Database schema for device registrations and device logs tables
- Cleanup job scheduling for 30-day log retention
- Default device registration cap value (within the "soft limit" decision above)

</decisions>

<specifics>
## Specific Ideas

- The `/apple-wallet/v1/` prefix was explicitly chosen to be clear and unambiguous — not generic `/passes/v1/` and not abbreviated
- The stable URL invariant is critical: this URL is permanently baked into every issued .pkpass and must never change path structure

</specifics>

<deferred>
## Deferred Ideas

- None — discussion stayed within phase scope

</deferred>

---

*Phase: 04-apple-callback-web-service*
*Context gathered: 2026-03-04*
