# Phase 7: Certificate Expiration Alerting - Context

**Gathered:** 2026-03-09
**Status:** Ready for planning

<domain>
## Phase Boundary

Add a daily background job that checks all active Apple p12 credentials across all tenants and sends email alerts at 60, 30, and 7 days before expiry — each threshold fires exactly once per credential. Also add a GET /v1/credentials/status endpoint that lets each tenant check their own active Apple credential's expiry state.

</domain>

<decisions>
## Implementation Decisions

### Alert recipient

- Global `CERT_ALERT_EMAIL` env var — all threshold alerts go to one ops inbox
- No per-tenant recipient configuration in v1.1
- SMTP configured via individual env vars: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `CERT_ALERT_EMAIL`
- All SMTP env vars are optional — if any are missing, fall back to `log.warn` per threshold (satisfies CERT-04, never crashes the server)

### Status endpoint access

- Standard `tenantAuth` middleware — each tenant authenticates with their own API key and sees only their own active Apple credential
- Route: `GET /v1/credentials/status`
- Response: array of **active** Apple credentials only (pending and previous excluded)
- Shape: `{ credentials: [{ id, passTypeId, status, expiresAt, daysRemaining, alertsSent: [60, 30] }] }`

### Email format & content

- Plain text only (no HTML template)
- Subject: `[WalletStudentID] Apple cert expiring in {N} days — {passTypeId} ({tenantName})`
- Body includes: tenant name, passTypeId, exact expiry date, days remaining
- No renewal instructions or external links in v1.1 (links can go stale)

### Threshold deduplication

- Fired thresholds stored in `tenant_credentials.metadata` JSONB as `cert_alerts_sent: [60, 30]` (array of integers)
- Check logic: if `daysRemaining <= threshold` AND `threshold` is not in `cert_alerts_sent` → fire alert and append threshold to array
- Catch-up on missed days: cron checks all thresholds on every run — if server was down and cert crossed a threshold, it fires on the next run
- New credential row = clean state (`cert_alerts_sent` absent from metadata = no alerts sent yet)
- No inheritance from rotated credentials — new cert row, fresh expiry, fresh state

### Cron scheduling

- `node-cron` plugin (same pattern as `log-cleanup.ts`) — daily at 05:00 AM
- Single-instance constraint documented (v1.1); pg-boss advisory lock deferred to v1.2
- Plugin registered in `app.ts` alongside `logCleanupPlugin` and `bulkCleanupPlugin`

### Claude's Discretion

- Exact cron schedule time (05:00 AM suggested — offset from log-cleanup at 03:00 and bulk-cleanup at 04:00)
- How to query all active Apple credentials across all tenants (bypass RLS with a direct admin query using the base db connection)
- nodemailer transporter creation and reuse pattern
- Whether cert-check logic lives in a service function or inline in the plugin

</decisions>

<specifics>
## Specific Ideas

- No specific product references — standard ops alerting pattern
- The `cert_alerts_sent` array approach means threshold check is a single `includes()` call — simple and easy to test
- The catch-up behavior is a natural consequence of the threshold check logic (not special-cased)

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets

- `src/lib/validators/apple-certificate.ts` — `validateAppleP12` already extracts `expiresAt: Date`; `AppleCertMetadata` type reusable
- `src/services/credential.service.ts` — `getCredentialStatus` returns Apple credentials with metadata including `expiresAt`; extend or call from the new status route
- `src/plugins/log-cleanup.ts` — exact plugin pattern for the cert-check cron (node-cron, fastify-plugin, `onClose` hook to stop task)
- `src/plugins/bulk-cleanup.ts` — second example of the cron plugin pattern

### Established Patterns

- `node-cron` via Fastify plugin with `fp()` wrapper — register in `app.ts`, stop on `onClose`
- `tenantAuth` middleware — attach to `GET /v1/credentials/status` route (same as all other v1 tenant routes)
- `tenant_credentials.metadata` JSONB — already stores `AppleCredentialMeta`; `cert_alerts_sent` added as an additional key without schema migration
- Route registration in `src/routes/v1/` — new route file or extend `credentials.ts` if it exists

### Integration Points

- Cert-check cron → queries ALL active Apple credentials (all tenants, bypass RLS) → for each: compute `daysRemaining`, check `cert_alerts_sent`, send email or log.warn → update metadata JSONB
- `GET /v1/credentials/status` → `tenantAuth` → query `tenant_credentials` where platform='apple' AND status='active' → compute `daysRemaining` from `metadata.expiresAt` → return array

</code_context>

<deferred>
## Deferred Ideas

- Google service account key age alerting (CERT-05) — v1.2
- Daily re-send during the 7-day critical window (CERT-06) — v1.2
- PostgreSQL advisory lock for horizontal scaling safety — v1.2
- Per-tenant alert recipient — deferred (global env var sufficient for v1.1)

</deferred>

---

*Phase: 07-certificate-expiration-alerting*
*Context gathered: 2026-03-09*
