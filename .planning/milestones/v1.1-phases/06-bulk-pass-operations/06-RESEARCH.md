# Phase 6: Bulk Pass Operations - Research

**Researched:** 2026-03-09
**Domain:** Async job queue (pg-boss v12), JSONB incremental update, Fastify bulk routes, tenant-isolated polling
**Confidence:** HIGH

---

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Request body shape**
- `POST /v1/passes/bulk`: `theme_id` at batch level; each item `{ external_id, student: { ...same fields as single POST... } }`; no per-item image overrides; max items via env var (default 500); return 422 if exceeded
- `PATCH /v1/passes/bulk`: each item `{ id: <pass UUID>, student: { ...updated fields... } }`
- `DELETE /v1/passes/bulk`: body `{ ids: [<pass UUID>, ...] }`
- All three on `/v1/passes/bulk`, HTTP method distinguishes them
- 202 response: `{ jobId, statusUrl }`

**Job status response (GET /v1/jobs/:jobId — always 200)**
- Top-level: `{ jobId, status: 'queued' | 'processing' | 'completed', summary: { total, succeeded, failed, pending } }`
- Succeeded create item: `{ index, external_id, status: 'succeeded', passId, appleDownloadUrl, googleSaveUrl }`
- Succeeded update/delete item: `{ index, status: 'succeeded', passId }`
- Failed item: `{ index, external_id, status: 'failed', error: { code, message }, retryable: boolean }`

**Job persistence**
- Dedicated `bulk_jobs` table (new Drizzle migration)
- Same RLS pattern as all other tables (tenant_id column, Postgres RLS policy)
- Columns: `id` (UUID PK), `tenant_id` (FK + RLS), `operation` ('create'|'update'|'delete'), `status`, `items` (JSONB), `total`, `succeeded`, `failed`, `pending`, `created_at`
- Items JSONB updated incrementally as each worker completes
- Records retained 24 hours then purged

**Error exposure per item**
- Structured `{ code, message }` per failed item
- Platform-prefixed error codes: `APPLE_SIGNING_FAILED`, `GOOGLE_WALLET_ERROR`, `THEME_NOT_FOUND`, `PASS_NOT_FOUND`, `APPLE_SIGNING_TIMEOUT`, etc.
- `retryable: boolean` per failed item
- Full batch schema validation before queuing — 422 with per-item errors if any item fails; no job created

**Queue / concurrency (locked)**
- pg-boss@^10 as job queue (no new infra — reuses existing PostgreSQL) — **see note below: use ^12**
- p-limit(5) concurrency within a batch worker
- No automatic item retry — expose `retryable` flag; SIS resubmits a follow-up batch

### Claude's Discretion
- Exact pg-boss job name scheme and worker registration pattern
- Whether each bulk job becomes one pg-boss job (fan-out internally) or N individual pg-boss jobs
- JSONB atomic update strategy (SQL `jsonb_set` per row update)
- Cleanup cron implementation detail (pg-boss scheduled job vs. separate interval)

### Deferred Ideas (OUT OF SCOPE)
- Idempotency-Key header on bulk endpoints (BULK-07) — v1.2
- Google service account key age alerting — v1.2
- Webhook notifications on bulk job completion — deferred to backlog
</user_constraints>

---

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| BULK-01 | Operator submits up to 500 pass creates via POST /v1/passes/bulk, receives jobId (202) | pg-boss send() queues one job; route validates, inserts bulk_jobs row, enqueues, returns 202 |
| BULK-02 | Operator polls GET /v1/jobs/:jobId for per-item status and summary counts | bulk_jobs.items JSONB read via RLS; incremental updates from worker |
| BULK-03 | Failed item does not abort other items in batch | p-limit worker wraps each item call in try/catch; partial failures update items JSONB independently |
| BULK-04 | PATCH /v1/passes/bulk updates up to 500 passes async | Same pg-boss pattern; worker calls existing updatePass() per item |
| BULK-05 | DELETE /v1/passes/bulk voids up to 500 passes async | Same pg-boss pattern; worker calls existing voidPass() per item |
| BULK-06 | Bulk job status is tenant-isolated (tenant cannot access other tenant's jobs) | bulk_jobs has tenant_id column + Postgres RLS policy identical to passes table |
</phase_requirements>

---

## Summary

Phase 6 adds three bulk endpoints on `/v1/passes/bulk` that accept up to 500 items, immediately return a `jobId`, and process items asynchronously via pg-boss backed by the existing PostgreSQL database. The job state lives in a new `bulk_jobs` table with the same RLS pattern used throughout the codebase. Workers fan out to the existing `createPass`, `updatePass`, and `voidPass` service functions, using `p-limit(5)` to prevent connection pool exhaustion. Callers poll `GET /v1/jobs/:jobId` which reads `bulk_jobs.items` JSONB incrementally updated by the worker.

All patterns in this phase extend what already exists: Fastify JSON Schema validation, `withTenant` for RLS-scoped writes, `AppError`/`NotFoundError` for error mapping, and `node-cron` for the cleanup schedule. The only net-new dependencies are `pg-boss@^12` and `p-limit`.

**Node.js version note (critical):** The CONTEXT.md records pg-boss@^10, but as of 2026-03, pg-boss@^12 is the stable release (v12.14.0) and **requires Node.js >=22.12.0**. Local dev runs Node v24.13.0. pg-boss@^12 is the correct choice for this project; pg-boss@10 is unmaintained relative to v12.

**Primary recommendation:** One pg-boss job per bulk request (fan-out internally with p-limit). This keeps the queue table lean, makes job cancellation trivial, and matches the 1:1 relationship between a `bulk_jobs` row and a pg-boss job.

---

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| pg-boss | ^12.14.0 | PostgreSQL-backed job queue — send, work, schedule | No new infra; reuses DATABASE_URL; Node >=22.12 satisfied |
| p-limit | ^6 | Concurrency limiter for per-item fan-out inside worker | Pure ESM, minimal, battle-tested |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| node-cron | ^4 (already installed) | Cleanup cron for 24-hour job expiry | Same pattern as `log-cleanup.ts`; use unless pg-boss schedule() is preferred |
| drizzle-orm | already installed | New `bulk_jobs` table + migration | Consistent with all other tables |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| pg-boss (single job fan-out) | N individual pg-boss jobs per item | N jobs bloats pgboss queue tables; harder to mark overall job 'completed'; single job simpler |
| node-cron for cleanup | pg-boss `schedule()` for cleanup | pg-boss schedule() would work but adds coupling; node-cron is already used and proven in this project |

**Installation:**
```bash
npm install pg-boss p-limit
```

---

## Architecture Patterns

### Recommended Project Structure
```
src/
├── routes/v1/
│   ├── bulk.ts          # POST/PATCH/DELETE /v1/passes/bulk + GET /v1/jobs/:jobId
│   └── passes.ts        # existing single-pass routes (unchanged)
├── services/
│   └── bulk.service.ts  # insertBulkJob, updateJobItem, finalizeJob helpers
├── workers/
│   └── bulk.worker.ts   # pg-boss worker registration; fan-out with p-limit
├── plugins/
│   └── queue.ts         # PgBoss instance as Fastify plugin (decorate fastify.queue)
│   └── log-cleanup.ts   # existing
└── db/
    ├── schema.ts         # add bulkJobs table export
    └── migrations/
        └── 0005_bulk_jobs.sql
```

### Pattern 1: pg-boss as Fastify Plugin

Register PgBoss once, decorate on `fastify.queue`, start/stop with lifecycle hooks.

```typescript
// src/plugins/queue.ts
import fp from 'fastify-plugin';
import PgBoss from 'pg-boss';
import type { FastifyInstance } from 'fastify';

declare module 'fastify' {
  interface FastifyInstance {
    queue: PgBoss;
  }
}

async function queuePlugin(fastify: FastifyInstance): Promise<void> {
  const boss = new PgBoss(fastify.config.DATABASE_URL);
  await boss.start();
  fastify.decorate('queue', boss);
  fastify.addHook('onClose', async () => {
    await boss.stop();
  });
}

export const queuePlugin = fp(queuePlugin, {
  name: 'queue',
  dependencies: ['@fastify/env'],
});
```

### Pattern 2: Single pg-boss Job Per Bulk Request (Fan-Out Internally)

Route inserts `bulk_jobs` row, sends one pg-boss job, returns 202. Worker processes all items sequentially with p-limit concurrency.

```typescript
// Route handler
const jobId = randomUUID();
await withTenant(db, tenantId, async (tx) => {
  await tx.insert(bulkJobs).values({
    id: jobId,
    tenantId,
    operation: 'create',
    status: 'queued',
    items: items.map((_, i) => ({ index: i, status: 'pending' })),
    total: items.length,
    succeeded: 0,
    failed: 0,
    pending: items.length,
  });
});

await fastify.queue.send('bulk-pass-create', { jobId, tenantId, items });

return reply.code(202).send({
  jobId,
  statusUrl: `${fastify.config.BASE_URL}/v1/jobs/${jobId}`,
});
```

### Pattern 3: Worker with p-limit Fan-Out and Incremental JSONB Updates

```typescript
// src/workers/bulk.worker.ts
import pLimit from 'p-limit';
import { sql } from 'drizzle-orm';

boss.work('bulk-pass-create', async (job) => {
  const { jobId, tenantId, items } = job.data;
  const limit = pLimit(5);

  // Mark processing
  await db.execute(sql`UPDATE bulk_jobs SET status = 'processing' WHERE id = ${jobId}`);

  await Promise.all(items.map((item, index) =>
    limit(async () => {
      try {
        const result = await createPass(db, config, {
          themeId: job.data.themeId,
          externalId: item.external_id ?? '',
          student: item.student,
        }, tenantId);

        // Atomic JSONB update for this item
        await db.execute(sql`
          UPDATE bulk_jobs
          SET
            items = jsonb_set(
              items,
              ${`{${index}}`},
              ${JSON.stringify({ index, external_id: item.external_id, status: 'succeeded',
                passId: result.id, appleDownloadUrl: result.apple_pass_url,
                googleSaveUrl: result.google_save_url })}::jsonb
            ),
            succeeded = succeeded + 1,
            pending = pending - 1,
            updated_at = NOW()
          WHERE id = ${jobId}
        `);
      } catch (err) {
        const { code, message } = extractItemError(err);
        const retryable = isRetryable(err);
        await db.execute(sql`
          UPDATE bulk_jobs
          SET
            items = jsonb_set(
              items,
              ${`{${index}}`},
              ${JSON.stringify({ index, external_id: item.external_id, status: 'failed',
                error: { code, message }, retryable })}::jsonb
            ),
            failed = failed + 1,
            pending = pending - 1,
            updated_at = NOW()
          WHERE id = ${jobId}
        `);
      }
    })
  ));

  // Finalize
  await db.execute(sql`
    UPDATE bulk_jobs SET status = 'completed', updated_at = NOW() WHERE id = ${jobId}
  `);
});
```

### Pattern 4: JSONB Array Element Update via jsonb_set

`jsonb_set(items, '{N}', newValue::jsonb)` updates the Nth element of a JSONB array. The path `'{0}'` targets index 0. This is an atomic row-level update — no read-modify-write race condition at the item level. Counter columns (`succeeded`, `failed`, `pending`) increment atomically in the same statement.

**Important:** `jsonb_set` path for array index uses string `'{0}'`, `'{1}'`, etc. The Drizzle `sql` tag handles parameterized literals correctly.

### Pattern 5: Fastify JSON Schema for Bulk Validation (422 on structural failure)

```typescript
const bulkCreateSchema = {
  body: {
    type: 'object',
    required: ['theme_id', 'items'],
    properties: {
      theme_id: { type: 'string', format: 'uuid' },
      items: {
        type: 'array',
        minItems: 1,
        // maxItems enforced in handler (env-var-driven, not static schema)
        items: {
          type: 'object',
          required: ['student'],
          properties: {
            external_id: { type: 'string', minLength: 1, maxLength: 255 },
            student: { /* same as createPassSchema.body.properties.student */ },
          },
          additionalProperties: false,
        },
      },
    },
    additionalProperties: false,
  },
} as const;
```

Fastify returns 400 for schema validation failures by default. The route handler enforces the max-items cap separately and returns 422 with a structured body.

### Anti-Patterns to Avoid

- **Worker calling `withTenant` per item with a full transaction:** Each item wraps a DB transaction (for RLS context). Do NOT open one outer transaction for all 500 items — this holds locks and blocks other queries for the duration of the batch.
- **Reading `bulk_jobs.items` in the worker before writing:** The jsonb_set approach writes blindly to the known index position. Never read-modify-write the full JSONB array from the worker — concurrent index updates race.
- **Registering the worker before `boss.start()`:** pg-boss must be started before `work()` registration. Use the Fastify `onReady` hook or register workers inside the queue plugin after `start()`.
- **Passing the Fastify `db` reference directly to worker closures without binding `config`:** Workers need both `db` and `config` (for Apple URL generation). Capture both when registering the worker in the queue plugin.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Job queue with retry, heartbeat, expiry | Custom pg LISTEN/NOTIFY loop | pg-boss | pg-boss handles stalled job detection, expiry, scheduling, graceful stop |
| Concurrency limiter | Manual counter + semaphore | p-limit | p-limit handles queue draining, error propagation correctly |
| Atomic JSONB array element update | Read full JSONB, mutate, write back | `jsonb_set` SQL expression | Eliminates read-modify-write race; one round trip |
| Worker lifecycle (start/stop) | Manual poll loop | pg-boss `work()` + `stop()` | pg-boss polls efficiently and drains in-flight jobs on `stop()` |

**Key insight:** pg-boss's internal schema (`pgboss` schema in PostgreSQL) handles all queue mechanics. The application only needs to call `send()` and `work()` — no manual polling tables required.

---

## Common Pitfalls

### Pitfall 1: pg-boss ^10 Selected but Node >=22.12 Required for ^12

**What goes wrong:** Installing pg-boss@^10 when runtime is Node v24 works, but misses bug fixes and schema improvements in v12. More critically, pg-boss@10 may not be maintained.

**Why it happens:** CONTEXT.md was written before checking the current release; local Node v24.13.0 satisfies the >=22.12 constraint for v12.

**How to avoid:** Use `pg-boss@^12`. The CONTEXT.md states "^10" but also documents it as a concern to verify. v12.14.0 is current.

**Warning signs:** `npm install pg-boss@^10` installs correctly but `npm outdated` shows major version available.

---

### Pitfall 2: JSONB Array Index in jsonb_set Path

**What goes wrong:** `jsonb_set(items, '{index}', ...)` where `index` is a JavaScript number will fail if not cast to string properly. PostgreSQL requires path segments as text array: `ARRAY['0']` or `'{0}'`.

**Why it happens:** Drizzle's `sql` template doesn't automatically stringify array paths.

**How to avoid:** Build the path string explicitly: `const path = `{${index}}`` and pass as a literal in the SQL template.

---

### Pitfall 3: Worker Registered Before `boss.start()`

**What goes wrong:** `boss.work()` called before `boss.start()` throws or silently does nothing.

**Why it happens:** Registering workers at module load time rather than after start.

**How to avoid:** Call `await boss.start()` first. In the Fastify plugin, call `work()` after `start()` in the same async function.

---

### Pitfall 4: withTenant Wraps Each Item — 500 Separate Transactions

**What goes wrong:** Each `createPass`/`updatePass`/`voidPass` call internally uses `withTenant`, which opens a transaction. With p-limit(5), up to 5 transactions are open simultaneously. With the pool set to `max: 10`, this is fine. But if someone increases p-limit beyond 10, pool exhaustion will cause timeouts.

**Why it happens:** Connection pool (max: 10) is shared between the HTTP server and the worker.

**How to avoid:** Keep p-limit at 5 as decided. Document the relationship: `p-limit value must be < max pool connections / 2` to leave headroom for concurrent HTTP requests.

---

### Pitfall 5: Bulk Job RLS — `withTenant` Required for Insert and Poll

**What goes wrong:** If `bulk_jobs` row is inserted outside `withTenant`, the RLS policy blocks `SELECT` when the poller calls `GET /v1/jobs/:jobId` (which does use `withTenant`). Insert must also set the `app.tenant_id` session variable.

**Why it happens:** RLS is always active once enabled; inserts must also satisfy the policy or use `BYPASSRLS` (which the app user should not have).

**How to avoid:** Always insert `bulk_jobs` rows inside `withTenant(db, tenantId, ...)`. The `tenant_isolation` policy `USING (tenant_id = NULLIF(current_setting('app.tenant_id', TRUE), '')::uuid)` applies to `SELECT`, `UPDATE`, `DELETE` but **not INSERT** by default. Add a `WITH CHECK` clause in the migration to enforce insert isolation as well.

---

### Pitfall 6: JSONB Counter Drift on Worker Crash

**What goes wrong:** If the pg-boss worker crashes mid-batch, `succeeded + failed < total` indefinitely. The job never reaches `'completed'` status.

**Why it happens:** Crash between item completions; pg-boss will re-run the job on restart (default behavior), potentially double-processing items already marked succeeded.

**How to avoid:** Set `retryLimit: 0` on the bulk job send options (no automatic pg-boss retry — matches the locked decision). On restart the job is expired/failed by pg-boss. Document to SIS: poll the job until `status === 'completed'`; if status stays `'processing'` for more than N minutes, assume worker crash and resubmit the failed items.

---

## Code Examples

Verified patterns from official sources and project code:

### pg-boss: Send and Work (official README pattern, verified via logsnag article + npm)
```typescript
// Source: pg-boss official API (HIGH confidence)
const boss = new PgBoss(connectionString);
await boss.start();

// Send a job
await boss.send('queue-name', { payload: 'data' }, { retryLimit: 0 });

// Register a worker
await boss.work('queue-name', async (job) => {
  // job.data contains the payload
  const { payload } = job.data;
});

// Graceful shutdown
await boss.stop();
```

### p-limit: Concurrency-Bounded Fan-Out (ESM)
```typescript
// Source: p-limit README (HIGH confidence)
import pLimit from 'p-limit';

const limit = pLimit(5);

const results = await Promise.all(
  items.map((item, index) => limit(async () => {
    // at most 5 concurrent executions
    return processItem(item, index);
  }))
);
```

### Drizzle Migration: bulk_jobs table with RLS
```sql
-- src/db/migrations/0005_bulk_jobs.sql
CREATE TABLE IF NOT EXISTS bulk_jobs (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  operation    TEXT NOT NULL,          -- 'create' | 'update' | 'delete'
  status       TEXT NOT NULL DEFAULT 'queued', -- 'queued' | 'processing' | 'completed'
  items        JSONB NOT NULL DEFAULT '[]'::jsonb,
  total        INTEGER NOT NULL DEFAULT 0,
  succeeded    INTEGER NOT NULL DEFAULT 0,
  failed       INTEGER NOT NULL DEFAULT 0,
  pending      INTEGER NOT NULL DEFAULT 0,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index for tenant polling
CREATE INDEX idx_bulk_jobs_tenant ON bulk_jobs (tenant_id, created_at DESC);

-- RLS identical to passes table
ALTER TABLE bulk_jobs ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON bulk_jobs
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', TRUE), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', TRUE), '')::uuid);

GRANT SELECT, INSERT, UPDATE, DELETE ON bulk_jobs TO app_user;
```

### Atomic JSONB Array Item Update
```sql
-- Update index N atomically (increment counters in same statement)
UPDATE bulk_jobs
SET
  items = jsonb_set(
    items,
    '{N}',             -- N is a literal string like '{0}', '{1}', etc.
    '{"index":0,"status":"succeeded","passId":"uuid"}'::jsonb
  ),
  succeeded = succeeded + 1,
  pending    = pending    - 1,
  updated_at = NOW()
WHERE id = $jobId
```

### Cleanup Cron (extending existing node-cron pattern from log-cleanup.ts)
```typescript
// src/plugins/bulk-cleanup.ts
cron.schedule('0 4 * * *', async () => {
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
  await fastify.db
    .delete(bulkJobs)
    .where(lt(bulkJobs.createdAt, cutoff));
});
```

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| pg-boss@^10 | pg-boss@^12 | 2024–2025 | Node >=22.12 required; improved schema, performance |
| p-limit v3 (CJS) | p-limit v6 (pure ESM) | 2022 | Must use ESM import; project already uses `"type": "module"` — no issue |

**Deprecated/outdated:**
- pg-boss v10: Not the current stable branch; v12 is maintained. Project is on Node 24 which exceeds >=22.12 requirement for v12.

---

## Open Questions

1. **pg-boss schema ownership**
   - What we know: pg-boss creates its own `pgboss` schema in the database on `boss.start()`. This is separate from the app schema.
   - What's unclear: Does the Docker Compose `postgres` service user have schema-creation privileges?
   - Recommendation: Run `boss.start()` once during development and verify the `pgboss` schema appears. If the app DB user lacks CREATE SCHEMA, grant it: `GRANT CREATE ON DATABASE wallet_student_id TO app_user`.

2. **Items JSONB write contention under max concurrency**
   - What we know: With p-limit(5), up to 5 concurrent `UPDATE bulk_jobs SET items = jsonb_set(...)` hit the same row. PostgreSQL row-level locking means they serialize at the row level — no data corruption, but possible lock wait.
   - What's unclear: Whether the serialized row-level locks under p-limit(5) add measurable latency.
   - Recommendation: Acceptable for v1.1 given the 5-concurrent cap. If profiling shows contention, batch counter updates (collect results first, then bulk UPDATE once).

3. **Worker registration location**
   - What we know: The queue plugin can call `boss.work()` after `boss.start()`. Workers need `db` and `config` which are decorated on Fastify. The queue plugin runs after `databasePlugin`.
   - What's unclear: Whether workers should be registered in the queue plugin or a separate `bulk.worker.ts` plugin.
   - Recommendation: Register workers in a dedicated `bulkWorkerPlugin` that depends on `['queue', 'database']`, mirroring how routes are separate from plugins.

---

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | vitest@^4.0.18 |
| Config file | `vitest.config.ts` (exists at project root) |
| Quick run command | `npm test -- --reporter=verbose src/routes/v1/bulk.test.ts` |
| Full suite command | `npm test` |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| BULK-01 | POST /v1/passes/bulk returns 202 with jobId and statusUrl | unit (route) | `npm test -- src/routes/v1/bulk.test.ts` | ❌ Wave 0 |
| BULK-01 | POST /v1/passes/bulk returns 422 when items exceed max | unit (route) | `npm test -- src/routes/v1/bulk.test.ts` | ❌ Wave 0 |
| BULK-02 | GET /v1/jobs/:jobId returns 200 with summary and per-item results | unit (route) | `npm test -- src/routes/v1/bulk.test.ts` | ❌ Wave 0 |
| BULK-03 | Failed item in worker does not prevent other items completing | unit (service) | `npm test -- src/workers/bulk.worker.test.ts` | ❌ Wave 0 |
| BULK-04 | PATCH /v1/passes/bulk returns 202 | unit (route) | `npm test -- src/routes/v1/bulk.test.ts` | ❌ Wave 0 |
| BULK-05 | DELETE /v1/passes/bulk returns 202 | unit (route) | `npm test -- src/routes/v1/bulk.test.ts` | ❌ Wave 0 |
| BULK-06 | GET /v1/jobs/:jobId for another tenant's jobId returns 404 | unit (route) | `npm test -- src/routes/v1/bulk.test.ts` | ❌ Wave 0 |

### Sampling Rate
- **Per task commit:** `npm test -- src/routes/v1/bulk.test.ts src/workers/bulk.worker.test.ts`
- **Per wave merge:** `npm test`
- **Phase gate:** Full suite green before `/gsd:verify-work`

### Wave 0 Gaps
- [ ] `src/routes/v1/bulk.test.ts` — covers BULK-01, BULK-02, BULK-04, BULK-05, BULK-06 (route-level vitest with mocked services, same pattern as passes.test.ts)
- [ ] `src/workers/bulk.worker.test.ts` — covers BULK-03 (unit test for worker fan-out with mocked createPass/updatePass/voidPass)

---

## Sources

### Primary (HIGH confidence)
- npm pg-boss package page — version 12.14.0, Node >=22.12.0 requirement confirmed
- pg-boss official README (GitHub `timgit/pg-boss`) — send/work/schedule API
- p-limit GitHub `sindresorhus/p-limit` — v6 pure ESM, concurrency API
- Project source: `src/plugins/log-cleanup.ts` — node-cron pattern for cleanup
- Project source: `src/db/migrations/0002_passes.sql` — RLS migration pattern
- Project source: `src/services/pass.service.ts` — createPass/updatePass/voidPass signatures
- Project source: `src/plugins/database.ts` — withTenant pattern, pool config (max: 10)
- Project source: `src/routes/v1/passes.test.ts` — vitest route testing pattern with mocked services

### Secondary (MEDIUM confidence)
- logsnag.com deep-dive article on pg-boss TypeScript — send/work/schedule patterns cross-verified with pg-boss GitHub

### Tertiary (LOW confidence)
- None

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — pg-boss v12 + p-limit v6 confirmed current; project ESM-compatible
- Architecture: HIGH — all patterns derive directly from existing project code
- Pitfalls: HIGH — derived from reading actual source (pool size, withTenant behavior, RLS migration pattern)
- pg-boss version: HIGH — confirmed via npm search (v12.14.0, Node >=22.12)

**Research date:** 2026-03-09
**Valid until:** 2026-04-09 (pg-boss and p-limit are stable; project conventions won't change)
