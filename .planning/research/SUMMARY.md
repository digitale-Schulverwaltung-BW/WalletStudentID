# Project Research Summary

**Project:** WalletStudentID
**Domain:** Multi-tenant Apple/Google Wallet pass generation API — v1.1 milestone (bulk operations + cert expiration alerting)
**Researched:** 2026-03-07
**Confidence:** HIGH (stack/pitfalls code-verified; features/architecture HIGH-MEDIUM)

## Executive Summary

WalletStudentID v1.1 extends a well-built Fastify 5 / PostgreSQL / Drizzle API with two independent capabilities: bulk pass operations for semester-scale SIS onboarding, and Apple p12 certificate expiration alerting. Both features integrate cleanly into the existing architecture without requiring new infrastructure beyond two net-new npm packages. The bulk operations path is thin orchestration layered on top of the already-validated `pass.service.ts` — no new signing logic, and no new database schema for basic functionality. The cert alerting path is even simpler: a node-cron scheduler (already installed) querying an already-populated `metadata.expiresAt` JSONB field and delivering outbound alerts via nodemailer.

The recommended approach keeps the stack minimal. pg-boss provides the job queue using PostgreSQL SKIP LOCKED — no Redis, no separate worker process, no new infrastructure. nodemailer handles SMTP delivery with no vendor lock-in. All other v1.1 needs — scheduling (node-cron 4.2.1), cert parsing (node-forge 1.3.3), Google auth — are already installed in the project. The architecture research is unusually strong because it was performed directly against the existing codebase, so component boundaries, file locations, and integration points are concrete rather than speculative. The four new files and three modified files are identified by name.

The two most dangerous failure modes are both silent: the cert-alert cron returning zero rows because PostgreSQL RLS blocks the cross-tenant query (no error, just no alerts), and duplicate alerts firing every day without threshold deduplication state. Both must be addressed from day one, not retrofitted. An additional prerequisite is upgrading node-forge to >= 1.3.2 to patch CVE-2025-12816 before any new cert-parsing code ships. Beyond those pre-conditions, both phases have clear, well-understood implementation paths with low uncertainty.

## Key Findings

### Recommended Stack

See `.planning/research/STACK.md` for full alternatives considered and installation commands.

The v1.0 stack is validated and unchanged. V1.1 adds exactly two net-new production dependencies: `pg-boss@^10` (PostgreSQL-native job queue) and `nodemailer@^8` (SMTP delivery). All other v1.1 needs are already installed. Redis, BullMQ, and separate worker processes are explicitly excluded because the load profile (hundreds of passes per batch, daily cert checks) does not justify the operational cost.

**Core technologies:**
- **pg-boss@^10:** job queue — PostgreSQL SKIP LOCKED, exactly-once delivery, no new infra; reuses existing DATABASE_URL
- **nodemailer@^8:** alert email delivery — SMTP-agnostic, works with any provider, avoids vendor lock-in
- **node-cron (existing, 4.2.1):** daily cert check scheduler — already installed; replicate the `logCleanupPlugin` pattern exactly
- **node-forge (existing, 1.3.3):** Apple p12 cert expiry extraction — `cert.validity.notAfter` is a JS Date; JSONB round-trip converts it to a string (see Pitfall 3 below)
- **passkit-generator (existing, 3.5.7):** Apple .pkpass generation — bulk path calls this via existing `pass.service.ts` unchanged

**Version note:** pg-boss v12 (latest, 12.14.0) requires Node >= 22.12.0. Pin to `^10` until the Docker base image Node patch version is confirmed. The API is identical between v10 and v12 for queue/worker/fetch patterns.

### Expected Features

See `.planning/research/FEATURES.md` for full feature map, complexity ratings, and the MVP priority order.

**Must have (table stakes):**
- `POST /v1/passes/bulk` returning `202 Accepted` + jobId immediately — SIS expects a non-blocking response for large batches
- `GET /v1/jobs/:jobId` with per-item status array and summary counts — makes the 202 actionable; required for SIS error handling
- Per-item partial success (non-transactional) — a bad student record must not abort 499 others
- Input validation before enqueue — catch schema errors synchronously, return 422 immediately
- Idempotency-Key header support — SIS will retry on timeout; must not double-create passes
- Tenant isolation on job records — job status only accessible by the creating tenant
- Apple p12 cert alerting at 60/30/7-day thresholds — silent cert expiry is an operational catastrophe for a school
- Alert deduplication per threshold per credential — prevents 60 identical alert emails over the warning window

**Should have (differentiators):**
- Bulk update `PATCH /v1/passes/bulk` — semester data refresh and yearly validity extension use cases
- Bulk delete `DELETE /v1/passes/bulk` — end-of-year cohort cleanup
- Summary statistics in status response (`{ total, succeeded, failed, pending }`)
- Per-item `retryable` flag in failure response — helps SIS triage permanent vs transient failures
- `GET /v1/credentials/status` endpoint — ops visibility into cert expiry dates across all tenants

**Defer to v1.2+:**
- Webhook alert channel (per-tenant configurable) — build email first; webhook adds config complexity
- Google service account key age alerting — policy-based; no built-in expiry field in service account JSON; deferred
- Automatic server-side item retry — expose `retryable` flag; let SIS resubmit a follow-up batch
- Streaming/SSE job progress — polling every 2-5 seconds is sufficient
- Daily re-send alerts during the 7-day critical window

### Architecture Approach

See `.planning/research/ARCHITECTURE.md` for full component diagrams, data flow sequences, and file-level mapping.

The v1.1 architecture adds four new files and modifies three existing ones. All new code lives in identified extension points that follow existing codebase patterns. Bulk operations delegate entirely to existing `pass.service.ts` functions — no new signing logic, no credential handling. The cert alerter queries `tenant_credentials` directly via Drizzle + raw `sql` tag for JSONB path operators, bypassing `withTenant()` to scan all tenants as a system operation (the same approach used by `logCleanupPlugin`).

**Major components:**
1. `src/services/bulk.service.ts` (new) — iterates items with bounded concurrency via p-limit, calls `createPass`/`updatePass`/`voidPass` per item, accumulates per-item results with try/catch isolation; never wraps the whole batch in a single transaction
2. `src/routes/v1/passes-bulk.ts` (new) — validates schema (maxItems: 500 at AJV level), enqueues job via pg-boss, returns 202 + jobId; delegates status polling to a companion endpoint
3. `src/plugins/cert-alert.ts` (new) — node-cron at 04:00 UTC daily following `logCleanupPlugin` template exactly; gets `fastify.db` and `fastify.config` injected; registers `onClose` hook to stop the task
4. `src/services/cert-alert.service.ts` (new) — evaluates threshold windows against deduplication state, sends SMTP via nodemailer, falls back to `fastify.log.warn` if SMTP is not configured

**Untouched:** `pass.service.ts`, `apple.signer.ts`, `google.signer.ts`, `database.ts`, `schema.ts`.

### Critical Pitfalls

See `.planning/research/PITFALLS.md` for all 13 pitfalls with detection strategies and phase-specific warnings.

1. **RLS blocks the cross-tenant cert-alert query (Critical)** — `withTenant()` sets `app.tenant_id` which activates RLS on `tenant_credentials`. A cross-tenant cron job that uses `withTenant()` or omits the context gets zero rows silently — not an error. Fix: use `fastify.db` directly without `withTenant()`, relying on the database role having BYPASSRLS or the admin role exemption. Write an integration test that seeds multiple tenants and asserts non-zero rows returned.

2. **Duplicate alert firing without deduplication (Critical)** — without tracking which threshold has already fired per credential, every daily cron run that finds a cert inside the 60-day window generates a fresh alert. Result: 60 identical emails, operators tune them out, the 7-day critical alert disappears in the noise. Fix: store `alertsSent: { d60, d30, d7 }` in `tenant_credentials.metadata` JSONB (no migration needed) or a dedicated `cert_alert_log` table from day one.

3. **`metadata.expiresAt` is a string after JSONB round-trip (Critical)** — `AppleCredentialMeta.expiresAt` is typed as `Date` but PostgreSQL JSONB serialization converts it to an ISO string on read-back. String-vs-Date comparison with `<` silently evaluates to the wrong result; every credential appears non-expiring, no alerts fire. Fix: always coerce with `new Date(credential.metadata.expiresAt as string)` before any date arithmetic in the cert-alert scanner.

4. **Connection pool exhaustion under bulk load (Critical)** — `Promise.all` across 500 items destroys the max:10 pool; other tenants' requests time out. Fix: use `p-limit` with concurrency 5 in `bulk.service.ts`. The async job model (202 + poll) also eliminates HTTP client timeout failures at large batch sizes.

5. **node-forge CVE-2025-12816 (Pre-work)** — versions <= 1.3.1 have an ASN.1 validation bypass in the Apple p12 parsing path. Upgrade to >= 1.3.2 before writing any new cert-parsing code. Run the existing test suite against certificate parsing after upgrading.

## Implications for Roadmap

Both phases are independent from a code standpoint. The ordering below prioritizes user-visible value and iteration cost.

### Phase 1: Bulk Pass Operations

**Rationale:** Highest SIS value — unblocks the semester onboarding use case that requires creating hundreds of student passes at once. Reuses existing `pass.service.ts` entirely with no new signing logic. More test surface than cert alerting, so it front-loads the uncertainty. pg-boss is the only new infrastructure and it runs on the existing PostgreSQL database.

**Delivers:** `POST /v1/passes/bulk` (async, 202 + jobId), `GET /v1/jobs/:jobId` (per-item results with summary), `PATCH /v1/passes/bulk`, `DELETE /v1/passes/bulk`. Full async job lifecycle via pg-boss.

**Addresses:** All bulk operation table stakes from FEATURES.md — partial success, idempotency via Idempotency-Key header, tenant isolation on job records, per-item error codes, summary statistics.

**Avoids:**
- Pool exhaustion (Pitfall 4): bounded concurrency via p-limit from the start
- Cross-tenant mutation (Pitfall 3 in PITFALLS.md): `withTenant()` per item, explicit `eq(table.tenantId, tenantId)` in all batch queries
- ExternalId race condition (Pitfall 9 in PITFALLS.md): `INSERT ON CONFLICT DO NOTHING` pattern throughout bulk create
- HTTP timeout failures (Pitfall 12 in PITFALLS.md): async job model decouples HTTP response from processing time
- APNs flood on bulk update (Pitfall 8 in PITFALLS.md): collect all successful passIds, batch push after all DB writes complete

**Research flag:** Standard patterns — well-documented async job + polling approach; `pass.service.ts` integration is code-verified against the existing codebase. No additional research phase needed.

### Phase 2: Certificate Expiration Alerting

**Rationale:** Operationally critical — silent Apple p12 cert expiry breaks pass signing for an entire school with no warning. Simpler than bulk ops (read-only DB query + outbound delivery, no DB writes to pass records). Self-contained; can be built in a single focused session after Phase 1 is complete. The `logCleanupPlugin` provides an exact template to follow.

**Delivers:** Daily cron cert-alert scheduler, SMTP email alerts at 60/30/7-day thresholds with deduplication, alert deduplication state in `tenant_credentials.metadata`, `GET /v1/credentials/status` endpoint for ops visibility, nodemailer configuration via SMTP env vars.

**Addresses:** All cert alerting table stakes from FEATURES.md — per-tenant scoping, threshold deduplication, expired-while-offline catch, outbound email channel.

**Avoids:**
- RLS zero-row trap (Pitfall 1 in PITFALLS.md): use `fastify.db` directly, integration test with multi-tenant seed
- Duplicate alerts (Pitfall 2 in PITFALLS.md): deduplication record in metadata JSONB from day one
- String/Date comparison failure (Pitfall 5 in PITFALLS.md): `new Date(metadata.expiresAt)` coercion in the scanner
- Google credential crash (Pitfall 6 in PITFALLS.md): Apple-only alerting in v1.1; Google key age alerting deferred to v1.2
- Multi-instance duplicate sends (Pitfall 13 in PITFALLS.md): document single-instance constraint for v1.1; add distributed DB advisory lock if horizontal scaling is needed

**Uses:** node-cron (existing), node-forge (existing), nodemailer (net-new), `logCleanupPlugin` as exact template.

**Research flag:** JSONB `expiresAt` coercion and RLS bypass pattern are code-verified against the existing implementation. nodemailer integration is straightforward. No additional research phase needed.

### Pre-work (before Phase 1)

- Upgrade node-forge to >= 1.3.2 (CVE-2025-12816 patch); run existing test suite
- `npm install pg-boss@^10`
- `npm install nodemailer && npm install -D @types/nodemailer`
- Add SMTP env vars to `src/config.ts` and `.env.example`

### Phase Ordering Rationale

- Bulk ops first: higher user-visible impact, more test surface, higher iteration cost — front-load it
- Cert alerting second: operationally critical but simpler and self-contained; the scheduler plugin can be added in a single focused session
- The two phases are technically independent — either could be built in either order — but the priority order above maximizes SIS integration value delivered first
- Pre-work is short (one upgrade, two installs, one config change) and should not be a separate phase; do it at the start of Phase 1

### Research Flags

Phases with well-documented patterns (no research-phase needed):
- **Phase 1 (Bulk ops):** Architecture is code-verified against the existing codebase. `pass.service.ts` integration patterns are confirmed. pg-boss API is stable with clear documentation. Implementation path is fully specified.
- **Phase 2 (Cert alerting):** node-cron/logCleanupPlugin template is exact. JSONB query patterns are confirmed. nodemailer is a low-complexity integration. Threshold and deduplication logic is well-defined.

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | All v1.0 libs code-verified in package.json. pg-boss and nodemailer versions confirmed on npm 2026-03-07. One uncertainty: pg-boss v10 vs v12 Node version requirement — mitigated by pinning ^10 until Dockerfile is confirmed. |
| Features | HIGH (bulk) / MEDIUM (cert alerting) | Bulk op patterns (202 + poll + per-item) have strong multi-source agreement from 2026 sources. Cert alerting thresholds are PROJECT.md-mandated. Google key alerting approach is LOW confidence — correctly deferred to v1.2. |
| Architecture | HIGH | Research performed directly against the existing codebase — component boundaries, file locations, RLS behavior, and JSONB query patterns are all concrete and code-verified, not speculative. |
| Pitfalls | HIGH | All critical pitfalls are code-verified against the actual implementation. CVE-2025-12816 verified against GitHub Advisory Database. The Date/string coercion bug confirmed by reading the existing validator and credential service code. |

**Overall confidence:** HIGH

### Gaps to Address

- **pg-boss v10 vs v12:** Verify the Node 22 patch version in the Docker base image (`node:22-alpine`). If confirmed >= 22.12.0, upgrade to pg-boss ^12 for latest patches. Safe to defer — API is identical between versions.
- **Bulk concurrency value (p-limit):** 5 concurrent items is the starting recommendation. The right number depends on `pass.service.ts` latency under real credentials with both Apple signing and Google API calls in flight. Tune during integration testing.
- **Alert deduplication storage location:** Both `tenant_credentials.metadata` JSONB extension and a dedicated `cert_alert_log` table are viable. The JSONB approach requires no migration; the table approach is more auditable. Decide at implementation time based on whether audit trails of alert history are needed.
- **Google service account key age alerting threshold:** A 300-day rotation reminder is a reasonable default but needs operator input before implementation. Correctly deferred to v1.2.
- **Horizontal scaling constraint:** For v1.1, document that the cert-alert cron must run on a single instance. Distributed locking via PostgreSQL advisory lock is the correct long-term solution; implement it in v1.2 if horizontal scaling is needed.

## Sources

### Primary (HIGH confidence)
- Project source code: `src/services/pass.service.ts`, `src/plugins/database.ts`, `src/plugins/log-cleanup.ts`, `src/db/schema.ts`, `src/lib/encryption.ts`, `src/services/credential.service.ts`, `src/lib/validators/apple-certificate.ts` — architecture and pitfall research baseline
- package.json — confirmed existing deps: node-cron 4.2.1, node-forge 1.3.3, fastify 5.7.4, drizzle-orm 0.45.1, vitest 4.0.18
- GitHub Advisory Database GHSA-5gfm-wpxj-wjgq (CVE-2025-12816) — node-forge ASN.1 bypass, fixed in 1.3.2
- Apple Developer docs — WWDR certificate expiration
- Google Cloud IAM docs — service account key lifecycle, no built-in expiry by default
- npm registry (2026-03-07) — pg-boss 12.14.0, nodemailer 8.0.1, @types/nodemailer 7.0.11

### Secondary (MEDIUM confidence)
- [pg-boss GitHub](https://github.com/timgit/pg-boss) — SKIP LOCKED design, job state model, v10/v12 Node requirements
- [oneuptime.com bulk REST API guides (2026-01-27, 2026-02-02)](https://oneuptime.com/blog/) — partial success patterns, 202 + poll pattern
- [Adidas API Guidelines — batch operations](https://adidas.gitbook.io/api-guidelines/rest-api-guidelines/execution/batch-operations) — bulk HTTP semantics
- [Bytebase — PostgreSQL RLS footguns](https://www.bytebase.com/blog/postgres-row-level-security-footguns/) — is_local scope behavior
- [Better Stack — Node.js schedulers comparison](https://betterstack.com/community/guides/scaling-nodejs/best-nodejs-schedulers/)
- [Alert deduplication — OneUptime](https://oneuptime.com/blog/post/2026-01-30-alert-deduplication/view) — threshold-based dedup patterns

### Tertiary (LOW confidence)
- Google key age alerting threshold (300-day default) — inferred from Google rotation best practices; no official threshold documented; needs operator confirmation before v1.2 implementation

---
*Research completed: 2026-03-07*
*Ready for roadmap: yes*
