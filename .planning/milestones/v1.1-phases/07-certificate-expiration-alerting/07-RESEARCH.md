# Phase 7: Certificate Expiration Alerting - Research

**Researched:** 2026-03-09
**Domain:** Node-cron scheduled jobs, Nodemailer SMTP, Drizzle JSONB mutation, Fastify tenant-scoped routes
**Confidence:** HIGH

## Summary

Phase 7 adds two capabilities: (1) a daily cron job that checks all active Apple p12 credentials across all tenants and sends email alerts at 60/30/7 days before expiry, and (2) a GET /v1/credentials/status endpoint where each tenant can check their own Apple credential expiry state. Both capabilities are isolated extensions on existing infrastructure — the cron follows the exact plugin pattern used by `logCleanupPlugin` and `bulkCleanupPlugin`, and the route follows the existing `tenantAuth` pattern used by every other v1 tenant endpoint.

The key implementation detail is threshold deduplication: fired thresholds are stored as a `cert_alerts_sent: number[]` array in the `tenant_credentials.metadata` JSONB column, appended atomically after each send. Because `metadata` is JSONB and already accepts arbitrary keys (it stores `AppleCredentialMeta` today), no migration is needed — the new key is simply added alongside existing keys. The catch-up behavior (server was down, now catches multiple thresholds) is a natural consequence of checking all thresholds on every cron run.

Email delivery uses nodemailer@^8 (already selected as a v1.1 decision in STATE.md). `nodemailer` is not yet installed in the project. When SMTP env vars are absent the system must fall back to `fastify.log.warn` — this is a hard requirement (CERT-04) that prevents the server from crashing on unconfigured deployments.

**Primary recommendation:** Follow the `log-cleanup.ts` / `bulk-cleanup.ts` plugin pattern exactly. Extract the cert-check logic into a standalone service function for testability, then call it from the plugin.

---

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Alert recipient**
- Global `CERT_ALERT_EMAIL` env var — all threshold alerts go to one ops inbox
- No per-tenant recipient configuration in v1.1
- SMTP configured via individual env vars: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `CERT_ALERT_EMAIL`
- All SMTP env vars are optional — if any are missing, fall back to `log.warn` per threshold (satisfies CERT-04, never crashes the server)

**Status endpoint access**
- Standard `tenantAuth` middleware — each tenant authenticates with their own API key and sees only their own active Apple credential
- Route: `GET /v1/credentials/status`
- Response: array of **active** Apple credentials only (pending and previous excluded)
- Shape: `{ credentials: [{ id, passTypeId, status, expiresAt, daysRemaining, alertsSent: [60, 30] }] }`

**Email format & content**
- Plain text only (no HTML template)
- Subject: `[WalletStudentID] Apple cert expiring in {N} days — {passTypeId} ({tenantName})`
- Body includes: tenant name, passTypeId, exact expiry date, days remaining
- No renewal instructions or external links in v1.1

**Threshold deduplication**
- Fired thresholds stored in `tenant_credentials.metadata` JSONB as `cert_alerts_sent: [60, 30]` (array of integers)
- Check logic: if `daysRemaining <= threshold` AND `threshold` is not in `cert_alerts_sent` → fire alert and append threshold to array
- Catch-up on missed days: cron checks all thresholds on every run
- New credential row = clean state (`cert_alerts_sent` absent from metadata = no alerts sent yet)
- No inheritance from rotated credentials

**Cron scheduling**
- `node-cron` plugin (same pattern as `log-cleanup.ts`) — daily at 05:00 AM
- Single-instance constraint documented (v1.1); pg-boss advisory lock deferred to v1.2
- Plugin registered in `app.ts` alongside `logCleanupPlugin` and `bulkCleanupPlugin`

### Claude's Discretion
- Exact cron schedule time (05:00 AM suggested — offset from log-cleanup at 03:00 and bulk-cleanup at 04:00)
- How to query all active Apple credentials across all tenants (bypass RLS with a direct admin query using the base db connection)
- nodemailer transporter creation and reuse pattern
- Whether cert-check logic lives in a service function or inline in the plugin

### Deferred Ideas (OUT OF SCOPE)
- Google service account key age alerting (CERT-05) — v1.2
- Daily re-send during the 7-day critical window (CERT-06) — v1.2
- PostgreSQL advisory lock for horizontal scaling safety — v1.2
- Per-tenant alert recipient — deferred (global env var sufficient for v1.1)
</user_constraints>

---

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| CERT-01 | System sends email alert at 60, 30, and 7 days before an Apple p12 certificate expires | Nodemailer transporter pattern; threshold loop over `[60, 30, 7]`; `daysRemaining` computed from `metadata.expiresAt` |
| CERT-02 | Each threshold alert fires exactly once per credential (no duplicate emails across daily checks) | `cert_alerts_sent` array in JSONB metadata; `includes()` guard before send; JSONB patch via `{...existing, cert_alerts_sent: [...prev, threshold]}` |
| CERT-03 | Operator can view expiry status for all Apple credentials via `GET /v1/credentials/status` | `tenantAuth` middleware; query `tenantCredentials` where `platform='apple' AND status='active'`; return `daysRemaining` computed inline |
| CERT-04 | Alert email delivery is configurable via SMTP env vars; falls back to `log.warn` if SMTP not configured | SMTP env vars optional; guard `if (!smtpConfigured) { fastify.log.warn(...) }` before creating transporter |
</phase_requirements>

---

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| node-cron | ^4.2.1 | Cron scheduling | Already installed; used by both existing cleanup plugins |
| nodemailer | ^8.0.2 | SMTP email delivery | Selected in STATE.md v1.1 decisions; vendor-agnostic |
| @types/nodemailer | ^7.0.11 | TypeScript types for nodemailer | nodemailer v8 does NOT bundle its own types; @types package required |
| drizzle-orm | ^0.45.1 | JSONB update for metadata | Already installed; `.update().set({ metadata: {...} })` pattern |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| fastify-plugin | existing | Plugin wrapper for cron | Required for `fp()` pattern matching existing plugins |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| node-cron | pg-boss scheduled jobs | pg-boss advisory lock safety at cost of complexity; deferred to v1.2 |
| nodemailer | Sendgrid/SES SDK | Vendor lock-in; nodemailer is SMTP-agnostic |
| JSONB array | Separate alerts table | Migration needed; JSONB simpler for v1.1; revisit if audit trail required |

**Installation:**
```bash
npm install nodemailer
npm install --save-dev @types/nodemailer
```

## Architecture Patterns

### Recommended File Structure

```
src/
├── plugins/
│   └── cert-check.ts            # Cron plugin (node-cron, fp wrapper, onClose hook)
├── services/
│   └── cert-alert.service.ts    # Extracted business logic: checkCerts(), sendAlert()
└── routes/v1/
    └── credentials.ts           # Extend existing file with GET /v1/credentials/status
```

The status route can either be added to the existing `credentials.ts` or placed in a new `credential-status.ts`. Since `credentials.ts` already exists and handles credential operations, extending it is lower friction — but either is acceptable.

### Pattern 1: Cron Plugin (matches existing plugins exactly)

**What:** Fastify plugin wrapping a node-cron task, registered in app.ts, stopped on `onClose`
**When to use:** All scheduled background operations in this project

```typescript
// Source: src/plugins/log-cleanup.ts and src/plugins/bulk-cleanup.ts (project codebase)
import fp from 'fastify-plugin';
import cron from 'node-cron';
import type { FastifyInstance } from 'fastify';

async function certCheck(fastify: FastifyInstance): Promise<void> {
  const task = cron.schedule('0 5 * * *', async () => {
    try {
      await checkAllCertificates(fastify);
    } catch (err) {
      fastify.log.error(err, 'cert-check failed');
    }
  });

  fastify.addHook('onClose', async () => {
    task.stop();
  });
}

export const certCheckPlugin = fp(certCheck, {
  name: 'cert-check',
  dependencies: ['database'],
});
```

### Pattern 2: JSONB Metadata Patch

**What:** Append to a JSONB array without a migration, by spreading existing metadata
**When to use:** Adding new keys to existing JSONB columns where schema migration is not warranted

```typescript
// Source: Drizzle ORM .update().set() with spread pattern
const existing = row.metadata as AppleCredentialMeta & { cert_alerts_sent?: number[] };
const prev = existing.cert_alerts_sent ?? [];

await db
  .update(tenantCredentials)
  .set({
    metadata: { ...existing, cert_alerts_sent: [...prev, threshold] },
    updatedAt: new Date(),
  })
  .where(eq(tenantCredentials.id, row.id));
```

**Critical note:** Drizzle does NOT deep-merge JSONB — `.set({ metadata: ... })` overwrites the entire column. Always spread the full existing metadata object to avoid data loss.

### Pattern 3: Nodemailer Transporter with Fallback

**What:** Create transporter once per cron run (or lazily), guard on SMTP env var presence, fall back to log.warn
**When to use:** CERT-04 requirement — no crash when SMTP is unconfigured

```typescript
// Source: nodemailer official docs pattern
import nodemailer from 'nodemailer';

function buildTransporter(config: {
  host?: string; port?: string; user?: string; pass?: string; from?: string;
}) {
  const { host, port, user, pass } = config;
  if (!host || !port || !user || !pass) return null;  // SMTP not configured

  return nodemailer.createTransport({
    host,
    port: parseInt(port, 10),
    secure: parseInt(port, 10) === 465,
    auth: { user, pass },
  });
}

// In cron handler:
async function sendOrWarn(
  fastify: FastifyInstance,
  transporter: nodemailer.Transporter | null,
  opts: { to: string; subject: string; text: string },
): Promise<void> {
  if (!transporter) {
    fastify.log.warn({ subject: opts.subject }, 'SMTP not configured — cert alert suppressed');
    return;
  }
  await transporter.sendMail({ from: process.env['SMTP_FROM'], ...opts });
}
```

### Pattern 4: Admin Query Bypassing RLS

**What:** Query `tenant_credentials` across all tenants using the base `fastify.db` connection (not `withTenant`)
**When to use:** Cron jobs and admin operations that legitimately need cross-tenant visibility

```typescript
// Source: direct Drizzle query on fastify.db (no withTenant wrapper)
import { eq, and } from 'drizzle-orm';
import { tenantCredentials, tenants } from '../db/schema.js';

const rows = await fastify.db
  .select({
    id: tenantCredentials.id,
    tenantId: tenantCredentials.tenantId,
    tenantName: tenants.name,
    metadata: tenantCredentials.metadata,
  })
  .from(tenantCredentials)
  .innerJoin(tenants, eq(tenantCredentials.tenantId, tenants.id))
  .where(
    and(
      eq(tenantCredentials.platform, 'apple'),
      eq(tenantCredentials.status, 'active'),
    ),
  );
```

The `innerJoin` on `tenants` is needed to get `tenantName` for the email subject/body.

### Pattern 5: Status Route (tenant-scoped)

**What:** GET /v1/credentials/status using existing `tenantAuth` middleware, returning computed `daysRemaining`
**When to use:** Tenant-authenticated status endpoints

```typescript
// Source: src/routes/v1/passes.ts pattern (tenantAuth already applied at plugin registration)
fastify.get('/credentials/status', async (request, reply) => {
  const tenantId = request.tenantId!;

  const rows = await fastify.db
    .select({ id: tenantCredentials.id, metadata: tenantCredentials.metadata, ... })
    .from(tenantCredentials)
    .where(
      and(
        eq(tenantCredentials.tenantId, tenantId),
        eq(tenantCredentials.platform, 'apple'),
        eq(tenantCredentials.status, 'active'),
      ),
    );

  const now = Date.now();
  const credentials = rows.map((row) => {
    const meta = row.metadata as AppleCredentialMeta & { cert_alerts_sent?: number[] };
    const expiresAt = new Date(meta.expiresAt);
    const daysRemaining = Math.ceil((expiresAt.getTime() - now) / (1000 * 60 * 60 * 24));
    return {
      id: row.id,
      passTypeId: meta.passTypeId,
      status: row.status,
      expiresAt: expiresAt.toISOString(),
      daysRemaining,
      alertsSent: meta.cert_alerts_sent ?? [],
    };
  });

  return reply.send({ credentials });
});
```

### Anti-Patterns to Avoid

- **Mutating `row.metadata` in place then saving:** Drizzle JSONB is not reactive — always create a new object with spread.
- **Creating a new nodemailer transporter per email send:** Create once per cron run, reuse for all sends in that run.
- **Using `withTenant` in the cron:** `withTenant` scopes queries to a single tenant; the cron needs all tenants. Use `fastify.db` directly.
- **Hard-failing when SMTP is not configured:** CERT-04 explicitly requires log.warn fallback, not an error/crash.
- **Storing `expiresAt` as a string in JSONB then comparing directly:** Always `new Date(meta.expiresAt)` before arithmetic — the Date object is serialized as an ISO string when written to JSONB.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| SMTP transport | Custom TCP/SMTP client | `nodemailer` | TLS negotiation, auth, connection pooling, retry are all complex |
| Cron scheduling | `setInterval` or `setTimeout` loops | `node-cron` | Already installed; handles timezone, DST, missed fires, leak-safe stop |
| Email template rendering | String concatenation across conditions | Plain text with template literals | Plain text is the locked decision; no HTML needed |
| Certificate date parsing | Custom DER/ASN.1 parsing | `AppleCertMetadata.expiresAt` already extracted | `validateAppleP12` in `apple-certificate.ts` already returns `expiresAt: Date` stored in metadata |

**Key insight:** The certificate expiry date is already stored in `metadata.expiresAt` when the credential is uploaded. No re-parsing of the p12 is needed at alert time.

## Common Pitfalls

### Pitfall 1: JSONB Date Deserialization
**What goes wrong:** `metadata.expiresAt` is stored as an ISO string in JSONB (PostgreSQL serializes Date objects to strings). Comparing `new Date() > metadata.expiresAt` does string comparison, not date comparison.
**Why it happens:** Drizzle returns JSONB as plain JavaScript objects; Date fields are strings after round-trip.
**How to avoid:** Always `new Date(meta.expiresAt)` before arithmetic. The existing `getCredentialStatus` in `credential.service.ts` returns it as-is; the caller must construct the Date.
**Warning signs:** `daysRemaining` is `NaN` or wildly incorrect.

### Pitfall 2: JSONB Full Overwrite
**What goes wrong:** Saving only `{ cert_alerts_sent: [60] }` to metadata drops `passTypeId`, `teamId`, `commonName`, `expiresAt`.
**Why it happens:** Drizzle's `.set({ metadata: newValue })` does a full column overwrite, not a PostgreSQL `||` merge.
**How to avoid:** Always spread the full existing metadata: `{ ...existingMeta, cert_alerts_sent: [...] }`.
**Warning signs:** Downstream pass signing fails because `passTypeId` is missing from metadata.

### Pitfall 3: Missing `@types/nodemailer`
**What goes wrong:** TypeScript compilation fails with `Cannot find module 'nodemailer'` or no type inference.
**Why it happens:** nodemailer v8 does not bundle its own `.d.ts` files (confirmed via npm). Types are in the separate `@types/nodemailer` package.
**How to avoid:** `npm install --save-dev @types/nodemailer` alongside `npm install nodemailer`.
**Warning signs:** `tsc` errors on `import nodemailer from 'nodemailer'`.

### Pitfall 4: `daysRemaining` Off-by-One vs Threshold Check
**What goes wrong:** A certificate expiring in exactly 60.5 days is skipped at the 60-day check, then caught next day — or vice versa.
**Why it happens:** `Math.floor` vs `Math.ceil` produces different boundary behavior.
**How to avoid:** Use `Math.ceil` to round up (conservative): a cert that expires in 60.1 days is treated as 61 days remaining — the 60-day threshold fires the next day when it reaches 60.0. Use `Math.floor` for "how many full days are left." The success criterion says "at 60 days" — `daysRemaining <= threshold` with `Math.ceil` is correct: fires when 60 or fewer full days remain.
**Warning signs:** Integration test showing three emails fires four or two across 60-day simulation.

### Pitfall 5: Cron Not Stopped on Shutdown
**What goes wrong:** Jest/Vitest hangs after test suite because the cron task timer is still active.
**Why it happens:** node-cron holds a live timer reference unless `task.stop()` is called.
**How to avoid:** The `onClose` hook pattern in `log-cleanup.ts` handles this for production. In tests, either mock `node-cron` entirely or call `fastify.close()` in afterEach.
**Warning signs:** Test suite hangs after all tests pass.

### Pitfall 6: `metadata.expiresAt` type in TypeScript
**What goes wrong:** `tenantCredentials.metadata` is typed as `jsonb` (plain `object` / `unknown`) in the schema. Accessing `.expiresAt` requires a cast.
**Why it happens:** The Drizzle schema defines `metadata: jsonb('metadata').notNull().default({})` without a generic type argument — unlike `$type<ThemeConfig>()` used on the themes table.
**How to avoid:** Cast inline: `const meta = row.metadata as AppleCredentialMeta & { cert_alerts_sent?: number[] }`. Do NOT add a `$type<>` to the schema column — it would require changing the schema file and potentially conflicting with the union of Apple/Google/APNs metadata shapes.
**Warning signs:** TypeScript errors `Property 'expiresAt' does not exist on type 'unknown'`.

## Code Examples

### Threshold Check Loop

```typescript
// Source: derived from CONTEXT.md decision + standard JavaScript patterns
const THRESHOLDS = [60, 30, 7] as const;

for (const row of rows) {
  const meta = row.metadata as AppleCredentialMeta & { cert_alerts_sent?: number[] };
  const expiresAt = new Date(meta.expiresAt);
  const msRemaining = expiresAt.getTime() - Date.now();
  const daysRemaining = Math.ceil(msRemaining / (1000 * 60 * 60 * 24));

  const alertsSent = meta.cert_alerts_sent ?? [];

  for (const threshold of THRESHOLDS) {
    if (daysRemaining <= threshold && !alertsSent.includes(threshold)) {
      await sendOrWarn(fastify, transporter, {
        to: certAlertEmail,
        subject: `[WalletStudentID] Apple cert expiring in ${daysRemaining} days — ${meta.passTypeId} (${row.tenantName})`,
        text: [
          `Tenant: ${row.tenantName}`,
          `Pass Type ID: ${meta.passTypeId}`,
          `Expiry date: ${expiresAt.toISOString()}`,
          `Days remaining: ${daysRemaining}`,
        ].join('\n'),
      });

      // Append fired threshold to metadata — spread to avoid overwrite
      await fastify.db
        .update(tenantCredentials)
        .set({
          metadata: { ...meta, cert_alerts_sent: [...alertsSent, threshold] },
          updatedAt: new Date(),
        })
        .where(eq(tenantCredentials.id, row.id));

      // Update local copy so subsequent thresholds in same loop iteration see updated state
      alertsSent.push(threshold);
    }
  }
}
```

### Nodemailer Transporter Factory (with SMTP fallback)

```typescript
// Source: nodemailer official docs (https://nodemailer.com/smtp/)
import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';

interface SmtpConfig {
  host: string | undefined;
  port: string | undefined;
  user: string | undefined;
  pass: string | undefined;
}

function createTransporter(cfg: SmtpConfig): Transporter | null {
  if (!cfg.host || !cfg.port || !cfg.user || !cfg.pass) return null;
  return nodemailer.createTransport({
    host: cfg.host,
    port: parseInt(cfg.port, 10),
    secure: parseInt(cfg.port, 10) === 465,
    auth: { user: cfg.user, pass: cfg.pass },
  });
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| nodemailer ^6 (callback API) | nodemailer ^8 (Promise-native) | v6 → v8 migration | `await transporter.sendMail()` works without promisify |
| `@types/nodemailer` always required | Same — still required for v8 | No change | Must install devDependency |

**Deprecated/outdated:**
- `nodemailer.createTransport({ service: 'Gmail', ... })`: The `service` shorthand still works but is not recommended for production SMTP; use explicit `host`/`port` with `SMTP_HOST` env var per the locked decision.

## Open Questions

1. **`metadata.expiresAt` storage format — Date vs string**
   - What we know: `validateAppleP12` returns `expiresAt: Date`. `uploadAppleCredential` stores it as `{ expiresAt: certMeta.expiresAt }` directly in a JSONB insert. PostgreSQL/postgres.js serializes Date objects to ISO 8601 strings when inserting into JSONB.
   - What's unclear: Whether postgres.js or Drizzle re-hydrates the ISO string back to a Date on select, or returns a plain string.
   - Recommendation: Treat `metadata.expiresAt` as a string after database round-trip. Always wrap with `new Date(meta.expiresAt)` before date arithmetic. This is safe even if it is already a Date (the Date constructor accepts Date objects).

2. **Route placement for GET /v1/credentials/status**
   - What we know: The existing `credentials.ts` route file does not use `tenantAuth` (it uses `platformAdminKey` for all existing routes). The new status endpoint requires `tenantAuth`.
   - What's unclear: Whether to add `tenantAuth` to a scoped subset of `credentials.ts` or create a new route file.
   - Recommendation: Create `src/routes/v1/credential-status.ts` as a new route file registered with `tenantAuth` in its plugin scope, to avoid mixing auth strategies in one file. Register it in `app.ts` like `await fastify.register(credentialStatusPlugin, { prefix: '/v1' })`.

## Validation Architecture

### Test Framework

| Property | Value |
|----------|-------|
| Framework | Vitest ^4.0.18 |
| Config file | `vitest.config.ts` (project root) |
| Quick run command | `npx vitest run src/services/cert-alert.service.test.ts` |
| Full suite command | `npx vitest run` |

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| CERT-01 | `checkCertificates` sends email when `daysRemaining <= threshold` | unit | `npx vitest run src/services/cert-alert.service.test.ts -t "sends alert"` | Wave 0 |
| CERT-02 | No duplicate email when threshold already in `cert_alerts_sent` | unit | `npx vitest run src/services/cert-alert.service.test.ts -t "deduplication"` | Wave 0 |
| CERT-02 | Catch-up: multiple thresholds fire in same run if server was down | unit | `npx vitest run src/services/cert-alert.service.test.ts -t "catch-up"` | Wave 0 |
| CERT-03 | `GET /v1/credentials/status` returns `daysRemaining` and `alertsSent` | unit | `npx vitest run src/routes/v1/credential-status.test.ts` | Wave 0 |
| CERT-04 | When SMTP not configured, `log.warn` called instead of sending email | unit | `npx vitest run src/services/cert-alert.service.test.ts -t "fallback"` | Wave 0 |

### Sampling Rate

- **Per task commit:** `npx vitest run src/services/cert-alert.service.test.ts src/routes/v1/credential-status.test.ts`
- **Per wave merge:** `npx vitest run`
- **Phase gate:** Full suite green before `/gsd:verify-work`

### Wave 0 Gaps

- [ ] `src/services/cert-alert.service.test.ts` — covers CERT-01, CERT-02, CERT-04 (mock `fastify.db`, mock nodemailer transport)
- [ ] `src/routes/v1/credential-status.test.ts` — covers CERT-03 (mock `tenantAuth`, mock `fastify.db`)
- [ ] Install: `npm install nodemailer && npm install --save-dev @types/nodemailer`

## Sources

### Primary (HIGH confidence)

- Project codebase: `src/plugins/log-cleanup.ts`, `src/plugins/bulk-cleanup.ts` — exact cron plugin pattern
- Project codebase: `src/plugins/tenant-auth.ts` — tenantAuth middleware pattern
- Project codebase: `src/services/credential.service.ts` — JSONB metadata structure, `AppleCredentialMeta` type
- Project codebase: `src/db/schema.ts` — `tenantCredentials` table, `metadata` JSONB column type
- `package.json` — confirmed `node-cron@^4.2.1` installed, `nodemailer` NOT installed
- `npm show nodemailer version` — confirmed latest is 8.0.2

### Secondary (MEDIUM confidence)

- `npm show @types/nodemailer version` → 7.0.11 — types not bundled with nodemailer v8 (confirmed by npm registry check)
- WebSearch: nodemailer v8 TypeScript types — corroborated by DefinitelyTyped @types/nodemailer existence

### Tertiary (LOW confidence)

- None

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — node-cron confirmed installed; nodemailer version confirmed from npm registry; types situation confirmed
- Architecture: HIGH — patterns derived directly from existing project code (`log-cleanup.ts`, `bulk-cleanup.ts`, `tenant-auth.ts`)
- Pitfalls: HIGH — JSONB overwrite and date deserialization pitfalls derived from reading the actual Drizzle schema and service code

**Research date:** 2026-03-09
**Valid until:** 2026-04-09 (stable libraries; node-cron and nodemailer change slowly)
