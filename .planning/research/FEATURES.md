# Feature Landscape

**Domain:** Bulk pass operations + certificate/credential expiration alerting (v1.1 milestone)
**Project:** WalletStudentID — multi-tenant Apple/Google Wallet student ID API
**Researched:** 2026-03-07
**Overall confidence:** MEDIUM-HIGH (bulk op patterns HIGH; cert alerting patterns MEDIUM; Google key alerting LOW)

---

## Scope

This file covers **v1.1 new features only**. Everything in "Validated (v1.0)" in PROJECT.md is already
built and is treated as existing infrastructure below.

New features:
1. Bulk create/update/delete passes in a single API call with async processing
2. Certificate expiration alerting at 60/30/7 day thresholds (Apple p12, Google service account)

---

## Feature 1: Bulk Pass Operations

### Table Stakes

Features SIS integrators will expect for bulk operations to feel production-ready.

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| POST /v1/passes/bulk — submit a batch | Standard REST pattern for bulk submission | Low | Returns 202 Accepted + jobId immediately; never blocks the request |
| GET /v1/jobs/:jobId — poll job status | Required to make 202 useful | Low | Returns counts (total/succeeded/failed/pending) + per-item status array |
| Per-item result in status response | SIS must know which students failed and why | Medium | Array indexed to input order; each item carries status + actionable error |
| Partial success (non-transactional) | Partial failure is normal; aborting 500 passes on one bad record is wrong | Medium | Each item processed independently; failures logged but do not halt the batch |
| Input validation before enqueue | Catch schema errors synchronously; do not queue malformed input | Low | Validate all items structurally first; return 422 immediately if schema is invalid |
| Idempotent batch submission | SIS may retry on timeout; must not double-create passes | Medium | Accept client-supplied idempotency key (Idempotency-Key header); return cached result if key is replayed |
| Tenant isolation on job records | Job status must only be accessible by the tenant that created it | Low | Job records carry tenant_id; GET /v1/jobs/:jobId enforces tenant match |

### Differentiators

Features that raise quality and reduce SIS integration pain, not strictly required for launch.

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Summary statistics in status response | SIS dashboard can show "450/500 created" without counting items | Low | Add `summary: { total, succeeded, failed, pending }` to status response body |
| Bulk update (PATCH /v1/passes/bulk) | Semester updates or yearly validity extensions hit every student at once | Medium | Same async pattern as bulk create; each item carries passId + data delta |
| Bulk delete (DELETE /v1/passes/bulk) | End-of-year cleanup or graduation cohort removal | Low | Simplest variation; each item carries passId; reuses bulk job infrastructure |
| Per-item retry hint | SIS can selectively retry failed items without resending successes | Low | `retryable: true/false` flag per failed item (cert error = false; timeout = true) |

### Anti-Features

| Anti-Feature | Why Avoid | What to Do Instead |
|--------------|-----------|-------------------|
| Redis/BullMQ for job queue | Adds an entire Redis dependency to an otherwise Postgres-only stack | Use pg-boss — PostgreSQL-native SKIP LOCKED queue; exactly-once delivery; no new infra required |
| Webhooks pushing job completion to SIS | Out of scope in PROJECT.md; uncertain benefit | Polling GET /v1/jobs/:jobId is sufficient for async batch jobs |
| Streaming/SSE for live progress | Complexity not justified at this scale | Polling the status endpoint every 2-5 seconds is appropriate |
| All-or-nothing transactional batch | Wrong failure semantics for student ID creation | Process each record independently; report individual failures |
| Automatic server-side item retry | Adds retry logic complexity that is not needed in v1.1 | Expose `retryable` flag; let SIS resubmit a follow-up batch with only failed items |
| Batch size > 1000 items | Testing and rate-limit behavior unknown beyond this | Enforce max 1000 items per bulk request; return 422 if exceeded |
| Nested per-platform sub-tasks | Unnecessary concurrency complexity | Process Apple then Google sequentially per pass inside the job worker; revisit at scale |

### Partial Failure Behavior Contract

**Confidence: HIGH** — multiple current 2026 sources agree on 202 + poll + per-item status pattern.

Submit response (HTTP 202):
```
{ "jobId": "uuid", "status": "queued" }
```

Status poll response (HTTP 200):
```json
{
  "jobId": "uuid",
  "status": "processing" | "completed" | "failed",
  "summary": { "total": 500, "succeeded": 482, "failed": 18, "pending": 0 },
  "items": [
    { "index": 0, "passId": "...", "status": "succeeded" },
    { "index": 3, "status": "failed", "error": "cert_expired", "retryable": false },
    { "index": 7, "status": "failed", "error": "duplicate_external_id", "retryable": false }
  ]
}
```

Key behavioral rules:
- `status: "completed"` means the job ran to end (some items may have failed); `status: "failed"` means the job process itself crashed
- Item failures do not block other items
- Error codes must be actionable (cert_expired, invalid_student_data, duplicate, google_api_error, etc.)
- Idempotency: replaying the same Idempotency-Key returns the cached response without reprocessing

### Progress Reporting

- `summary.pending` count shows progress on each poll; no real-time push needed
- Polling interval of 2-5 seconds is appropriate for SIS batch jobs
- Job records persist in PostgreSQL (pg-boss table or custom jobs table) and survive server restart

### Retry Semantics

| Scenario | Who retries | Mechanism |
|----------|-------------|-----------|
| Network timeout on POST /v1/passes/bulk | SIS client | Replay with same Idempotency-Key header; server returns cached result |
| Item-level transient failure (timeout, rate-limit) | SIS client | New batch containing only failed items from previous job |
| Item-level permanent failure (cert expired, bad data) | Human action required | Alert and fix underlying problem; then new batch |
| Server-side automatic item retry | Not implemented in v1.1 | Add in v1.2 if SIS reports transient failures at scale |

### Dependencies on Existing Architecture

- Bulk create calls `pass.service.ts` per item inside the job worker — no new signing logic
- Multi-tenant isolation: job records carry `tenant_id`; worker resolves credentials from the existing per-tenant credential store
- APNs push: bulk update triggers push notifications per-pass through the existing `@parse/node-apn` provider — same path as single-pass PATCH
- Google Wallet: 409 responses on class/object re-creation are already handled idempotently in `google.signer.ts`

---

## Feature 2: Certificate / Credential Expiration Alerting

### Table Stakes

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| 60/30/7-day alert thresholds for Apple p12 | Mandated by PROJECT.md; silent cert expiry breaks all signing for a school | Medium | Extract `notAfter` from p12 via node-forge (already a project dependency) |
| Alert state tracking to prevent duplicate sends | Without deduplication, every cron run re-fires alerts | Low | Store last-alerted threshold per credential in DB; only alert on threshold crossing |
| Alert for already-expired credentials | Must catch certs that expired while alerting was offline | Low | Treat `expired` as a threshold level (0 days); send if not already notified |
| Per-tenant scoping | Each school's cert expiry is independent | Low | Cron iterates all tenants; alert record carries tenant_id and credential_id |
| At least one outbound alert channel | System must deliver alerts somewhere | Medium | Email via SMTP is the minimum; see Differentiators for additional channels |

### Differentiators

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Webhook alert channel | Allows SIS to receive cert expiry alerts programmatically | Medium | POST to a per-tenant configured URL; same Idempotency-Key pattern |
| GET /v1/credentials/status endpoint | Ops-visible health check: shows days remaining per cert per tenant | Low | Reads decrypted cert metadata; returns expiry dates without exposing private key material |
| Slack / Teams alert channel | Ops teams live in chat; cert expiry is high-urgency | Low-Medium | Standard webhook POST with structured message template |
| Google service account key age alerting | Google JSON keys have no built-in expiry but should be rotated | Medium | Track `uploaded_at` on credential record; alert if age exceeds configured rotation threshold (e.g. 300 days) |
| Re-send alert daily inside 7-day window | Critical window deserves repeated nudges | Low | Not worth building until SIS operators ask for it; flag for v1.2 |

### Anti-Features

| Anti-Feature | Why Avoid | What to Do Instead |
|--------------|-----------|-------------------|
| External SSL monitoring service | Overkill for internal credential files that are not public-facing TLS certs | Parse p12 directly with node-forge which is already in the dependency tree |
| Polling every 30 minutes | Apple certs are checked against stored DB data, not live endpoints; high frequency wastes cycles | Daily cron at a fixed UTC time is sufficient; certs do not change unless manually rotated |
| Alert on every cron run regardless of state | Alert fatigue; SIS admins will stop reading them | Track last-notified threshold per credential; only alert on threshold crossing events |
| Automated certificate renewal | Requires Apple Developer account access outside system scope | Alert and require a human to upload a replacement cert via the existing credential upload endpoint |
| Separate monitoring infrastructure | Adds ops complexity | Run alerting as a pg-boss scheduled job or a Fastify startup cron — same process, no new service |

### Alert Threshold Behavior

**Confidence: MEDIUM** — industry convention across multiple monitoring tools; PROJECT.md mandates exact thresholds.

| Threshold | Level | Action |
|-----------|-------|--------|
| 60 days | Informational | "Plan to renew" — first notification |
| 30 days | Warning | "Renew soon" |
| 7 days | Critical | "Renew immediately" |
| 0 days / expired | Critical | "Signing broken for all passes" |

Behavioral rules:
- Each threshold fires **once per certificate per threshold level**
- A cert at 8 days triggers the 7-day alert; it does NOT re-trigger the 30-day or 60-day alerts
- If a cert reaches `expired` without prior alerts having fired (alerting was offline), still send the `expired` alert
- Alert record schema: `(tenant_id, credential_type, credential_id, threshold_days, notified_at)`
- Cron checks all credentials daily; only fires notifications when `daysRemaining <= threshold AND threshold not yet notified`

### Polling Interval

- **Daily cron job** (e.g. 06:00 UTC) is the standard for credential file monitoring and appropriate here
- Apple certs are year-long; daily polling catches each threshold with ample margin
- Implementation options: pg-boss scheduled job (preferred if pg-boss is adopted for bulk ops) or `node-cron` as a lightweight alternative

### Cert Expiry Extraction — node-forge

**Confidence: HIGH** — node-forge is already in the project via `apple.signer.ts`; API verified.

The existing p12 decryption flow in `apple.signer.ts` already parses the PKCS#12 file. Extracting
`notAfter` requires only a small extension of that logic:

```typescript
// node-forge is already a project dependency
const p12Asn1 = forge.asn1.fromDer(forge.util.decode64(p12Base64));
const p12 = forge.pkcs12.pkcs12FromAsn1(p12Asn1, password);
const bags = p12.getBags({ bagType: forge.pki.oids.certBag });
const cert = bags[forge.pki.oids.certBag]![0].cert!;
const expiresAt: Date = cert.validity.notAfter; // standard JS Date
const daysRemaining = Math.floor((expiresAt.getTime() - Date.now()) / 86_400_000);
```

No new library required.

### Google Credential Considerations

Google Wallet service account JSON key files **have no built-in expiry date**.

- The JSON key contains a `private_key_id` field (key fingerprint) but not a creation timestamp
- Google's own recommendation for production is: keys without expiry + managed rotation policy
- For this system: store `uploaded_at` on the credential record at upload time; alert if age exceeds a configurable rotation threshold (default: 300 days / ~10 months)
- This is a **policy-based** alert, not a cryptographic expiry — configure threshold per-system, not per-tenant

**Confidence: LOW** for the exact Google key alert approach. Google docs confirm no built-in expiry;
the rotation-tracking strategy is sound but the specific threshold value needs operator input.

### Dependencies on Existing Architecture

- Apple p12 certs are stored encrypted per-tenant — alerting reads the same credential store
- node-forge is already available — no new library needed for expiry extraction
- Cron scheduling: if pg-boss is adopted for bulk ops, reuse it for scheduled cert checks via `schedule()` API; otherwise `node-cron` as a lightweight addition
- Alert delivery requires an outbound channel not currently present in the codebase — SMTP or webhook is new infrastructure

---

## Feature Dependencies (v1.1)

```
Bulk create                  → pass.service.ts (per-item calls — existing)
Bulk update                  → pass.service.ts + APNs push (existing)
Bulk delete                  → pass.service.ts (existing void path)
Job queue (pg-boss)          → PostgreSQL (existing — no new infra)
Idempotency key store        → PostgreSQL jobs table (new column)
Cert alerting (cron)         → pg-boss scheduled job OR node-cron (new small dep)
Cert expiry extraction       → node-forge (existing project dependency)
Alert delivery               → SMTP client OR webhook HTTP call (new outbound channel)
Google key age alerting      → uploaded_at field on credential record (new DB column)
```

---

## MVP Recommendation

**Priority order for v1.1:**

1. **Bulk create with async job queue** — highest SIS value; reuses existing create flow entirely; unblocks semester onboarding use case
2. **Job status polling endpoint** — makes bulk create usable; trivial to build alongside job submission
3. **Apple p12 cert expiration alerting** — operationally critical; silent expiry breaks a school silently; uses only existing libraries; low implementation cost
4. **Bulk update** — semester/yearly data refresh or validity extension; reuses bulk create job infrastructure
5. **Bulk delete** — end-of-year cleanup; simplest variation of bulk update

**Defer to v1.2 or later:**
- Webhook alert channel: build email first; webhook requires per-tenant config and adds complexity
- Google service account key age alerting: policy-based, lower urgency than Apple cert cryptographic expiry
- Automatic server-side item retry: not needed until SIS reports transient failures at scale
- Streaming/SSE job progress: polling is sufficient for current use case
- Re-send alerts daily inside 7-day window: useful but not urgent

---

## Complexity Assessment Summary

| Feature Area | Complexity | Reason |
|-------------|------------|--------|
| Bulk create (job submission + worker) | Medium | New job queue setup; worker reuses existing pass.service.ts |
| Job status endpoint | Low | Simple DB read; structured response |
| Idempotency key handling | Medium | Cache lookup + conditional response; edge cases in retry handling |
| Input validation before enqueue | Low | Extend existing Fastify schema validation |
| Apple cert expiry extraction | Low | 5-line addition to existing p12 parsing |
| Alert state tracking (DB) | Low | New table with simple schema |
| Cert alerting cron | Low | Daily job; reads credentials; evaluates thresholds |
| Alert delivery (email/webhook) | Medium | New outbound channel; transport config; error handling |
| Bulk update | Medium | Same as bulk create + delta semantics |
| Bulk delete | Low | Same infrastructure; simpler item logic |

---

## Sources

- [How to Implement Bulk Operations in REST APIs (2026-01-27)](https://oneuptime.com/blog/post/2026-01-27-rest-api-bulk-operations/view) — MEDIUM confidence (WebSearch)
- [How to Handle Partial Success in Bulk API Operations (2026-02-02)](https://oneuptime.com/blog/post/2026-02-02-rest-bulk-api-partial-success/view) — MEDIUM confidence (WebSearch)
- [Batch Operations — Adidas API Guidelines](https://adidas.gitbook.io/api-guidelines/rest-api-guidelines/execution/batch-operations) — MEDIUM confidence
- [HTTP 207 Multi-Status — evertpot.com](https://evertpot.com/http/207-multi-status) — HIGH confidence (RFC-based)
- [pg-boss — PostgreSQL job queue for Node.js (GitHub)](https://github.com/timgit/pg-boss) — MEDIUM confidence
- [BullMQ — Background Jobs for Node.js](https://bullmq.io/) — HIGH confidence (considered; rejected due to Redis dependency)
- [SSL Certificate Expiration Monitoring — Checkly Docs](https://www.checklyhq.com/docs/alerting-and-retries/ssl-expiration/) — MEDIUM confidence
- [Apple Wallet Pass Type ID Certificate Expiry — Passmeister](https://www.passmeister.com/en/b/expired_apple_wallet_pass_type_certificate) — MEDIUM confidence
- [Apple WWDR Intermediate Certificate Expiration](https://developer.apple.com/support/expiration/) — HIGH confidence (official Apple)
- [node-forge npm package](https://www.npmjs.com/package/node-forge) — HIGH confidence (existing project dependency)
- [Google Cloud — Best Practices for Managing Service Account Keys](https://docs.cloud.google.com/iam/docs/best-practices-for-managing-service-account-keys) — HIGH confidence (official Google)
- [Google Cloud — Introducing Time-Bound Key Authentication](https://cloud.google.com/blog/products/identity-security/introducing-time-bound-key-authentication-for-service-accounts) — HIGH confidence (official Google)
