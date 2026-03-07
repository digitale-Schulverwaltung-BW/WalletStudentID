# Phase 3: Dual-Platform Pass Generation - Context

**Gathered:** 2026-03-03
**Status:** Ready for planning

<domain>
## Phase Boundary

A single API call with student data and a theme reference produces both an Apple .pkpass download link and a Google "Add to Wallet" save link. Covers pass creation, PKCS#7 signing, Google Wallet Object creation, and time-limited link generation. Pass updates, lifecycle management, and Apple callback protocol are Phase 4–5.

</domain>

<decisions>
## Implementation Decisions

### Image delivery
- SIS provides images as HTTPS URLs at pass creation time; server fetches at generation time
- Theme stores default image URLs; SIS can override per-pass (theme fallback if not provided)
- Apple requires images fetched into the .pkpass ZIP; if any URL is unreachable, fail the entire pass creation
- Validate via Content-Type header (HEAD request) before downloading — reject non-image/png or non-image/jpeg with a clear error indicating which URL failed
- Apple 2x retina variants: API accepts separate optional `logo_2x_url` / `thumbnail_2x_url` fields; if provided, included in the .pkpass ZIP alongside 1x
- No server-side dimension validation — SIS is responsible for correct per-platform dimensions (trust the caller, per THEME-05)

### Partial failure response
- If one platform succeeds and the other fails: HTTP 200 with flat response fields
  - `apple_pass_url`: URL or null, `google_save_url`: URL or null
  - Failed platform: corresponding `apple_error` or `google_error` field with `{ code, message }`
- If both platforms fail: HTTP 500 with standard error format `{ error: { code, message, details[] } }` listing both platform failures
- Pass database record is always written on partial success (platforms that succeeded are recorded); enables potential retry in later phases

### Download link behavior
- Links expire 15 minutes after creation
- Apple pass delivery: our own download endpoint generates and streams the .pkpass on-demand (no S3 storage — satisfies PASS-07 no PII at rest)
  - Route: `GET /v1/passes/{id}/apple.pkpass` with HMAC token in query string
- Link refresh: re-call `POST /v1/passes` with the same `external_id` — idempotency logic detects existing pass and returns fresh 15-minute links
- Full student data snapshot stored in the passes table at creation time — enables on-demand .pkpass regeneration without calling back to the SIS

### Idempotency behavior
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

</decisions>

<specifics>
## Specific Ideas

- No specific UI references — this is a pure API/backend phase
- The download endpoint design mirrors Apple's own callback protocol pattern (Phase 4) — consistent URL structure preferred

</specifics>

<deferred>
## Deferred Ideas

- None — discussion stayed within phase scope

</deferred>

---

*Phase: 03-dual-platform-pass-generation*
*Context gathered: 2026-03-03*
