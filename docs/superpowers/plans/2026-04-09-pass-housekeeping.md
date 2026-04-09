# Pass Housekeeping Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add automatic pass expiration, configurable auto-purge, and manual purge for expired/voided passes.

**Architecture:** Three independent components: (1) a cron plugin that marks overdue active passes as `expired` and enqueues Google Wallet state patches via pg-boss, (2) a cron plugin that hard-deletes expired/voided passes past a retention period, (3) admin API endpoints and UI for manual hard-delete of individual or bulk expired/voided passes.

**Tech Stack:** TypeScript, Fastify plugins, node-cron, pg-boss, Drizzle ORM, React (TanStack Router + React Query), Vitest

---

## File Structure

| Action | File | Responsibility |
|--------|------|----------------|
| Create | `src/plugins/pass-expiration.ts` | Cron: mark overdue active passes as expired, enqueue Google patches |
| Create | `src/plugins/pass-expiration.test.ts` | Tests for expiration cron |
| Create | `src/workers/expire-google.worker.ts` | pg-boss worker: patch Google objects to `EXPIRED` |
| Create | `src/workers/expire-google.worker.test.ts` | Tests for Google expiration worker |
| Create | `src/plugins/pass-purge.ts` | Cron: hard-delete old expired/voided passes |
| Create | `src/plugins/pass-purge.test.ts` | Tests for purge cron |
| Modify | `src/config.ts` | Add `PASS_PURGE_DAYS` env var |
| Modify | `src/app.ts` | Register new plugins + worker |
| Modify | `src/routes/admin-api/passes.ts` | Add purge + bulk-purge endpoints |
| Modify | `src/routes/admin-api/passes.test.ts` | Tests for purge endpoints |
| Modify | `admin/src/routes/_tenant/passes.$passId.tsx` | Add "Purge" button for expired/voided passes |
| Modify | `admin/src/routes/_tenant/passes.index.tsx` | Add "Purge" bulk action |
| Modify | `.env.example` | Document `PASS_PURGE_DAYS` |
| Modify | `README.md` | Add Scheduled Jobs section |
| Create | `CLAUDE.md` | Project-level instructions |

---

### Task 1: Add `PASS_PURGE_DAYS` config

**Files:**
- Modify: `src/config.ts:46-99`
- Modify: `.env.example:37-40`

- [ ] **Step 1: Add env var to config schema**

In `src/config.ts`, add `PASS_PURGE_DAYS` to the schema `properties` object (after `BULK_MAX_ITEMS`):

```typescript
    PASS_PURGE_DAYS: {
      type: 'number',
      default: 90,
    },
```

- [ ] **Step 2: Add to `AppConfig` interface**

In `src/config.ts`, add to the `AppConfig` interface (after `BULK_MAX_ITEMS: number;`):

```typescript
  PASS_PURGE_DAYS: number;
```

- [ ] **Step 3: Document in `.env.example`**

Add before the `# Optional` section at the end of `.env.example`:

```
# Days to retain expired/voided passes before auto-purge (0 = disabled, default: 90)
PASS_PURGE_DAYS=90
```

- [ ] **Step 4: Verify build**

Run: `npm run build:server`
Expected: Success — no type errors.

- [ ] **Step 5: Commit**

```bash
git add src/config.ts .env.example
git commit -m "feat: add PASS_PURGE_DAYS config (default 90)"
```

---

### Task 2: Pass expiration cron plugin

**Files:**
- Create: `src/plugins/pass-expiration.ts`
- Create: `src/plugins/pass-expiration.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/plugins/pass-expiration.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock node-cron so the scheduled callback can be captured and invoked manually
const mockSchedule = vi.fn();
vi.mock('node-cron', () => ({ default: { schedule: mockSchedule } }));

beforeEach(() => {
  vi.clearAllMocks();
});

describe('pass-expiration plugin', () => {
  it('registers a cron at 0 1 * * * and expires overdue passes', async () => {
    // Dynamic import after mocks are set up
    const { passExpirationPlugin } = await import('./pass-expiration.js');

    // Capture the cron callback
    let cronCallback: (() => Promise<void>) | undefined;
    mockSchedule.mockImplementation((_expr: string, cb: () => Promise<void>) => {
      cronCallback = cb;
      return { stop: vi.fn() };
    });

    // Build a minimal fastify mock
    const executeMock = vi.fn().mockResolvedValue([
      { id: 'pass-1', google_object_id: 'issuer/obj-1' },
      { id: 'pass-2', google_object_id: null },
    ]);
    const txMock = { execute: executeMock };
    const transactionMock = vi.fn(async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock));
    const sendMock = vi.fn().mockResolvedValue(undefined);

    const fastify = {
      db: { transaction: transactionMock },
      queue: { send: sendMock },
      log: { info: vi.fn(), error: vi.fn() },
      addHook: vi.fn(),
    };

    // Register the plugin (call the inner function directly)
    // fastify-plugin wraps the function; access the original via the plugin's Symbol
    await (passExpirationPlugin as any)(fastify, {});

    expect(mockSchedule).toHaveBeenCalledWith('0 1 * * *', expect.any(Function));

    // Invoke the cron callback
    await cronCallback!();

    // Should have run two SQL statements inside the transaction
    expect(transactionMock).toHaveBeenCalled();
    // Two execute calls: set_config + UPDATE...RETURNING
    expect(executeMock).toHaveBeenCalledTimes(2);

    // Should enqueue Google patches only for passes with google_object_id
    expect(sendMock).toHaveBeenCalledWith('expire-google-passes', {
      items: [{ passId: 'pass-1', googleObjectId: 'issuer/obj-1' }],
    });
  });

  it('does not enqueue Google job when no passes have googleObjectId', async () => {
    const { passExpirationPlugin } = await import('./pass-expiration.js');

    let cronCallback: (() => Promise<void>) | undefined;
    mockSchedule.mockImplementation((_expr: string, cb: () => Promise<void>) => {
      cronCallback = cb;
      return { stop: vi.fn() };
    });

    const executeMock = vi.fn().mockResolvedValue([
      { id: 'pass-1', google_object_id: null },
    ]);
    const txMock = { execute: executeMock };
    const transactionMock = vi.fn(async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock));
    const sendMock = vi.fn();

    const fastify = {
      db: { transaction: transactionMock },
      queue: { send: sendMock },
      log: { info: vi.fn(), error: vi.fn() },
      addHook: vi.fn(),
    };

    await (passExpirationPlugin as any)(fastify, {});
    await cronCallback!();

    expect(sendMock).not.toHaveBeenCalled();
  });

  it('registers an onClose hook to stop the cron', async () => {
    const { passExpirationPlugin } = await import('./pass-expiration.js');

    const stopMock = vi.fn();
    mockSchedule.mockReturnValue({ stop: stopMock });

    const addHookMock = vi.fn();
    const fastify = {
      db: {},
      queue: {},
      log: { info: vi.fn() },
      addHook: addHookMock,
    };

    await (passExpirationPlugin as any)(fastify, {});

    expect(addHookMock).toHaveBeenCalledWith('onClose', expect.any(Function));

    // Call the onClose handler
    const onCloseHandler = addHookMock.mock.calls.find((c: unknown[]) => c[0] === 'onClose')![1];
    await onCloseHandler();
    expect(stopMock).toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/plugins/pass-expiration.test.ts`
Expected: FAIL — module `./pass-expiration.js` not found.

- [ ] **Step 3: Write the implementation**

Create `src/plugins/pass-expiration.ts`:

```typescript
import fp from 'fastify-plugin';
import cron from 'node-cron';
import type { FastifyInstance } from 'fastify';
import { sql } from 'drizzle-orm';

async function passExpiration(fastify: FastifyInstance): Promise<void> {
  // Run daily at 1:00 AM — mark overdue active passes as expired
  const task = cron.schedule('0 1 * * *', async () => {
    try {
      const expired = await fastify.db.transaction(async (tx) => {
        await tx.execute(sql`SELECT set_config('app.tenant_id', '', TRUE)`);
        const rows = await tx.execute(sql`
          UPDATE passes
          SET status = 'expired', updated_at = NOW()
          WHERE status = 'active'
            AND (student_data->>'valid_until')::timestamptz <= NOW()
          RETURNING id, google_object_id
        `);
        return rows as Array<{ id: string; google_object_id: string | null }>;
      });

      fastify.log.info({ count: expired.length }, 'pass-expiration complete');

      // Enqueue Google Wallet state patches for passes with a Google object
      const googleItems = expired
        .filter((row) => row.google_object_id != null)
        .map((row) => ({ passId: row.id, googleObjectId: row.google_object_id! }));

      if (googleItems.length > 0) {
        await fastify.queue.send('expire-google-passes', { items: googleItems });
      }
    } catch (err) {
      fastify.log.error(err, 'pass-expiration failed');
    }
  });

  fastify.addHook('onClose', async () => {
    task.stop();
  });
}

export const passExpirationPlugin = fp(passExpiration, {
  name: 'pass-expiration',
  dependencies: ['database', 'queue'],
});
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/plugins/pass-expiration.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/plugins/pass-expiration.ts src/plugins/pass-expiration.test.ts
git commit -m "feat: add pass-expiration cron plugin"
```

---

### Task 3: Google expiration worker

**Files:**
- Create: `src/workers/expire-google.worker.ts`
- Create: `src/workers/expire-google.worker.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/workers/expire-google.worker.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../lib/signers/google.signer.js', () => ({
  walletPatch: vi.fn(),
}));

vi.mock('../db/schema.js', () => ({
  passes: {
    id: 'id',
    tenantId: 'tenantId',
    googleObjectId: 'googleObjectId',
    googleStatus: 'googleStatus',
  },
  tenantCredentials: {
    tenantId: 'tenantId',
    platform: 'platform',
    status: 'status',
  },
}));

vi.mock('drizzle-orm', () => ({
  eq: vi.fn((field: unknown, val: unknown) => ({ field, val })),
  and: vi.fn((...args: unknown[]) => args),
  sql: vi.fn((strings: TemplateStringsArray, ...values: unknown[]) => ({ sql: strings, values })),
}));

vi.mock('../lib/encryption.js', () => ({
  decryptFromDb: vi.fn(() =>
    Buffer.from(JSON.stringify({ client_email: 'sa@test.iam', private_key: 'fake-key' })),
  ),
}));

vi.mock('google-auth-library', () => ({
  JWT: vi.fn().mockImplementation(() => ({
    authorize: vi.fn().mockResolvedValue(undefined),
    credentials: { access_token: 'mock-token' },
  })),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe('processExpireGoogle', () => {
  it('patches each Google object to EXPIRED state', async () => {
    const { walletPatch } = await import('../lib/signers/google.signer.js');
    const { processExpireGoogle } = await import('./expire-google.worker.js');

    const items = [
      { passId: 'p1', googleObjectId: 'issuer/obj-1' },
      { passId: 'p2', googleObjectId: 'issuer/obj-2' },
    ];

    // Mock pass lookup to return tenant info
    const selectMock = vi.fn(() => {
      const result = Promise.resolve([{ tenantId: 'tenant-1' }]);
      const chain = {
        from: vi.fn(() => chain),
        where: vi.fn(() => chain),
        limit: vi.fn(() => chain),
        then: result.then.bind(result),
        catch: result.catch.bind(result),
        finally: result.finally.bind(result),
      };
      return chain;
    });

    // Mock tenant credential lookup
    const credResult = Promise.resolve([{ id: 'cred-1', encryptedBlob: Buffer.from('x') }]);
    const credSelectMock = vi.fn(() => {
      const chain = {
        from: vi.fn(() => chain),
        where: vi.fn(() => chain),
        limit: vi.fn(() => chain),
        then: credResult.then.bind(credResult),
        catch: credResult.catch.bind(credResult),
        finally: credResult.finally.bind(credResult),
      };
      return chain;
    });

    // Alternate between pass lookup and cred lookup
    let callIdx = 0;
    const db = {
      select: vi.fn(() => {
        const fn = callIdx % 2 === 0 ? selectMock : credSelectMock;
        callIdx++;
        return fn();
      }),
    };

    await processExpireGoogle(db as never, items, console);

    expect(vi.mocked(walletPatch)).toHaveBeenCalledTimes(2);
    expect(vi.mocked(walletPatch)).toHaveBeenCalledWith(
      '/genericObject/issuer%2Fobj-1',
      'mock-token',
      { state: 'EXPIRED' },
    );
    expect(vi.mocked(walletPatch)).toHaveBeenCalledWith(
      '/genericObject/issuer%2Fobj-2',
      'mock-token',
      { state: 'EXPIRED' },
    );
  });

  it('continues processing when one item fails', async () => {
    const { walletPatch } = await import('../lib/signers/google.signer.js');
    const { processExpireGoogle } = await import('./expire-google.worker.js');

    vi.mocked(walletPatch)
      .mockRejectedValueOnce(new Error('Google API error'))
      .mockResolvedValueOnce(200);

    const items = [
      { passId: 'p1', googleObjectId: 'issuer/obj-1' },
      { passId: 'p2', googleObjectId: 'issuer/obj-2' },
    ];

    const selectMock = vi.fn(() => {
      const result = Promise.resolve([{ tenantId: 'tenant-1' }]);
      const chain = {
        from: vi.fn(() => chain),
        where: vi.fn(() => chain),
        limit: vi.fn(() => chain),
        then: result.then.bind(result),
        catch: result.catch.bind(result),
        finally: result.finally.bind(result),
      };
      return chain;
    });

    const credResult = Promise.resolve([{ id: 'cred-1', encryptedBlob: Buffer.from('x') }]);
    const credSelectMock = vi.fn(() => {
      const chain = {
        from: vi.fn(() => chain),
        where: vi.fn(() => chain),
        limit: vi.fn(() => chain),
        then: credResult.then.bind(credResult),
        catch: credResult.catch.bind(credResult),
        finally: credResult.finally.bind(credResult),
      };
      return chain;
    });

    let callIdx = 0;
    const db = {
      select: vi.fn(() => {
        const fn = callIdx % 2 === 0 ? selectMock : credSelectMock;
        callIdx++;
        return fn();
      }),
    };

    const errorSpy = vi.fn();
    const logger = { info: vi.fn(), error: errorSpy };

    // Should not throw
    await processExpireGoogle(db as never, items, logger as never);

    // First item failed, second succeeded
    expect(vi.mocked(walletPatch)).toHaveBeenCalledTimes(2);
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/workers/expire-google.worker.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write the implementation**

Create `src/workers/expire-google.worker.ts`:

```typescript
import pLimit from 'p-limit';
import { eq, and } from 'drizzle-orm';
import { JWT } from 'google-auth-library';
import type { FastifyInstance } from 'fastify';
import { walletPatch } from '../lib/signers/google.signer.js';
import { passes, tenantCredentials } from '../db/schema.js';
import { decryptFromDb } from '../lib/encryption.js';

interface ExpireGoogleItem {
  passId: string;
  googleObjectId: string;
}

interface ExpireGooglePayload {
  items: ExpireGoogleItem[];
}

type DB = FastifyInstance['db'];
type Logger = { info: (obj: unknown, msg?: string) => void; error: (obj: unknown, msg?: string) => void };

/**
 * Process a batch of expired passes — patch each Google Wallet object to state EXPIRED.
 * Exported for testability; the pg-boss worker handler calls this.
 */
export async function processExpireGoogle(
  db: DB,
  items: ExpireGoogleItem[],
  log: Logger,
): Promise<void> {
  const limit = pLimit(5);

  // Cache tokens per tenant to avoid re-authorizing for every pass
  const tokenCache = new Map<string, string>();

  await Promise.allSettled(
    items.map((item) =>
      limit(async () => {
        try {
          // Look up the pass to find its tenant
          const passRows = await db
            .select({ tenantId: passes.tenantId })
            .from(passes)
            .where(eq(passes.id, item.passId))
            .limit(1);

          if (passRows.length === 0) return;
          const tenantId = passRows[0].tenantId;

          // Get or create access token for this tenant
          let accessToken = tokenCache.get(tenantId);
          if (!accessToken) {
            const credRows = await db
              .select()
              .from(tenantCredentials)
              .where(
                and(
                  eq(tenantCredentials.tenantId, tenantId),
                  eq(tenantCredentials.platform, 'google'),
                  eq(tenantCredentials.status, 'active'),
                ),
              )
              .limit(1);

            if (credRows.length === 0) return;

            const decrypted = decryptFromDb(credRows[0]).toString('utf8');
            const sa = JSON.parse(decrypted) as { client_email: string; private_key: string };
            const jwtClient = new JWT({
              email: sa.client_email,
              key: sa.private_key,
              scopes: ['https://www.googleapis.com/auth/wallet_object.issuer'],
            });
            await jwtClient.authorize();
            accessToken = jwtClient.credentials.access_token!;
            tokenCache.set(tenantId, accessToken);
          }

          await walletPatch(
            `/genericObject/${encodeURIComponent(item.googleObjectId)}`,
            accessToken,
            { state: 'EXPIRED' },
          );
        } catch (err) {
          log.error(err, `expire-google: failed to patch ${item.googleObjectId}`);
        }
      }),
    ),
  );
}

/**
 * Register the expire-google-passes pg-boss worker.
 */
export async function registerExpireGoogleWorker(fastify: FastifyInstance): Promise<void> {
  await fastify.queue.createQueue('expire-google-passes');

  await fastify.queue.work('expire-google-passes', async (job) => {
    const payload = (job[0] as { data: ExpireGooglePayload }).data;
    fastify.log.info({ count: payload.items.length }, 'expire-google-passes: processing batch');
    await processExpireGoogle(fastify.db, payload.items, fastify.log);
    fastify.log.info('expire-google-passes: batch complete');
  });
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/workers/expire-google.worker.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/workers/expire-google.worker.ts src/workers/expire-google.worker.test.ts
git commit -m "feat: add expire-google pg-boss worker"
```

---

### Task 4: Pass purge cron plugin

**Files:**
- Create: `src/plugins/pass-purge.ts`
- Create: `src/plugins/pass-purge.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/plugins/pass-purge.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockSchedule = vi.fn();
vi.mock('node-cron', () => ({ default: { schedule: mockSchedule } }));

beforeEach(() => {
  vi.clearAllMocks();
});

describe('pass-purge plugin', () => {
  it('registers a cron at 0 2 * * * and deletes old expired/voided passes', async () => {
    const { passPurgePlugin } = await import('./pass-purge.js');

    let cronCallback: (() => Promise<void>) | undefined;
    mockSchedule.mockImplementation((_expr: string, cb: () => Promise<void>) => {
      cronCallback = cb;
      return { stop: vi.fn() };
    });

    const executeMock = vi.fn().mockResolvedValue({ length: 5 });
    const txMock = { execute: executeMock };
    const transactionMock = vi.fn(async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock));
    const deleteMock = vi.fn(() => ({
      where: vi.fn().mockResolvedValue({ length: 5 }),
    }));

    const fastify = {
      db: { transaction: transactionMock, delete: deleteMock },
      config: { PASS_PURGE_DAYS: 90 },
      log: { info: vi.fn(), error: vi.fn() },
      addHook: vi.fn(),
    };

    await (passPurgePlugin as any)(fastify, {});

    expect(mockSchedule).toHaveBeenCalledWith('0 2 * * *', expect.any(Function));

    await cronCallback!();

    expect(transactionMock).toHaveBeenCalled();
    // Two execute calls: set_config + DELETE
    expect(executeMock).toHaveBeenCalledTimes(2);
  });

  it('skips purge when PASS_PURGE_DAYS is 0', async () => {
    const { passPurgePlugin } = await import('./pass-purge.js');

    let cronCallback: (() => Promise<void>) | undefined;
    mockSchedule.mockImplementation((_expr: string, cb: () => Promise<void>) => {
      cronCallback = cb;
      return { stop: vi.fn() };
    });

    const transactionMock = vi.fn();
    const fastify = {
      db: { transaction: transactionMock },
      config: { PASS_PURGE_DAYS: 0 },
      log: { info: vi.fn(), error: vi.fn() },
      addHook: vi.fn(),
    };

    await (passPurgePlugin as any)(fastify, {});
    await cronCallback!();

    // Transaction should not be called when disabled
    expect(transactionMock).not.toHaveBeenCalled();
    expect(fastify.log.info).toHaveBeenCalledWith('pass-purge disabled (PASS_PURGE_DAYS=0)');
  });

  it('registers an onClose hook to stop the cron', async () => {
    const { passPurgePlugin } = await import('./pass-purge.js');

    const stopMock = vi.fn();
    mockSchedule.mockReturnValue({ stop: stopMock });

    const addHookMock = vi.fn();
    const fastify = {
      db: {},
      config: { PASS_PURGE_DAYS: 90 },
      log: { info: vi.fn() },
      addHook: addHookMock,
    };

    await (passPurgePlugin as any)(fastify, {});

    const onCloseHandler = addHookMock.mock.calls.find((c: unknown[]) => c[0] === 'onClose')![1];
    await onCloseHandler();
    expect(stopMock).toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/plugins/pass-purge.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write the implementation**

Create `src/plugins/pass-purge.ts`:

```typescript
import fp from 'fastify-plugin';
import cron from 'node-cron';
import type { FastifyInstance } from 'fastify';
import { sql } from 'drizzle-orm';

async function passPurge(fastify: FastifyInstance): Promise<void> {
  // Run daily at 2:00 AM — hard-delete expired/voided passes older than retention period
  const task = cron.schedule('0 2 * * *', async () => {
    const days = fastify.config.PASS_PURGE_DAYS;

    if (days === 0) {
      fastify.log.info('pass-purge disabled (PASS_PURGE_DAYS=0)');
      return;
    }

    try {
      const result = await fastify.db.transaction(async (tx) => {
        await tx.execute(sql`SELECT set_config('app.tenant_id', '', TRUE)`);
        return tx.execute(sql`
          DELETE FROM passes
          WHERE status IN ('expired', 'voided')
            AND updated_at <= NOW() - MAKE_INTERVAL(days => ${days})
        `);
      });

      const count = Array.isArray(result) ? result.length : 0;
      fastify.log.info({ count }, 'pass-purge complete');
    } catch (err) {
      fastify.log.error(err, 'pass-purge failed');
    }
  });

  fastify.log.info(
    `pass-purge cron registered (daily at 02:00, TTL ${fastify.config.PASS_PURGE_DAYS}d)`,
  );

  fastify.addHook('onClose', async () => {
    task.stop();
  });
}

export const passPurgePlugin = fp(passPurge, {
  name: 'pass-purge',
  dependencies: ['database', '@fastify/env'],
});
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/plugins/pass-purge.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/plugins/pass-purge.ts src/plugins/pass-purge.test.ts
git commit -m "feat: add pass-purge cron plugin"
```

---

### Task 5: Register new plugins and worker in `app.ts`

**Files:**
- Modify: `src/app.ts:22-24,198-205,241-244`

- [ ] **Step 1: Add imports**

Add after the existing cleanup plugin imports (after line 24 `import { certCheckPlugin }`):

```typescript
import { passExpirationPlugin } from './plugins/pass-expiration.js';
import { passPurgePlugin } from './plugins/pass-purge.js';
import { registerExpireGoogleWorker } from './workers/expire-google.worker.js';
```

- [ ] **Step 2: Register cron plugins**

Add after the cert-check registration (after line 205):

```typescript
  // Pass expiration cron (mark overdue active passes as expired, daily at 01:00)
  await fastify.register(passExpirationPlugin);

  // Pass purge cron (hard-delete old expired/voided passes, daily at 02:00)
  await fastify.register(passPurgePlugin);
```

- [ ] **Step 3: Register the expire-google worker**

Add the `registerExpireGoogleWorker` call inside the existing `onReady` hook (after `registerBulkWorkers`):

```typescript
  fastify.addHook('onReady', async () => {
    await registerBulkWorkers(fastify);
    await registerExpireGoogleWorker(fastify);
  });
```

- [ ] **Step 4: Verify build**

Run: `npm run build:server`
Expected: Success.

- [ ] **Step 5: Commit**

```bash
git add src/app.ts
git commit -m "feat: register pass-expiration, pass-purge plugins and expire-google worker"
```

---

### Task 6: Admin API purge endpoints

**Files:**
- Modify: `src/routes/admin-api/passes.ts:137-194`
- Modify: `src/routes/admin-api/passes.test.ts`

- [ ] **Step 1: Write the failing tests**

Add the following to the end of `src/routes/admin-api/passes.test.ts`:

```typescript
// ---------------------------------------------------------------------------
// PURGE-01: Hard-delete expired/voided pass
// PURGE-02: Bulk purge
// ---------------------------------------------------------------------------

const MOCK_PASS_EXPIRED = {
  ...MOCK_PASS_1,
  id: 'pass-uuid-expired',
  status: 'expired',
};

describe('DELETE /admin/api/passes/:id/purge', () => {
  it('PURGE-01: returns 204 for expired pass', async () => {
    const deleteMock = vi.fn(() => ({
      where: vi.fn().mockResolvedValue([{ id: 'pass-uuid-expired' }]),
    }));
    const db = {
      ...makeDbMock([[MOCK_PASS_EXPIRED]]),
      delete: deleteMock,
    };
    const app = await buildApp('tenant_admin', 'tenant-uuid', db as any)();

    const res = await app.inject({
      method: 'DELETE',
      url: '/admin/api/passes/pass-uuid-expired/purge',
    });

    expect(res.statusCode).toBe(204);
  });

  it('PURGE-01: returns 204 for voided pass', async () => {
    const deleteMock = vi.fn(() => ({
      where: vi.fn().mockResolvedValue([{ id: 'pass-uuid-voided' }]),
    }));
    const db = {
      ...makeDbMock([[MOCK_PASS_VOIDED]]),
      delete: deleteMock,
    };
    const app = await buildApp('tenant_admin', 'tenant-uuid', db as any)();

    const res = await app.inject({
      method: 'DELETE',
      url: '/admin/api/passes/pass-uuid-voided/purge',
    });

    expect(res.statusCode).toBe(204);
  });

  it('PURGE-01: returns 409 for active pass', async () => {
    const db = makeDbMock([[MOCK_PASS_1]]);
    const app = await buildApp('tenant_admin', 'tenant-uuid', db)();

    const res = await app.inject({
      method: 'DELETE',
      url: '/admin/api/passes/pass-uuid-1/purge',
    });

    expect(res.statusCode).toBe(409);
    const body = JSON.parse(res.body);
    expect(body.error.code).toBe('CONFLICT');
  });

  it('PURGE-01: returns 404 for missing pass', async () => {
    const db = makeDbMock([[]]);
    const app = await buildApp('tenant_admin', 'tenant-uuid', db)();

    const res = await app.inject({
      method: 'DELETE',
      url: '/admin/api/passes/nonexistent/purge',
    });

    expect(res.statusCode).toBe(404);
  });
});

describe('POST /admin/api/passes/bulk-purge', () => {
  it('PURGE-02: purges eligible passes and skips active', async () => {
    const deleteMock = vi.fn(() => ({
      where: vi.fn().mockResolvedValue([{ id: 'pass-uuid-expired' }]),
    }));
    const db = {
      ...makeDbMock([[MOCK_PASS_EXPIRED, MOCK_PASS_1]]),
      delete: deleteMock,
    };
    const app = await buildApp('tenant_admin', 'tenant-uuid', db as any)();

    const res = await app.inject({
      method: 'POST',
      url: '/admin/api/passes/bulk-purge',
      payload: { ids: ['pass-uuid-expired', 'pass-uuid-1'] },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.purged).toBe(1);
    expect(body.skipped).toBe(1);
  });

  it('PURGE-02: rejects empty ids array', async () => {
    const db = makeDbMock([]);
    const app = await buildApp('tenant_admin', 'tenant-uuid', db)();

    const res = await app.inject({
      method: 'POST',
      url: '/admin/api/passes/bulk-purge',
      payload: { ids: [] },
    });

    expect(res.statusCode).toBe(400);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/routes/admin-api/passes.test.ts`
Expected: FAIL — routes not defined.

- [ ] **Step 3: Add purge endpoint to admin API**

In `src/routes/admin-api/passes.ts`, add the following two routes after the `DELETE /passes/:id` route (after line 153):

```typescript
  // DELETE /passes/:id/purge — hard-delete an expired or voided pass
  fastify.delete('/passes/:id/purge', {
    schema: {
      response: {
        204: { type: 'null', description: 'No content' },
        404: { $ref: 'ErrorResponse#' },
        409: { $ref: 'ErrorResponse#' },
      },
    },
  }, async (request, reply) => {
    const tenantId = request.adminSession!.tenant_id!;
    const { id } = request.params as { id: string };

    const rows = await fastify.db
      .select()
      .from(passes)
      .where(and(eq(passes.id, id), eq(passes.tenantId, tenantId)));

    if (rows.length === 0) {
      return reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Pass not found' } });
    }

    const pass = rows[0];
    if (pass.status === 'active') {
      return reply.code(409).send({
        error: { code: 'CONFLICT', message: 'Only expired or voided passes can be purged' },
      });
    }

    await fastify.db.delete(passes).where(eq(passes.id, id));

    return reply.code(204).send();
  });

  // POST /passes/bulk-purge — hard-delete multiple expired/voided passes
  fastify.post('/passes/bulk-purge', {
    schema: {
      body: {
        type: 'object',
        required: ['ids'],
        properties: {
          ids: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 25 },
        },
        additionalProperties: false,
      },
      response: {
        200: {
          type: 'object',
          properties: {
            purged: { type: 'integer' },
            skipped: { type: 'integer' },
          },
          required: ['purged', 'skipped'],
        },
      },
    },
  }, async (request, reply) => {
    const tenantId = request.adminSession!.tenant_id!;
    const { ids } = request.body as { ids: string[] };

    // Load all passes in one query
    const rows = await fastify.db
      .select()
      .from(passes)
      .where(and(eq(passes.tenantId, tenantId), inArray(passes.id, ids)));

    const passMap = new Map(rows.map((r) => [r.id, r]));

    let purged = 0;
    let skipped = 0;

    for (const id of ids) {
      const pass = passMap.get(id);
      if (!pass || pass.status === 'active') {
        skipped++;
        continue;
      }
      try {
        await fastify.db.delete(passes).where(eq(passes.id, id));
        purged++;
      } catch {
        skipped++;
      }
    }

    return reply.code(200).send({ purged, skipped });
  });
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/routes/admin-api/passes.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/routes/admin-api/passes.ts src/routes/admin-api/passes.test.ts
git commit -m "feat: add admin API purge and bulk-purge endpoints"
```

---

### Task 7: Admin UI — Purge button on pass detail page

**Files:**
- Modify: `admin/src/routes/_tenant/passes.$passId.tsx:101-106,362-379,436-462`

- [ ] **Step 1: Add purge dialog state**

In `passes.$passId.tsx`, add after the `deleteOpen`/`reissueOpen` state declarations (after line 106):

```typescript
  const [purgeOpen, setPurgeOpen] = useState(false);
```

- [ ] **Step 2: Add purge mutation**

Add after the `reissueMutation` (after line 184):

```typescript
  const purgeMutation = useMutation({
    mutationFn: () => apiFetch(`/admin/api/passes/${passId}/purge`, { method: 'DELETE' }),
    onSuccess: () => void navigate({ to: '/passes' }),
    onError: (err: Error) => toast.error(`Purge failed: ${err.message}`),
  });
```

- [ ] **Step 3: Add Purge button to actions section**

In the actions `<section>` (around line 362-379), add the Purge button after the existing Delete button, conditional on pass status:

```typescript
          <section className="flex gap-3">
            <Button
              variant="default"
              disabled={reissueMutation.isPending}
              onClick={() => reissueMutation.mutate()}
            >
              <ExternalLink className="h-4 w-4" />
              {reissueMutation.isPending ? 'Loading...' : 'Reissue Links'}
            </Button>
            <Button
              variant="destructive"
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 className="h-4 w-4" />
              Delete
            </Button>
            {(pass.status === 'expired' || pass.status === 'voided') && (
              <Button
                variant="destructive"
                onClick={() => setPurgeOpen(true)}
              >
                <Trash2 className="h-4 w-4" />
                Purge
              </Button>
            )}
          </section>
```

- [ ] **Step 4: Add purge confirmation dialog**

Add after the reissue links dialog (before the closing `</div>` of the component, around line 515):

```typescript
      {/* Purge confirmation dialog */}
      <Dialog open={purgeOpen} onOpenChange={setPurgeOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Purge Pass</DialogTitle>
            <DialogDescription>
              Permanently remove this pass record? This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setPurgeOpen(false)}
              disabled={purgeMutation.isPending}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={purgeMutation.isPending}
              onClick={() => purgeMutation.mutate()}
            >
              {purgeMutation.isPending ? 'Purging...' : 'Purge'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
```

- [ ] **Step 5: Verify admin build**

Run: `npm run build:admin`
Expected: Success.

- [ ] **Step 6: Commit**

```bash
git add admin/src/routes/_tenant/passes.\$passId.tsx
git commit -m "feat(admin): add Purge button to pass detail page"
```

---

### Task 8: Admin UI — Bulk purge on passes list page

**Files:**
- Modify: `admin/src/routes/_tenant/passes.index.tsx:4,52-55,146-147,171-213,508-533,555-573`

- [ ] **Step 1: Add Trash2 icon import**

In `passes.index.tsx` line 4, add `Trash2` to the lucide-react imports:

```typescript
import { ChevronUp, ChevronDown, Search, CreditCard, Send, Ban, ChevronLeft, ChevronRight, Check, X, Trash2 } from 'lucide-react';
```

- [ ] **Step 2: Add `BulkPurgeResponse` type and dialog state**

Add after the `BulkActionResponse` interface (after line 55):

```typescript
interface BulkPurgeResponse {
  purged: number;
  skipped: number;
}
```

Add after the `bulkVoidOpen` state (after line 147):

```typescript
  const [bulkPurgeOpen, setBulkPurgeOpen] = useState(false);
```

- [ ] **Step 3: Add bulk purge mutation**

Add after the `bulkPushMutation` (after line 211):

```typescript
  const bulkPurgeMutation = useMutation({
    mutationFn: (ids: string[]) =>
      apiFetch<BulkPurgeResponse>('/admin/api/passes/bulk-purge', {
        method: 'POST',
        body: JSON.stringify({ ids }),
      }),
    onSuccess: (data) => {
      setBulkPurgeOpen(false);
      setSelectedIds(new Set());
      const msg = data.skipped > 0
        ? `Purged ${data.purged} passes, ${data.skipped} skipped`
        : `Purged ${data.purged} passes`;
      toast.success(msg);
      void queryClient.invalidateQueries({ queryKey: ['tenant', 'passes'] });
    },
    onError: (err: Error) => {
      setBulkPurgeOpen(false);
      toast.error(`Bulk purge failed: ${err.message}`);
    },
  });
```

- [ ] **Step 4: Update `isBulkPending` to include purge mutation**

Update line 213:

```typescript
  const isBulkPending = bulkVoidMutation.isPending || bulkPushMutation.isPending || bulkPurgeMutation.isPending;
```

- [ ] **Step 5: Compute whether all selected passes are purgeable**

Add after the `isBulkPending` line:

```typescript
  const allSelectedPurgeable = selectedIds.size > 0 && [...selectedIds].every((id) => {
    const pass = passes.find((p) => p.id === id);
    return pass && (pass.status === 'expired' || pass.status === 'voided');
  });
```

Note: this uses the `passes` variable which is declared later at line 285. Move this computation after line 285 instead. Actually, since it depends on `passes` which is derived from `data`, place it after line 285:

```typescript
  const passes = data?.passes ?? [];
  const total  = data?.total  ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / LIMIT));
  const hasSearch  = q.trim() !== '' || status !== '' || themeId !== '';

  const allSelectedPurgeable = selectedIds.size > 0 && [...selectedIds].every((id) => {
    const p = passes.find((row) => row.id === id);
    return p && (p.status === 'expired' || p.status === 'voided');
  });
```

- [ ] **Step 6: Add Purge button to floating bulk action bar**

In the floating bulk action bar (around line 512), add the Purge button after the Void button:

```typescript
                <Button
                  size="sm"
                  className="bg-rose-600 hover:bg-rose-700 text-white shadow-none"
                  disabled={isBulkPending}
                  onClick={() => setBulkVoidOpen(true)}
                >
                  <Ban className="h-3.5 w-3.5" />
                  Void Selected
                </Button>
                {allSelectedPurgeable && (
                  <Button
                    size="sm"
                    className="bg-rose-800 hover:bg-rose-900 text-white shadow-none"
                    disabled={isBulkPending}
                    onClick={() => setBulkPurgeOpen(true)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Purge Selected
                  </Button>
                )}
```

- [ ] **Step 7: Add bulk purge confirmation dialog**

Add after the bulk void confirmation dialog (after line 573):

```typescript
          {/* Bulk purge confirmation */}
          <Dialog open={bulkPurgeOpen} onOpenChange={setBulkPurgeOpen}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Purge Selected Passes</DialogTitle>
                <DialogDescription>
                  Permanently remove {selectedIds.size} pass records? This cannot be undone.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="outline" onClick={() => setBulkPurgeOpen(false)} disabled={bulkPurgeMutation.isPending}>
                  Cancel
                </Button>
                <Button variant="destructive" onClick={() => bulkPurgeMutation.mutate([...selectedIds])} disabled={bulkPurgeMutation.isPending}>
                  {bulkPurgeMutation.isPending ? 'Purging...' : 'Purge'}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
```

- [ ] **Step 8: Verify admin build**

Run: `npm run build:admin`
Expected: Success.

- [ ] **Step 9: Commit**

```bash
git add admin/src/routes/_tenant/passes.index.tsx
git commit -m "feat(admin): add bulk Purge action to passes list"
```

---

### Task 9: Update README.md and create CLAUDE.md

**Files:**
- Modify: `README.md`
- Create: `CLAUDE.md`

- [ ] **Step 1: Add Scheduled Jobs section to README.md**

Add after the "## API" section at the end of `README.md`:

```markdown
## Scheduled Jobs

The server runs several background cron jobs:

| Job | Schedule | Purpose |
|-----|----------|---------|
| `log-cleanup` | 03:00 daily | Delete `device_logs` older than 30 days |
| `bulk-cleanup` | 04:00 daily | Delete `bulk_jobs` older than 24 hours |
| `cert-check` | 05:00 daily | Check certificate expiry, send alert emails |
| `pass-expiration` | 01:00 daily | Mark active passes as `expired` when `valid_until` elapses; patch Google Wallet state |
| `pass-purge` | 02:00 daily | Hard-delete expired/voided passes older than `PASS_PURGE_DAYS` (default 90, `0` = disabled) |
```

- [ ] **Step 2: Create CLAUDE.md**

Create `CLAUDE.md` at the project root:

```markdown
# CLAUDE.md

## Project
Multi-tenant Fastify API + React admin SPA for generating Apple Wallet (.pkpass) and Google Wallet passes for student IDs.

## Stack
- **Server:** TypeScript, Fastify, Drizzle ORM, PostgreSQL, pg-boss (job queue), node-cron
- **Admin SPA:** React, TanStack Router, TanStack Query, Tailwind CSS, shadcn/ui
- **Build:** tsup (server), Vite (admin)
- **Test:** Vitest

## Commands
- `npm run dev` — start API server with hot-reload
- `npm run dev -w admin` — start admin SPA dev server
- `npm run build:all` — build server + admin for production
- `npm run build:server` — build server only
- `npm run build:admin` — build admin only
- `npm test` — run all tests
- `npm run db:migrate` — run Drizzle migrations
- `npm run db:generate` — generate migration from schema changes

## Conventions
- Fastify plugins use `fastify-plugin` wrapper with explicit `dependencies`
- Cron jobs live in `src/plugins/` as Fastify plugins using `node-cron`
- API routes live in `src/routes/` grouped by namespace (v1, admin-api, apple-wallet, google-wallet)
- Tests are co-located: `foo.ts` → `foo.test.ts`
- Admin routes use TanStack Router file-based routing in `admin/src/routes/`
- Commit messages are in English
```

- [ ] **Step 3: Verify full build**

Run: `npm run build:all`
Expected: Success.

- [ ] **Step 4: Commit**

```bash
git add README.md CLAUDE.md
git commit -m "docs: add scheduled jobs to README, create CLAUDE.md"
```

---

### Task 10: Final verification

- [ ] **Step 1: Run full test suite**

Run: `npm test`
Expected: All tests pass.

- [ ] **Step 2: Run full build**

Run: `npm run build:all`
Expected: Success.

- [ ] **Step 3: Verify no lint errors**

Run: `npx tsc --noEmit` (if available) or check for any TypeScript errors in the build output.

- [ ] **Step 4: Final commit (if any fixes needed)**

If any adjustments were needed, commit them:

```bash
git add -A
git commit -m "fix: address issues from final verification"
```
