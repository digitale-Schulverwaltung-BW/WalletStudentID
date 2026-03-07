# Domain Pitfalls

**Domain:** Multi-tenant wallet pass generation (Apple Wallet + Google Wallet) for student IDs
**Milestone focus:** v1.1 — Bulk pass operations + certificate expiration alerting added to existing Fastify + PostgreSQL API
**Researched:** 2026-03-07
**Overall confidence:** HIGH (code-verified against actual implementation + web-confirmed)

---

## Critical Pitfalls

Mistakes that cause rewrites, security incidents, or production failures.

---

### Pitfall 1: RLS Context Missing in the Cert-Alert Background Job

**What goes wrong:** The existing `withTenant()` helper sets `app.tenant_id` via `set_config(..., TRUE)` (is_local=TRUE) inside a Drizzle transaction. When you write a cron/scheduler job that scans all tenants for expiring credentials, that job must read from `tenant_credentials` across ALL tenants — but the RLS policies on that table filter rows by `current_setting('app.tenant_id')`. If you call the background job without setting a tenant context, the query silently returns zero rows. If you set an arbitrary tenant ID to "work around" this, you introduce a tenant-data-exposure bug.

**Why it happens:** The alert scanner is not a per-tenant request. Developers write it outside the normal request/response path and forget that the RLS layer blocks the query entirely — the result set is empty, not an error, so the job appears to succeed while doing nothing.

**Consequences:** Certificate expiration goes undetected. Passes start failing (Apple signing breaks) with no operator warning. Root-cause is invisible because no exception is thrown.

**Prevention:**
- The cert-alert job must connect using the Drizzle `db` instance (not `withTenant`) and use a DB role that has `BYPASSRLS` or `FORCE ROW LEVEL SECURITY` is not set for the admin role. Alternatively, set `app.tenant_id` to a special sentinel that the RLS policy recognizes as admin.
- The cleanest approach for this project: do NOT use `withTenant` for the cross-tenant scan. Use the raw Drizzle `db` (which the existing `databasePlugin` registers) directly with a query that joins `tenant_credentials` and `tenants`. The database role used for the app must have `BYPASSRLS` or the RLS policy must have a `USING (true)` exception for admin operations.
- Write an integration test: call the cert-alert scanner function without a tenant context and assert it returns rows for all seeded tenants.

**Detection:** Alert job logs "checked N tenants, 0 credentials found" — if you have any seeded tenants with credentials, zero is the wrong answer.

**Phase relevance:** Phase 1 of v1.1 (cert alerting). This must be verified before any other alerting logic is written.

---

### Pitfall 2: Duplicate Alert Firing — No Deduplication Per Threshold

**What goes wrong:** The cert-alert scheduler runs on a cron schedule (e.g., daily at 08:00). The 60/30/7 day thresholds are checked on each run. Without a deduplication record, every daily run that falls within the "60 day window" will fire the 60-day alert again — generating 60 duplicate alerts before the cert actually expires.

**Why it happens:** Alert logic is straightforward to write as "if daysUntilExpiry <= 60, send alert." The deduplication step (tracking which alerts have already been sent for which credential × threshold) is the missing second step that most implementations skip initially.

**Consequences:** Operator alert fatigue — identical emails/Slack messages every day for 60 days. Operators learn to ignore alerts, defeating the purpose entirely. The 7-day final warning becomes invisible in the noise.

**Prevention:**
- Add a `cert_alert_log` table (or a `last_alerted_at` + `last_alerted_threshold` JSONB column on `tenant_credentials.metadata`) to record which threshold was last fired for each credential.
- Alert logic: for each credential, determine the most urgent un-fired threshold (60, 30, 7 days). Fire only if `days_until_expiry <= threshold AND last_fired_threshold < threshold` (i.e., this specific threshold has not been fired yet).
- Reset the deduplication record when a new credential replaces the old one (platform + tenant combination gets a new credential row).
- The `metadata` JSONB column on `tenant_credentials` already exists — you can store `{ ..., alertsSent: { d60: true, d30: false, d7: false } }` without a schema migration, but a dedicated table is cleaner and auditable.

**Detection:** Check how many email/notification events are in your logs for the same `credential_id` with the same threshold. More than one per threshold = dedup missing.

**Phase relevance:** Phase 1 of v1.1 (cert alerting). Bake this in from the start — retrofitting dedup after complaints is embarrassing.

---

### Pitfall 3: Bulk Job Ignores RLS — Cross-Tenant Pass Mutation

**What goes wrong:** A bulk create/update/delete request comes in authenticated as Tenant A. The bulk handler iterates over a list of `{ externalId, studentData }` items and calls the underlying single-pass logic in a loop. If the single-pass logic uses `withTenant(db, tenantId, ...)` correctly, this is safe. But if a developer "optimizes" the bulk path by building a multi-row `INSERT ... VALUES (...)` or `UPDATE ... WHERE externalId IN (...)` without the `withTenant` wrapper, the per-transaction `set_config` is never called. The query runs without RLS and can mutate rows belonging to other tenants if `externalId` values collide across tenants.

**Why it happens:** Performance optimization instinct: "calling withTenant in a loop opens a transaction per item — let me batch the inserts." The optimization is correct in spirit but must be implemented as a single transaction with the `set_config` call at the top, not without it.

**Consequences:** Tenant A's bulk delete could void passes belonging to Tenant B if they share `externalId` values (which is legitimate — two schools can both have a student with externalId "12345"). This is a critical multi-tenant isolation failure.

**Prevention:**
- Any batch query must still use `withTenant(db, tenantId, ...)`. You can batch N inserts inside a single transaction, but the `set_config` must happen first.
- The existing unique index `idx_passes_tenant_external` on `(tenant_id, external_id)` is a safety net at the DB level, but it protects against insertion collisions, not against incorrect UPDATE/DELETE WHERE clauses that omit `tenant_id`.
- Code review rule: every query touching `passes`, `tenant_credentials`, `api_keys`, or `themes` must include an explicit `eq(table.tenantId, tenantId)` WHERE clause even inside `withTenant`, because RLS is a defense-in-depth measure, not the first line of defense.
- Integration test: call the bulk endpoint as Tenant A with an `externalId` that also exists for Tenant B. Verify Tenant B's record is unaffected.

**Detection:** Missing `eq(passes.tenantId, tenantId)` in a bulk query. Static analysis / code review catches this faster than tests.

**Phase relevance:** Phase 1 of v1.1 (bulk operations). Architectural constraint — must enforce before any bulk endpoint ships.

---

### Pitfall 4: Connection Pool Exhaustion Under Bulk Load

**What goes wrong:** The current pool is configured at `max: 10` connections. A bulk request for 500 passes that calls `withTenant` (which opens a transaction per item) in a tight `Promise.all(items.map(...))` will attempt to hold up to 500 concurrent transactions, immediately exhausting all 10 pool connections. Remaining concurrent requests queue against the pool and eventually timeout. Fastify's request timeout fires; the caller gets 503 errors. The in-flight transactions may leave orphaned locks.

**Why it happens:** `Promise.allSettled` / `Promise.all` with a large array and no concurrency control is the natural first implementation of "process all items." It works fine in unit tests against in-memory mocks but destroys the pool in staging.

**Consequences:** All in-flight API requests (not just the bulk one) fail for the duration of pool exhaustion. Other tenants' pass creation requests time out. Docker health check may fail causing a container restart.

**Prevention:**
- Process bulk items with bounded concurrency: a semaphore or a chunk-based approach (e.g., process 5 items at a time). Libraries: `p-limit` (install once, reuse everywhere in the bulk service).
- Design the bulk API as fire-and-forget: accept the batch, return a `jobId`, process asynchronously. This decouples the HTTP response from the processing time and avoids holding open HTTP connections.
- Add a per-bulk-request concurrency limit in the route handler (e.g., reject if a batch > 1000 items).
- Consider increasing `max` pool connections, but the right fix is bounded concurrency — more connections just shifts the problem to PostgreSQL's process limit.

**Detection:** `postgres.js` timeout errors, `ECONNRESET` from the db pool, or `Error: Connection pool exhausted` in logs during bulk operations.

**Phase relevance:** Phase 1 of v1.1 (bulk operations). Must decide on async job vs synchronous bounded concurrency before writing any bulk service code.

---

### Pitfall 5: Apple p12 Certificate Expiry Date: node-forge Returns a JavaScript Date (Not a String)

**What goes wrong:** `signingCert.validity.notAfter` in node-forge is a JavaScript `Date` object constructed by node-forge's internal `asn1.utcTimeToDate` parser. This `Date` is already UTC. However, when this date is stored in the `tenant_credentials.metadata` JSONB column (`metadata: { ..., expiresAt: certMeta.expiresAt }`) and then read back via Drizzle, the JSON serialization/deserialization converts it to an ISO string. When the cert-alert scanner reads `metadata.expiresAt`, it gets back a `string`, not a `Date`. Code that does `new Date(metadata.expiresAt) < someThreshold` works correctly, but code that uses `metadata.expiresAt < someThreshold` compares a string to a Date — which silently evaluates incorrectly in JavaScript.

**Why it happens:** JSONB round-trip through Drizzle returns a plain JS object. Dates inside JSONB are strings after the round-trip. The TypeScript type `AppleCredentialMeta.expiresAt: Date` is technically wrong after JSONB serialization — the runtime type is `string`. TypeScript does not catch this.

**Consequences:** The cert-alert scanner reads `expiresAt` expecting a `Date`, compares it directly (via `<` operator) to a computed Date threshold, and gets `NaN`/`false` because string-vs-Date comparison is not what the code expects. Every credential appears non-expiring. No alerts fire.

**Prevention:**
- In the cert-alert scanner, always coerce: `const expiresAt = new Date(credential.metadata.expiresAt as string)` before any date arithmetic.
- Fix the TypeScript type: `AppleCredentialMeta.expiresAt` should be typed as `string` (ISO 8601) in the metadata interface, since that is what comes back from JSONB. Use `Date` only within the validator function where it is a real `Date`.
- Add a unit test specifically for the scanner's date parsing: seed a `metadata.expiresAt` as a JSON string, run the scanner logic, assert the alert threshold is computed correctly.
- The existing `validateAppleP12` already returns `expiresAt` as a real `Date`. The bug only appears downstream when reading back from the database.

**Detection:** Cert-alert scanner returns 0 alerts for credentials that are clearly near expiry. Adding a `console.log(typeof metadata.expiresAt)` will show `"string"`, not `"object"`.

**Phase relevance:** Phase 1 of v1.1 (cert alerting). The existing upload path stores `expiresAt` correctly (node-forge Date → JSON string in JSONB). The scanner must parse it back.

---

### Pitfall 6: Google Service Account Keys Do Not Have a Fixed Expiry (But Org Policy Can Change This)

**What goes wrong:** A developer implementing cert-alert logic for Google credentials tries to replicate the Apple pattern: read `expiresAt` from metadata, compute days until expiry, alert at thresholds. But Google service account JSON keys have no `expiry_date` field in the JSON itself. By default they never expire. The Google Wallet credential validator (`validateGoogleServiceAccount`) extracts `clientEmail` and `projectId` but no expiry. The alert scanner then fails with a null/undefined `expiresAt` and either crashes or silently skips Google credentials.

**Why it happens:** Google introduced optional key expiry (via organization policy `constraints/iam.serviceAccountKeyExpiryHours`) in 2023, but this is an org-level setting, not present in the key JSON itself. The key JSON file contains no `expiry` field. Without org policy enforcement, keys never expire.

**Consequences:** Two failure modes: (1) the scanner crashes when trying to parse `undefined` as a date for Google credentials, breaking the alert run for all tenants; (2) the scanner skips Google credentials silently, missing the category entirely.

**Prevention:**
- Do NOT attempt to read `expiresAt` from Google credential metadata — it does not exist in the default case.
- For Google credentials, the alert strategy must be different: alert on **key age** (how long since the credential was uploaded/created), not expiry. A 90-day or 180-day key rotation reminder is a reasonable substitute.
- Store `createdAt` for Google credentials (the `tenant_credentials.createdAt` column already exists). The scanner can alert if `createdAt` is older than a configurable threshold (e.g., "this Google key is 180 days old — consider rotating").
- Document this distinction clearly in the alert message: Apple alerts say "certificate expires in N days," Google alerts say "service account key is N days old — rotate proactively."
- Confirm at credential upload time whether org policy expiry is set: the dry-run auth check (`auth.getAccessToken()`) only validates current access, not the key's configured expiry.

**Detection:** Scanner code that does `if (!metadata.expiresAt) return` silently skips Google — add an explicit test asserting Google credentials produce a rotation-age alert, not an expiry alert.

**Phase relevance:** Phase 1 of v1.1 (cert alerting). Must be designed upfront — the alerting model differs per platform.

---

## Moderate Pitfalls

---

### Pitfall 7: Bulk Job Result Reporting — Partial Failure Ambiguity

**What goes wrong:** A bulk create request for 200 passes results in 190 successes, 8 credential failures (Apple cert expired for one tenant — impossible if validated on upload, but possible if cert expired between upload and bulk job), and 2 duplicate external IDs. The API returns `HTTP 200` with a summary `{ succeeded: 190, failed: 10 }`. The caller (SIS) interprets `200` as success and moves on. The 10 failed passes are never retried and the affected students have no passes.

**Why it happens:** Bulk APIs with partial failure are genuinely hard to model. HTTP semantics don't have a "207 Multi-Status" standard for all frameworks (it's used in WebDAV). Developers default to 200 with a summary because it's simple, but callers need per-item result data to take action.

**Prevention:**
- Return per-item results in the response: `{ results: [{ externalId, status: 'success'|'failed', error?: { code, message } }] }`.
- Use HTTP 207 Multi-Status if the client can handle it, or a flat 200 with a `hasErrors: boolean` field that callers can check programmatically without parsing the full results array.
- The existing single-pass API already returns `apple_error` and `google_error` per pass — extend this pattern to the bulk response.
- If the job is async (fire-and-forget), the per-item results must be queryable via a status endpoint using the `jobId`.

**Phase relevance:** Phase 1 of v1.1 (bulk operations). API contract design decision before implementation.

---

### Pitfall 8: Bulk Update Triggers N APNs Push Calls Simultaneously

**What goes wrong:** The existing `updatePass` fires APNs push as fire-and-forget for each pass update. A bulk update of 300 passes for one tenant fires 300 simultaneous APNs connections from `@parse/node-apn`. The APNs Provider object maintained per-tenant in `apns.service.ts` was designed for occasional per-pass pushes, not 300 concurrent pushes. APNs rate limits the connection; some pushes time out silently; device updates are missed.

**Why it happens:** Fire-and-forget feels correct for single-pass updates (non-blocking, low volume). For bulk updates, the same pattern multiplies the side effect by the batch size.

**Consequences:** Silent push failures. Devices don't update. Students see stale data on their pass. No error is surfaced to the caller.

**Prevention:**
- Batch APNs pushes after bulk DB updates: collect all `passId`s that updated successfully, then queue a single APNs batch job rather than N individual push calls.
- `@parse/node-apn` supports sending to multiple tokens from one Provider connection — use this instead of calling `sendPassUpdatesToAllDevices` once per pass.
- Rate-limit APNs calls: APNs allows 300 concurrent streams per HTTP/2 connection. Do not exceed this.
- For bulk Google updates, `walletPatch` is also called fire-and-forget per pass — same problem applies. Consider a Google update queue that drains at a controlled rate.

**Phase relevance:** Phase 1 of v1.1 (bulk operations). The APNs push path must be redesigned for batch before bulk update ships.

---

### Pitfall 9: Bulk Create Race Condition on `externalId` Uniqueness

**What goes wrong:** Two bulk create requests from the same tenant arrive concurrently (e.g., a retry from the SIS). Both requests include `externalId: "STU-12345"`. The existing single-pass idempotency check (read → check existence → insert) is a check-then-act pattern — not atomic. Both requests read "not found," both proceed to insert, and one fails with a unique constraint violation on `idx_passes_tenant_external`. The error surfaces as an unhandled DB exception rather than the expected idempotency 200 response.

**Why it happens:** The existing single-pass flow works in practice because single-pass requests are rarely retried simultaneously. Bulk flows, especially with client-side retry logic after a timeout, make concurrent identical requests much more likely.

**Consequences:** The duplicate bulk request throws a 500 (unhandled Drizzle unique constraint error) rather than returning the existing pass record. SIS marks the entire batch as failed and retries the whole thing, causing further duplicates.

**Prevention:**
- Use `INSERT ... ON CONFLICT (tenant_id, external_id) DO NOTHING RETURNING *` (Drizzle: `.onConflictDoNothing()`) for bulk inserts instead of the check-then-insert pattern.
- After the insert, query any `externalId` values that were NOT returned (conflict = already exists) and build the idempotency response from the existing rows.
- This is already the correct pattern for bulk upserts — the single-pass check-then-insert is adequate for single-item requests but must not be used in the bulk path.

**Detection:** `UNIQUE_VIOLATION` errors in logs when running concurrent bulk create requests with overlapping `externalId` sets.

**Phase relevance:** Phase 1 of v1.1 (bulk operations). Use `onConflictDoNothing` from the start.

---

### Pitfall 10: node-forge CVE-2025-12816 — Upgrade Required Before Cert Parsing Expands

**What goes wrong:** node-forge versions <= 1.3.1 have a critical ASN.1 validation bypass vulnerability (CVE-2025-12816). An attacker who can supply a crafted p12 file (e.g., through the credential upload endpoint) may bypass signature verification in the `validateAppleP12` path. The cert parser would accept a malformed p12 as valid, store it, and later fail at signing time — or worse, accept a forged certificate identity.

**Why it happens:** The flaw is in `asn1.validate` — when optional ASN.1 elements fail validation, the parser does not advance correctly, causing subsequent elements to be validated against incorrect data. This desynchronizes the schema validator from the actual data, enabling semantic bypass.

**Consequences:** For this project: an adversary who can upload a credential (i.e., has admin access to the tenant credential endpoint) could bypass the certificate validation checks in `validateAppleP12` and store a malformed credential. The practical exploit surface is limited by the fact that credential upload requires existing authenticated admin access, but the vulnerability is rated critical.

**Prevention:**
- Upgrade node-forge to >= 1.3.2 (patch released). The v1.1 milestone is the correct time to do this, before bulk pass processing (which invokes the same signing paths for many passes) ships.
- After upgrading, run the full test suite against the certificate parsing paths. The fix changes validator behavior; ensure `validateAppleP12` still correctly rejects expired and malformed certs.

**Detection:** `npm audit` will flag `node-forge < 1.3.2` with GHSA-5gfm-wpxj-wjgq.

**Phase relevance:** Pre-work for v1.1. Upgrade before writing any new cert-parsing code.

---

## Minor Pitfalls

---

### Pitfall 11: Alert Email/Notification Not Associated with Specific Pass Type ID

**What goes wrong:** The cert-alert fires an email saying "A certificate is expiring in 30 days." The operator has 20 tenants, each with one or more Apple credentials. The alert does not include `tenantId`, `tenant.name`, `tenant.slug`, `passTypeId`, or `expiresAt`. The operator cannot tell which school's cert to renew.

**Prevention:**
- Include in every alert: tenant slug, tenant contact email, passTypeId (from `metadata.passTypeId`), commonName (from `metadata.commonName`), expiresAt (exact date, human-readable), and a link to the credential management page if one exists.
- Log the full alert payload (without encrypted credential data) so operators can audit which alerts fired.

**Phase relevance:** Phase 1 of v1.1 (cert alerting). Alert message design.

---

### Pitfall 12: Bulk Endpoint Request Timeout — HTTP Client Times Out Before Job Completes

**What goes wrong:** A bulk create of 500 passes takes 45 seconds (5 Apple signings + 5 Google API calls per batch of 5 = 10 external calls per chunk × 10 chunks = 100 external calls, ~4.5 seconds each at 450ms per pass). The SIS HTTP client has a 30-second timeout. The connection drops; the SIS retries; a second in-flight bulk job starts.

**Why it happens:** Synchronous bulk processing is inherently slow because each pass requires 2 external API calls (Apple signing is CPU + crypto; Google is an HTTP round-trip). There is no safe timeout value that accommodates large batches.

**Prevention:**
- Design bulk as async from the start: `POST /v1/passes/bulk` returns `{ jobId, status: 'queued' }` immediately (< 100ms). The client polls `GET /v1/passes/bulk/:jobId` for status.
- This eliminates the timeout problem and allows large batches without HTTP connection limits.
- If synchronous is required for v1.1 simplicity, cap bulk at 50 items and document the limit explicitly.

**Phase relevance:** Phase 1 of v1.1 (bulk operations). API design decision — async vs synchronous.

---

### Pitfall 13: Cert-Alert Cron Runs on Every Horizontal Instance

**What goes wrong:** The API is deployed as a Docker container. If horizontal scaling is ever used (multiple container instances), every instance runs its own cron scheduler. The cert-alert job fires simultaneously from all instances, sending N duplicate alerts (one per instance) for each expiring certificate.

**Why it happens:** In-process cron schedulers (e.g., `node-cron`, `fastify-cron`) are per-process. Without distributed locking, all processes fire independently.

**Prevention:**
- Use a database-backed distributed lock (a `SELECT ... FOR UPDATE SKIP LOCKED` advisory lock or a `cron_locks` table) to ensure only one instance runs the cert-alert job at a time.
- Alternatively, if the deployment is single-instance (one Docker container) for v1.1, document this constraint and add a note to the operations runbook: "Do not scale cert-alert instances without adding distributed locking."
- The deduplication record from Pitfall 2 provides a second layer of protection — even if two instances fire, they will both see the same alert-sent record after the first one commits.

**Phase relevance:** Phase 1 of v1.1 (cert alerting). Address if horizontal scaling is planned; document the constraint if not.

---

## Phase-Specific Warnings (v1.1)

| Phase Topic | Likely Pitfall | Mitigation |
|-------------|---------------|------------|
| Cert-alert cron job | RLS blocks cross-tenant query (zero rows returned) | Use db directly without withTenant; verify admin role bypasses RLS |
| Cert-alert thresholds | Duplicate alerts firing daily at each threshold | Deduplication record per credential × threshold in metadata or separate table |
| Apple expiresAt in metadata | JSONB round-trip converts Date to string; comparison fails silently | Always coerce `new Date(metadata.expiresAt)` before arithmetic |
| Google credential alerting | No expiry field in service account JSON — scanner crashes or skips silently | Alert on key age (createdAt) not expiry; separate alert message |
| Bulk create | Check-then-insert race condition on concurrent retries | Use `INSERT ON CONFLICT DO NOTHING`; read back existing rows for idempotency response |
| Bulk update | N simultaneous APNs pushes overwhelm connection; Google walletPatch flood | Collect pass IDs, batch push after all DB updates complete |
| Bulk async processing | Promise.all without concurrency control exhausts pool (max: 10) | Use p-limit or chunk processing; consider async job model |
| Bulk endpoint timeout | 500-item synchronous bulk takes > 30s; SIS retries and duplicates | Async job pattern (return jobId, poll for status) or hard cap at 50 items |
| node-forge CVE | CVE-2025-12816 affects cert parsing in versions <= 1.3.1 | Upgrade to >= 1.3.2 before v1.1 cert code ships |
| Horizontal deployment | Per-process cron fires cert alerts from every container instance | Distributed lock (db advisory lock) or single-instance constraint |
| Bulk tenant isolation | Batch query without withTenant bypasses RLS; cross-tenant mutation | Every batch query must include eq(table.tenantId, tenantId) and withTenant wrapper |

---

## Sources

- Project source code: `src/plugins/database.ts` — `withTenant` with `set_config('app.tenant_id', ..., TRUE)` (is_local=TRUE, transaction-scoped) — HIGH confidence
- Project source code: `src/db/schema.ts` — RLS-protected tables, unique indexes, JSONB metadata column — HIGH confidence
- Project source code: `src/services/credential.service.ts` — `AppleCredentialMeta.expiresAt: Date` stored as JSONB — HIGH confidence
- Project source code: `src/lib/validators/apple-certificate.ts` — node-forge `validity.notAfter` extraction — HIGH confidence
- Project source code: `src/services/pass.service.ts` — fire-and-forget APNs/Google per pass; `withTenant` wrapper pattern — HIGH confidence
- GitHub Advisory Database: [GHSA-5gfm-wpxj-wjgq (CVE-2025-12816)](https://github.com/advisories/GHSA-5gfm-wpxj-wjgq) — node-forge ASN.1 bypass, fixed in 1.3.2 — HIGH confidence
- Google Cloud IAM Docs: [Create and delete service account keys](https://docs.cloud.google.com/iam/docs/keys-create-delete) — keys do not expire by default — HIGH confidence
- Google Cloud Blog: [Introducing time-bound key authentication for service accounts](https://cloud.google.com/blog/products/identity-security/introducing-time-bound-key-authentication-for-service-accounts) — org policy optional expiry — MEDIUM confidence
- [PostgreSQL RLS footguns — Bytebase](https://www.bytebase.com/blog/postgres-row-level-security-footguns/) — superuser bypass, is_local vs session scope — MEDIUM confidence
- [Alert deduplication — OneUptime](https://oneuptime.com/blog/post/2026-01-30-alert-deduplication/view) — threshold-based dedup patterns — MEDIUM confidence
- node-forge npm: [https://www.npmjs.com/package/node-forge](https://www.npmjs.com/package/node-forge) — `validity.notAfter` is a JavaScript Date — HIGH confidence (confirmed via code review of existing implementation)
