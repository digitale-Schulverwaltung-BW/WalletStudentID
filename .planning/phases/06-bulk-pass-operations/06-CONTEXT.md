# Phase 6: Bulk Pass Operations - Context

**Gathered:** 2026-03-09
**Status:** Ready for planning

<domain>
## Phase Boundary

Add async bulk create, update, and delete endpoints to the existing passes API. SIS operators submit up to N items in a single call, receive a jobId immediately (202 Accepted), and poll for per-item results. Webhook notifications, real-time streaming, and automatic item retry are explicitly out of scope for this phase.

</domain>

<decisions>
## Implementation Decisions

### Request body shape

**POST /v1/passes/bulk (create)**
- `theme_id` shared at batch level (all items use the same theme)
- Each item: `{ external_id, student: { ...same fields as single POST... } }`
- No per-item image URL overrides — theme defaults only for bulk
- external_id supported per-item (acts as caller idempotency key, consistent with single-pass create)
- Max items configurable via env var (default 500); return 422 if exceeded

**PATCH /v1/passes/bulk (update)**
- Each item: `{ id: <pass UUID>, student: { ...updated fields... } }`
- References internal pass UUID (same as single-pass PATCH)
- No theme changes via bulk update

**DELETE /v1/passes/bulk (void)**
- Body: `{ ids: [<pass UUID>, ...] }` — array of internal pass UUIDs

**202 response body**
- `{ jobId, statusUrl }` — includes the full poll URL so SIS doesn't construct it

**All three operations** on `/v1/passes/bulk` with HTTP method distinguishing them

### Job status response

**GET /v1/jobs/:jobId — always returns 200**
- Top-level: `{ jobId, status: 'queued' | 'processing' | 'completed', summary: { total, succeeded, failed, pending } }`
- Per-item result includes both `index` (0-based, position in original array) and `external_id` (if provided) for correlation

**Bulk create — succeeded item:**
```json
{ "index": 0, "external_id": "s001", "status": "succeeded",
  "passId": "<uuid>", "appleDownloadUrl": "...", "googleSaveUrl": "..." }
```

**Bulk update/delete — succeeded item:**
```json
{ "index": 0, "status": "succeeded", "passId": "<uuid>" }
```

**Failed item (all operations):**
```json
{ "index": 1, "external_id": "s002", "status": "failed",
  "error": { "code": "THEME_NOT_FOUND", "message": "Theme ... not found" },
  "retryable": false }
```

### Job persistence

- Dedicated `bulk_jobs` table in app Drizzle schema (new migration)
- Same RLS pattern as all other tables (tenant_id column, Postgres RLS policy)
- Columns: `id` (UUID PK), `tenant_id` (FK + RLS), `operation` ('create'|'update'|'delete'), `status`, `items` (JSONB — per-item results), `total`, `succeeded`, `failed`, `pending`, `created_at`
- Items JSONB updated **incrementally** as each worker completes (live progress visible on poll)
- Records retained **24 hours** then purged (via scheduled cleanup — pg-boss cron or scheduled job)

### Error exposure per item

- Structured `{ code, message }` per failed item — not a plain string
- Platform-prefixed error codes: `APPLE_SIGNING_FAILED`, `GOOGLE_WALLET_ERROR`, `THEME_NOT_FOUND`, `PASS_NOT_FOUND`, `APPLE_SIGNING_TIMEOUT`, etc.
- `retryable: boolean` per failed item — `true` for transient failures (signing timeouts, network), `false` for permanent failures (invalid data, not found)
- **Full batch schema validation before queuing** — if any item fails Fastify JSON Schema validation, return 422 immediately with per-item validation errors; no job is created. Worker only processes structurally valid items.

### Queue / concurrency (locked from prior decisions)

- pg-boss@^10 as job queue (no new infra — reuses existing PostgreSQL)
- p-limit(5) concurrency within a batch worker to prevent connection pool exhaustion
- No automatic item retry — expose `retryable` flag; SIS resubmits a follow-up batch

### Claude's Discretion

- Exact pg-boss job name scheme and worker registration pattern
- Whether each bulk job becomes one pg-boss job (fan-out internally) or N individual pg-boss jobs
- JSONB atomic update strategy (SQL `jsonb_set` per row update)
- Cleanup cron implementation detail (pg-boss scheduled job vs. separate interval)

</decisions>

<specifics>
## Specific Ideas

- No specific product references — standard async job polling pattern
- The 202 `statusUrl` field removes URL construction burden from SIS clients
- 24-hour job retention keeps storage bounded without requiring SIS to poll immediately

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets

- `src/services/pass.service.ts` — `createPass`, `updatePass`, `voidPass` functions are the per-item workers; bulk routes fan out to these
- `src/plugins/tenant-auth.ts` — existing `tenantAuth` middleware handles API key auth; bulk routes reuse this
- `src/lib/errors.ts` — `AppError`, `ValidationError`, `NotFoundError` classes; bulk item errors map to these, then serialize to `{ code, message }` in the response
- `src/plugins/database.ts` — `withTenant` for per-tenant DB context; bulk workers call this per item

### Established Patterns

- JSON Schema validation on route body via Fastify built-in — bulk create/update/delete schemas follow same pattern as `createPassSchema`, `patchPassSchema`
- Drizzle migrations in `src/db/migrations/` — `bulk_jobs` table added via new migration file
- RLS via `tenant_id` column + Postgres policy — same approach for `bulk_jobs`
- All routes registered under `src/routes/v1/` — new `bulk.ts` or extend `passes.ts`

### Integration Points

- `POST /v1/passes/bulk` → validates → inserts `bulk_jobs` row → enqueues pg-boss job → returns `{ jobId, statusUrl }`
- pg-boss worker → iterates items with p-limit(5) → calls `createPass`/`updatePass`/`voidPass` per item → updates `bulk_jobs.items` JSONB incrementally
- `GET /v1/jobs/:jobId` → reads `bulk_jobs` via RLS (tenant isolation automatic)

</code_context>

<deferred>
## Deferred Ideas

- Idempotency-Key header on bulk endpoints (BULK-07) — v1.2
- Google service account key age alerting — v1.2
- Webhook notifications on bulk job completion — uncertain benefit, deferred to backlog

</deferred>

---

*Phase: 06-bulk-pass-operations*
*Context gathered: 2026-03-09*
