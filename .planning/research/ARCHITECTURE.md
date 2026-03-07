# Architecture Patterns

**Domain:** Multi-tenant wallet pass generation — v1.1 bulk operations + cert expiration alerting
**Researched:** 2026-03-07
**Scope:** Integration architecture for new components into the existing v1.0 Fastify 5 / PostgreSQL / Drizzle API

---

## Context: What v1.0 Already Provides

The existing codebase is well-structured. Before designing new components, note what already exists and must be preserved:

| Existing component | Location | v1.1 impact |
|---|---|---|
| `pass.service.ts` — `createPass`, `updatePass`, `voidPass` | `src/services/pass.service.ts` | Bulk ops delegate to these unchanged |
| `credential.service.ts` — `getCredentialStatus`, upload, activate | `src/services/credential.service.ts` | Cert alerting reads `metadata.expiresAt` from here |
| `withTenant(db, tenantId, cb)` — RLS context | `src/plugins/database.ts` | All bulk DB writes must use this |
| `decryptFromDb(record)` — AES-256-GCM decrypt | `src/lib/encryption.ts` | Not used by cert alerting (metadata.expiresAt is unencrypted) |
| `logCleanupPlugin` — node-cron pattern | `src/plugins/log-cleanup.ts` | Template for cert-check scheduler |
| `tenantAuth` plugin — API key → tenantId | `src/plugins/tenant-auth.ts` | Bulk routes use same auth |
| `adminAuthPlugin` — platform admin key | `src/plugins/admin-auth.ts` | Cert alerting scheduler uses server-internal db access |
| RLS via `set_config('app.tenant_id', ...)` | `withTenant` wrapper | Bulk ops must set tenant context per-item |

**Key constraint from the code:** `apple` credential `metadata.expiresAt` is stored as a plain Date in the JSONB `metadata` column (see `credential.service.ts` line 84–88). It is NOT encrypted. The cert alerting scheduler can query it directly without decryption.

---

## Recommended Architecture for v1.1

### Overview

```
                    SIS (caller)
                        |
              POST /v1/passes/bulk
              PATCH /v1/passes/bulk
              DELETE /v1/passes/bulk
                        |
              [Bulk Route Handler]        (new: src/routes/v1/passes-bulk.ts)
              tenantAuth + input validate
                        |
              [Bulk Service]              (new: src/services/bulk.service.ts)
              splits items, calls pass.service per item,
              accumulates results
                        |
              [pass.service.ts]           (existing, unchanged)
              createPass / updatePass / voidPass
                        |
              [PostgreSQL / RLS]          (existing, unchanged)


                  [Cert Alerting Scheduler]   (new: src/plugins/cert-alert.ts)
                  node-cron daily at 04:00
                        |
                  SELECT all active Apple credentials
                  WHERE metadata->>'expiresAt' is within threshold
                        |
                  [Alert Delivery]            (new: src/services/cert-alert.service.ts)
                  POST to CERT_ALERT_WEBHOOK_URL (configurable)
                  with tenant info + cert metadata
```

### Component Boundaries

| Component | Responsibility | Communicates With |
|---|---|---|
| `passes-bulk.ts` (new route) | Accept bulk array, validate schema, call bulk.service, return summary response | `bulk.service.ts`, `tenantAuth` plugin |
| `bulk.service.ts` (new service) | Iterate items sequentially or with bounded concurrency; call existing `createPass` / `updatePass` / `voidPass`; accumulate per-item success/error into result array | `pass.service.ts` (existing) |
| `cert-alert.ts` (new plugin) | node-cron scheduler, registered in `app.ts`; fires daily; queries credentials; calls cert-alert.service | `cert-alert.service.ts`, `fastify.db`, `fastify.config` |
| `cert-alert.service.ts` (new service) | Given a list of expiring credentials (with tenant context), send alert notification (webhook POST or console.warn fallback); idempotent per run | External webhook URL or log output |

### Data Flow

#### Bulk Create Flow

```
POST /v1/passes/bulk
Body: { passes: [ { theme_id, external_id, student, ...images }, ... ] }
Max items: 500 (recommended limit — enforce at schema level)

1. Bulk route handler validates array shape with Fastify JSON Schema
2. bulk.service receives array + tenantId + config
3. For each item in array:
   a. Call createPass(db, config, item, tenantId) — existing function
   b. Capture result (success) or caught error (failure)
   c. Append to results array: { external_id, status: 'ok'|'error', ... }
4. Return 200 with:
   {
     total: N,
     succeeded: M,
     failed: K,
     results: [ { external_id, status, id?, apple_pass_url?, google_save_url?, error? }, ... ]
   }

Concurrency model: process items with bounded parallelism (e.g., p-limit at 5)
because each item calls both apple.signer and google.signer (external I/O).
Sequential is safer for initial implementation — revisit if throughput is needed.
```

#### Bulk Update Flow

```
PATCH /v1/passes/bulk
Body: { passes: [ { id, student }, ... ] }
Same pattern: call updatePass per item, accumulate results.
Note: updatePass already fires APNs and Google walletPatch fire-and-forget internally.
Bulk caller does not change this — fire-and-forget side effects remain per-item.
```

#### Bulk Delete (Void) Flow

```
DELETE /v1/passes/bulk
Body: { ids: [ uuid, ... ] }
Call voidPass per item. voidPass is idempotent (already-voided returns early).
```

#### Cert Expiration Check Flow

```
Daily at 04:00 (node-cron, same pattern as log-cleanup plugin):

1. Query tenant_credentials WHERE:
   - platform = 'apple'
   - status = 'active'
   - (metadata->>'expiresAt')::timestamptz <= NOW() + INTERVAL '60 days'

   Use raw SQL or Drizzle sql`` tag — Drizzle does not have native JSONB path operators.

2. For each matching credential row:
   - Compute days_until_expiry = floor((expiresAt - now) / 86400000)
   - Determine threshold bucket: 60, 30, or 7 days
   - Only alert if days_until_expiry is within the CURRENT threshold window
     (to avoid alerting every day once past 60-day mark)
     Strategy: alert when days_until_expiry crosses INTO a threshold window
     Implementation: alert when days_until_expiry <= threshold AND > previous_threshold
     Thresholds (descending): 60, 30, 7
     So: alert at [54–60], [24–30], [0–7] — or simpler: alert on any day within window

3. Send alert via webhook POST to CERT_ALERT_WEBHOOK_URL
   Payload: { tenant_id, tenant_name, credential_id, platform: 'apple',
              expires_at, days_until_expiry, common_name, pass_type_id }

4. If CERT_ALERT_WEBHOOK_URL is not configured, fall back to fastify.log.warn

5. No alert state stored in DB (stateless approach)
   Consequence: alerting fires every day the cron runs while cert is in window
   Recommendation: accept this — admins get daily reminders, not a bad property
   Alternative (if alert fatigue is a concern): add an alert_sent_at column —
   but adds schema complexity for v1.1; defer until proven needed
```

### RLS Interaction for Bulk Operations

The `withTenant` wrapper sets `app.tenant_id` per transaction, activating PostgreSQL RLS policies. In bulk operations:

- Each call to `createPass` / `updatePass` / `voidPass` already calls `withTenant` internally.
- The bulk service does NOT need a wrapping transaction — individual per-item transactions are correct.
- Do NOT wrap all items in a single transaction: a failure on item 50 must not roll back items 1–49.
- The bulk route receives `tenantId` from `request.tenantId` (set by `tenantAuth`). Pass it to each per-item call.

### Credential Metadata Access for Cert Alerting

The cert alerting scheduler accesses credentials WITHOUT going through `withTenant` because:
1. It is a system-level operation running outside any HTTP request.
2. It needs to scan ALL tenants, not a single tenant.
3. The `tenant_credentials.metadata` column is unencrypted JSONB — `expiresAt` is stored in plain text.
4. The `encryptedData` column is never touched by the alerter.

This means the scheduler uses `fastify.db` directly (not `withTenant`), querying across all tenants. This is consistent with how `logCleanupPlugin` accesses `deviceLogs` directly without tenant scoping.

```
// Alerter query pattern (Drizzle + raw sql for JSONB path):
const expiringCreds = await fastify.db
  .select({ ...credFields, tenantName: tenants.name, tenantEmail: tenants.contactEmail })
  .from(tenantCredentials)
  .innerJoin(tenants, eq(tenantCredentials.tenantId, tenants.id))
  .where(and(
    eq(tenantCredentials.platform, 'apple'),
    eq(tenantCredentials.status, 'active'),
    sql`(metadata->>'expiresAt')::timestamptz <= now() + interval '60 days'`,
  ));
```

**Google credentials have no expiration date** — Google service account keys do not expire unless manually revoked. Cert alerting is Apple-only in v1.1.

---

## New Components: File Locations

```
src/
  routes/
    v1/
      passes-bulk.ts           (new) — bulk route handler plugin
  services/
    bulk.service.ts            (new) — per-item orchestration
    cert-alert.service.ts      (new) — alert delivery (webhook / log)
  plugins/
    cert-alert.ts              (new) — node-cron scheduler plugin
```

**Modified files:**
```
src/app.ts                     — register certAlertPlugin (one line)
src/config.ts                  — add CERT_ALERT_WEBHOOK_URL (optional env var)
src/routes/v1/passes-bulk.ts   — register in app.ts alongside passRoutesPlugin
```

**Untouched files:**
```
src/services/pass.service.ts   — no changes needed
src/services/credential.service.ts  — no changes needed
src/lib/signers/apple.signer.ts     — no changes needed
src/lib/signers/google.signer.ts    — no changes needed
src/plugins/database.ts        — no changes needed
src/db/schema.ts               — no schema changes needed for v1.1
```

---

## Patterns to Follow

### Pattern 1: Reuse Existing Service Functions Unchanged

**What:** Bulk operations are thin orchestration wrappers around `createPass`, `updatePass`, `voidPass` — not reimplementations.
**Why:** The existing functions handle idempotency checks, credential loading, decryption, signer calls, APNs push, and DB writes. Rewriting this logic in a bulk context introduces divergence and bugs.
**Implementation:** `bulk.service.ts` iterates items and calls the existing functions with try/catch per item.

```typescript
// Correct pattern
for (const item of items) {
  try {
    const result = await createPass(db, config, item, tenantId);
    results.push({ external_id: item.externalId, status: 'ok', ...result });
  } catch (err) {
    results.push({ external_id: item.externalId, status: 'error', error: extractError(err) });
  }
}
```

### Pattern 2: Cert Alerter as a Fastify Plugin (node-cron)

**What:** Follow the `logCleanupPlugin` pattern exactly — a `fastify-plugin` wrapping a `node-cron` task, registered in `app.ts`, with `onClose` hook to stop the task.
**Why:** Consistent with the existing codebase. The plugin gets `fastify.db` and `fastify.config` injected by Fastify's DI, avoiding global state.

```typescript
// Pattern from log-cleanup.ts — replicate for cert-alert
const task = cron.schedule('0 4 * * *', async () => {
  await checkCertExpiration(fastify.db, fastify.config, fastify.log);
});
fastify.addHook('onClose', async () => task.stop());
```

### Pattern 3: Stateless Alert Delivery

**What:** The cert alerter does not store alert state in the database. It re-evaluates every run.
**Why:** Simpler schema, no migration needed. The consequence (daily alerts while in threshold window) is acceptable — cert renewal is urgent and reminders help.
**Implementation:** If alert fatigue becomes a problem, add `last_alerted_at` to `tenant_credentials.metadata` JSONB in a later iteration. Do not over-engineer for v1.1.

### Pattern 4: Per-Item Error Isolation in Bulk

**What:** Each item in a bulk request is processed independently. One item failing does NOT abort the batch.
**Why:** A school may send 500 student records at school year start. If student #47 has a malformed birthdate, the other 499 must still process.
**HTTP response:** Always 200 (or 207 Multi-Status) with a results array. Use the `status` field per item to communicate success vs error.

### Pattern 5: Bulk Input Size Limit at Schema Level

**What:** Enforce a maximum array length in the Fastify JSON Schema (`maxItems: 500`).
**Why:** Prevents memory exhaustion and unbounded request times. 500 passes × ~2 seconds each = ~16 minutes at pure sequential. With concurrency of 5, ~2 minutes. Set the limit based on acceptable timeout.
**Implementation:** Set `maxItems` in the AJV schema — Fastify rejects over-limit requests before the handler runs.

---

## Anti-Patterns to Avoid

### Anti-Pattern 1: Single Transaction Wrapping the Entire Bulk Batch

**What:** Wrapping all items in one DB transaction for "atomicity."
**Why bad:** A failure at item 400 rolls back 399 successful pass creations. The caller has no way to know which succeeded. Pass signing involves external I/O (Google Wallet API, pkpass crypto) that cannot be transactional anyway.
**Instead:** Per-item try/catch, accumulate results, return summary.

### Anti-Pattern 2: Decrypting Credentials Inside the Cert Alerter

**What:** Decrypting Apple p12 to extract the expiry date during the cert-check cron.
**Why bad:** Expiry date is already stored in `metadata.expiresAt` (unencrypted JSONB). Decryption is unnecessarily expensive and exposes plaintext credentials for a read-only check.
**Instead:** Read `metadata->>'expiresAt'` directly via JSONB path operator in SQL.

### Anti-Pattern 3: Implementing a Custom Job Queue

**What:** Adding Redis, BullMQ, or a separate worker process for bulk pass processing.
**Why bad:** Adds significant operational complexity (Redis deployment, worker lifecycle, job visibility). Bulk batches of up to 500 items process in under 2 minutes even sequentially — this does not require a queue.
**Instead:** Process synchronously in the HTTP request (with a long enough timeout) or use bounded concurrency with `p-limit`. Return a complete result in the response. If async becomes necessary (e.g., 10,000-item batches), revisit with a job status polling pattern in v1.2.

### Anti-Pattern 4: Re-implementing Pass Generation Logic in bulk.service.ts

**What:** Copying credential loading, decryption, theme resolution, or signer invocation into bulk.service.ts.
**Why bad:** Creates two code paths for the same logic. Bugs fixed in `pass.service.ts` won't be fixed in the bulk path.
**Instead:** `bulk.service.ts` calls `createPass`, `updatePass`, `voidPass` from `pass.service.ts` directly.

### Anti-Pattern 5: Alerting on Google Credentials

**What:** Adding expiration monitoring for Google service account credentials.
**Why bad:** Google service account keys do not have expiration dates by default. There is no `expiresAt` field in the stored metadata (`GoogleCredentialMeta` has only `clientEmail` and `projectId`). Alerting would require API calls to Google Cloud IAM, which is out of scope.
**Instead:** Apple-only cert alerting in v1.1. Document Google key rotation as an operational procedure.

---

## Build Order for Phases

Dependencies flow strictly from bulk → cert alerting. Neither depends on the other.

```
Phase 1: Bulk Pass Operations
  Why first: Higher SIS value, more test surface, no new infra needed.
  Dependencies: pass.service.ts (existing) — must remain unchanged.
  New files: passes-bulk.ts, bulk.service.ts
  Modified: app.ts (register route)

  Sub-order within Phase 1:
    1a. bulk.service.ts — core iteration + error isolation logic
        Test: unit tests with mocked pass.service functions
    1b. passes-bulk.ts route — schema validation + HTTP wiring
        Test: integration tests (existing pass.service.test.ts patterns)
    1c. App registration + end-to-end test

Phase 2: Certificate Expiration Alerting
  Why second: Simpler — read-only query + webhook delivery. No DB writes.
  Dependencies: Phase 1 not required (independent), but Phase 1 completes v1.1 first.
  New files: cert-alert.service.ts, cert-alert.ts plugin
  Modified: app.ts (register plugin), config.ts (add CERT_ALERT_WEBHOOK_URL env var)

  Sub-order within Phase 2:
    2a. cert-alert.service.ts — query + threshold logic + webhook delivery
        Test: unit tests with mock db rows, verify threshold math
    2b. cert-alert.ts plugin — node-cron wrapper
        Test: integration test triggering the check function directly
    2c. Config extension + app registration
```

**Why this order (not reversed):**
- Bulk ops deliver user-visible API capability. Cert alerting is operational tooling.
- Bulk ops have more test surface requiring more iteration.
- The cert alerter is self-contained and can be added in a single focused session.

---

## Scalability Considerations

| Concern | Current scale (v1.0) | v1.1 change | Future consideration |
|---|---|---|---|
| Bulk throughput | N/A | 500 items × ~2s = ~16min sequential; ~2min at concurrency 5 | If schools send 5000+ records, add async job + polling endpoint (v1.2) |
| Cert alerter load | N/A | Daily query across all tenants — negligible | Fine for hundreds of tenants; add pagination if > 10k tenants |
| Memory per bulk req | N/A | 500 pass results in memory — ~50KB max | No concern at this scale |
| DB connection pressure | 10-connection pool | Bulk sequential uses 1 connection at a time; concurrency 5 uses 5 | Pool size 10 handles concurrency 5 with headroom |
| JSONB query for cert dates | N/A | Single table scan on tenant_credentials — fast | Add index on `(platform, status, (metadata->>'expiresAt')::timestamptz)` if needed |

---

## Sources

- Existing codebase (HIGH confidence — read directly):
  - `src/services/pass.service.ts` — createPass, updatePass, voidPass signatures and internal flow
  - `src/services/credential.service.ts` — AppleCredentialMeta type with expiresAt field
  - `src/plugins/log-cleanup.ts` — node-cron plugin pattern to replicate
  - `src/plugins/database.ts` — withTenant wrapper, RLS mechanism
  - `src/lib/encryption.ts` — decryptFromDb, confirms expiresAt NOT encrypted
  - `src/db/schema.ts` — tenantCredentials table structure, metadata JSONB column
  - `src/app.ts` — plugin registration sequence
  - `package.json` — node-cron already a dependency (no new packages needed for scheduler)
- PostgreSQL JSONB path operators: standard SQL feature, HIGH confidence
- node-cron v4 API: already in use in log-cleanup.ts, HIGH confidence
