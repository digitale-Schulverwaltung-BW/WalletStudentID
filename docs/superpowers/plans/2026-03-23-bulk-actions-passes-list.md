# Bulk Actions on Passes List — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add multi-select checkboxes to the tenant admin passes list with bulk "Push to Devices" and "Void Selected" actions.

**Architecture:** Extract push logic from `updatePass` into a reusable `pushPassToDevices` helper in `pass.service.ts`. Add two new POST endpoints (`bulk-void`, `bulk-push`) in `admin-api/passes.ts`. Frontend adds checkbox column, selection state, floating action bar, and confirmation dialogs to `passes.index.tsx`.

**Tech Stack:** TypeScript, Fastify, Drizzle ORM, React, TanStack Router/Query, shadcn/ui

**Spec:** `docs/superpowers/specs/2026-03-23-bulk-actions-passes-list-design.md`

---

### Task 1: Extract `pushPassToDevices` helper from `updatePass`

**Files:**
- Modify: `src/services/pass.service.ts:549-616` (extract push logic)
- Test: `src/services/pass.service.test.ts`

- [ ] **Step 1: Create the `pushPassToDevices` function**

Add this exported function above `updatePass` in `src/services/pass.service.ts`. It extracts the APNs + Google push logic from `updatePass` lines 549-616, but takes a pre-loaded `themeConfig` instead of loading the theme internally:

```typescript
/**
 * Push a pass update to Apple and Google devices. Does NOT modify student data.
 * Touches updatedAt only after successful push.
 * Throws AppError('PASS_VOIDED') if pass is voided.
 */
export async function pushPassToDevices(
  db: FastifyInstance['db'],
  pass: typeof passes.$inferSelect,
  tenantId: string,
  config: FastifyInstance['config'],
  themeConfig: ThemeConfig,
): Promise<void> {
  if (pass.status === 'voided') {
    throw new AppError('PASS_VOIDED', 'Pass is voided and cannot be pushed', 409);
  }

  const studentData = pass.studentData as StudentData;
  let pushed = false;

  // Google walletPatch with rebuilt textModulesData
  if (pass.googleStatus === 'success' && pass.googleObjectId) {
    const googleCreds = await loadGoogleCredentials(db as Database, tenantId);
    if (googleCreds) {
      const jwtClient = new JWT({
        email: googleCreds.serviceAccountEmail,
        key: googleCreds.serviceAccountPrivateKey,
        scopes: ['https://www.googleapis.com/auth/wallet_object.issuer'],
      });
      await jwtClient.authorize();
      const accessToken = jwtClient.credentials.access_token!;
      const textModulesData = buildTextModulesForPatch(studentData as CreatePassInput['student'], themeConfig);
      await walletPatch(
        `/genericObject/${encodeURIComponent(pass.googleObjectId)}`,
        accessToken,
        { textModulesData: textModulesData.length > 0 ? textModulesData : undefined },
      );
      pushed = true;
    }
  }

  // APNs push
  if (pass.appleStatus === 'success') {
    const [apnsCred] = await (db as Database)
      .select()
      .from(tenantCredentials)
      .where(and(
        eq(tenantCredentials.tenantId, tenantId),
        eq(tenantCredentials.platform, 'apple-apns'),
        eq(tenantCredentials.status, 'active'),
      ))
      .limit(1);

    if (apnsCred) {
      const decryptedBuf = decryptFromDb(apnsCred);
      const p8KeyBase64 = decryptedBuf.toString('utf8');
      const p8Key = Buffer.from(p8KeyBase64, 'base64');
      const apnsMeta = apnsCred.metadata as { keyId: string; teamId: string };

      await apnsService.sendPassUpdatesToAllDevices(
        db as Database,
        pass.id,
        tenantId,
        p8Key,
        apnsMeta.keyId,
        apnsMeta.teamId,
      );
      pushed = true;
    }
  }

  // Touch updatedAt only after successful push
  if (pushed) {
    await withTenant(db, tenantId, async (tx) => {
      return (tx as { update: (t: unknown) => { set: (v: unknown) => { where: (c: unknown) => Promise<unknown> } } })
        .update(passes)
        .set({ updatedAt: new Date() })
        .where(eq(passes.id, pass.id));
    });
  }
}
```

- [ ] **Step 2: Refactor `updatePass` to use `pushPassToDevices`**

Replace lines 549-616 of `updatePass` (the fire-and-forget APNs + Google sections) with:

```typescript
  // 4. Fire-and-forget: push to Apple/Google devices
  const passCopy = { ...pass, studentData: updatedStudentData };
  void (async () => {
    try {
      const theme = await getTheme(db, tenantId, pass.themeId);
      await pushPassToDevices(db, passCopy, tenantId, config, theme.config);
    } catch (err) {
      console.error('[pass.service] updatePass push failed:', err);
    }
  })();
```

Note: `updatedAt` is already set in step 3 of `updatePass` (line 545), so the `pushPassToDevices` `updatedAt` touch is redundant but harmless (idempotent timestamp).

- [ ] **Step 3: Export `pushPassToDevices` from the module**

Verify that `pushPassToDevices` is in the export list. It needs to be importable by `admin-api/passes.ts`.

- [ ] **Step 4: Run existing tests to verify no regression**

Run: `npx vitest run src/services/pass.service.test.ts`
Expected: All 6 tests pass (the refactor should not change behavior).

- [ ] **Step 5: Commit**

```bash
git add src/services/pass.service.ts
git commit -m "refactor: extract pushPassToDevices helper from updatePass"
```

---

### Task 2: Add `POST /admin/api/passes/bulk-void` endpoint

**Files:**
- Modify: `src/routes/admin-api/passes.ts` (add endpoint after DELETE)
- Modify: `src/routes/admin-api/passes.test.ts` (add tests)

- [ ] **Step 1: Write failing tests for bulk-void**

Add to `src/routes/admin-api/passes.test.ts`. The test file uses `buildApp(role, tenantId, db)` which returns an async factory — call it as `const app = await buildApp('tenant_admin', 'tenant-uuid', db)()`. No auth headers needed — `buildApp` injects `adminSession` via hook.

Import `NotFoundError` for the failure test:

```typescript
const { NotFoundError } = await import('../../lib/errors.js');
```

```typescript
// BULK-01: POST /admin/api/passes/bulk-void
describe('POST /admin/api/passes/bulk-void', () => {
  it('BULK-01: returns succeeded/failed counts', async () => {
    vi.mocked(voidPass).mockResolvedValue(undefined as never);
    const db = makeDbMock([]);
    const app = await buildApp('tenant_admin', 'tenant-uuid', db)();

    const res = await app.inject({
      method: 'POST',
      url: '/admin/api/passes/bulk-void',
      payload: { ids: ['pass-1', 'pass-2'] },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body).toEqual({ succeeded: 2, failed: 0 });
    expect(vi.mocked(voidPass)).toHaveBeenCalledTimes(2);
  });

  it('BULK-01: counts failed passes without aborting', async () => {
    const { NotFoundError } = await import('../../lib/errors.js');
    vi.mocked(voidPass)
      .mockResolvedValueOnce(undefined as never)
      .mockRejectedValueOnce(new NotFoundError('PASS_NOT_FOUND', 'Pass not found'));
    const db = makeDbMock([]);
    const app = await buildApp('tenant_admin', 'tenant-uuid', db)();

    const res = await app.inject({
      method: 'POST',
      url: '/admin/api/passes/bulk-void',
      payload: { ids: ['pass-ok', 'pass-missing'] },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body).toEqual({ succeeded: 1, failed: 1 });
  });

  it('BULK-01: rejects empty ids array', async () => {
    const db = makeDbMock([]);
    const app = await buildApp('tenant_admin', 'tenant-uuid', db)();

    const res = await app.inject({
      method: 'POST',
      url: '/admin/api/passes/bulk-void',
      payload: { ids: [] },
    });

    expect(res.statusCode).toBe(400);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/routes/admin-api/passes.test.ts`
Expected: FAIL — endpoint does not exist yet.

- [ ] **Step 3: Implement the bulk-void endpoint**

Add to `src/routes/admin-api/passes.ts` after the DELETE route:

```typescript
  // POST /passes/bulk-void — void multiple passes
  fastify.post('/passes/bulk-void', {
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
            succeeded: { type: 'integer' },
            failed: { type: 'integer' },
          },
          required: ['succeeded', 'failed'],
        },
      },
    },
  }, async (request, reply) => {
    const tenantId = request.adminSession!.tenant_id!;
    const { ids } = request.body as { ids: string[] };

    let succeeded = 0;
    let failed = 0;

    for (const id of ids) {
      try {
        await voidPass(fastify.db, id, tenantId, fastify.config);
        succeeded++;
      } catch {
        failed++;
      }
    }

    return reply.code(200).send({ succeeded, failed });
  });
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/routes/admin-api/passes.test.ts`
Expected: All tests pass including the 3 new bulk-void tests.

- [ ] **Step 5: Commit**

```bash
git add src/routes/admin-api/passes.ts src/routes/admin-api/passes.test.ts
git commit -m "feat: add POST /admin/api/passes/bulk-void endpoint"
```

---

### Task 3: Add `POST /admin/api/passes/bulk-push` endpoint

**Files:**
- Modify: `src/routes/admin-api/passes.ts` (add endpoint, add imports)
- Modify: `src/routes/admin-api/passes.test.ts` (add tests, add mocks)

- [ ] **Step 1: Add mocks and write failing tests for bulk-push**

In the existing `vi.mock('../../services/pass.service.js', ...)` block, add:

```typescript
pushPassToDevices: vi.fn(),
```

Update the import line:

```typescript
import { voidPass, updatePass, pushPassToDevices } from '../../services/pass.service.js';
```

Add mocks for `getTheme` and `theme.service.js`:

```typescript
vi.mock('../../services/theme.service.js', () => ({
  getTheme: vi.fn(() => Promise.resolve({ config: { positions: {}, colors: { background: '#000', foreground: '#fff', label: '#ccc' } } })),
}));
```

Add import:

```typescript
import { AppError } from '../../lib/errors.js';
```

Add test suite:

```typescript
// BULK-02: POST /admin/api/passes/bulk-push
describe('POST /admin/api/passes/bulk-push', () => {
  it('BULK-02: pushes selected passes and returns counts', async () => {
    vi.mocked(pushPassToDevices).mockResolvedValue(undefined);
    const db = makeDbMock([[MOCK_PASS_1, MOCK_PASS_1]]);
    const app = await buildApp('tenant_admin', 'tenant-uuid', db)();

    const res = await app.inject({
      method: 'POST',
      url: '/admin/api/passes/bulk-push',
      payload: { ids: ['pass-uuid-1', 'pass-uuid-2'] },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body).toEqual({ succeeded: 2, failed: 0 });
  });

  it('BULK-02: counts voided passes as failed', async () => {
    vi.mocked(pushPassToDevices).mockRejectedValueOnce(
      new AppError('PASS_VOIDED', 'Pass is voided', 409),
    );
    const db = makeDbMock([[MOCK_PASS_VOIDED]]);
    const app = await buildApp('tenant_admin', 'tenant-uuid', db)();

    const res = await app.inject({
      method: 'POST',
      url: '/admin/api/passes/bulk-push',
      payload: { ids: ['pass-uuid-voided'] },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body).toEqual({ succeeded: 0, failed: 1 });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/routes/admin-api/passes.test.ts`
Expected: FAIL — endpoint does not exist yet.

- [ ] **Step 3: Implement the bulk-push endpoint**

Update imports at the top of `src/routes/admin-api/passes.ts`:

```typescript
import { eq, and, ilike, or, asc, desc, count, sql, getTableColumns, inArray } from 'drizzle-orm';
import { voidPass, buildGoogleSaveUrl, updatePass, pushPassToDevices } from '../../services/pass.service.js';
import { getTheme } from '../../services/theme.service.js';
import type { ThemeConfig } from '../../lib/renderers/types.js';
```

Add endpoint after bulk-void:

```typescript
  // POST /passes/bulk-push — push updates to devices for multiple passes
  fastify.post('/passes/bulk-push', {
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
            succeeded: { type: 'integer' },
            failed: { type: 'integer' },
          },
          required: ['succeeded', 'failed'],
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

    // Group by themeId and load each theme once
    const themeIds = [...new Set(rows.map((r) => r.themeId))];
    const themeConfigs = new Map<string, ThemeConfig>();
    for (const tid of themeIds) {
      const theme = await getTheme(fastify.db, tenantId, tid);
      themeConfigs.set(tid, theme.config);
    }

    const passMap = new Map(rows.map((r) => [r.id, r]));

    let succeeded = 0;
    let failed = 0;

    for (const id of ids) {
      const pass = passMap.get(id);
      if (!pass) {
        failed++;
        continue;
      }
      try {
        const themeConfig = themeConfigs.get(pass.themeId);
        if (!themeConfig) {
          failed++;
          continue;
        }
        await pushPassToDevices(fastify.db, pass, tenantId, fastify.config, themeConfig);
        succeeded++;
      } catch {
        failed++;
      }
    }

    return reply.code(200).send({ succeeded, failed });
  });
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/routes/admin-api/passes.test.ts`
Expected: All tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/routes/admin-api/passes.ts src/routes/admin-api/passes.test.ts
git commit -m "feat: add POST /admin/api/passes/bulk-push endpoint"
```

---

### Task 4: Install shadcn/ui Checkbox component

**Files:**
- Create: `admin/src/components/ui/checkbox.tsx`

- [ ] **Step 1: Install the Checkbox component**

Run: `cd admin && npx shadcn@latest add checkbox`

If the CLI prompts for options, accept defaults.

- [ ] **Step 2: Verify the component was created**

Check that `admin/src/components/ui/checkbox.tsx` exists and exports `Checkbox`.

- [ ] **Step 3: Commit**

```bash
git add admin/src/components/ui/checkbox.tsx admin/package.json admin/package-lock.json
git commit -m "feat: add shadcn/ui Checkbox component"
```

---

### Task 5: Add multi-select UI to passes list

**Files:**
- Modify: `admin/src/routes/_tenant/passes.index.tsx`

- [ ] **Step 1: Update imports**

Update the React import to include `useEffect`:

```typescript
import { useState, useEffect } from 'react';
```

Update the React Query import to include `useMutation` and `useQueryClient`:

```typescript
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
```

Add new imports:

```typescript
import { toast } from 'sonner';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
```

Add the `BulkActionResponse` type near the top types section:

```typescript
interface BulkActionResponse {
  succeeded: number;
  failed: number;
}
```

- [ ] **Step 2: Add selection state, handlers, and mutations**

Add inside `PassesPage` component, after `const [localQ, setLocalQ] = useState(q);`:

```typescript
  // ── Multi-select state ─────────────────────────────────────────────────
  const queryClient = useQueryClient();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkPushOpen, setBulkPushOpen] = useState(false);
  const [bulkVoidOpen, setBulkVoidOpen] = useState(false);

  // Clear selection on any filter/page change
  useEffect(() => {
    setSelectedIds(new Set());
  }, [page, sort, dir, status, q, themeId]);

  function toggleOne(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    if (selectedIds.size === passes.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(passes.map((p) => p.id)));
    }
  }

  const bulkVoidMutation = useMutation({
    mutationFn: (ids: string[]) =>
      apiFetch<BulkActionResponse>('/admin/api/passes/bulk-void', {
        method: 'POST',
        body: JSON.stringify({ ids }),
      }),
    onSuccess: (data) => {
      setBulkVoidOpen(false);
      setSelectedIds(new Set());
      const msg = data.failed > 0
        ? `Voided ${data.succeeded} passes, ${data.failed} failed`
        : `Voided ${data.succeeded} passes`;
      toast.success(msg);
      void queryClient.invalidateQueries({ queryKey: ['tenant', 'passes'] });
    },
    onError: (err: Error) => {
      setBulkVoidOpen(false);
      toast.error(`Bulk void failed: ${err.message}`);
    },
  });

  const bulkPushMutation = useMutation({
    mutationFn: (ids: string[]) =>
      apiFetch<BulkActionResponse>('/admin/api/passes/bulk-push', {
        method: 'POST',
        body: JSON.stringify({ ids }),
      }),
    onSuccess: (data) => {
      setBulkPushOpen(false);
      setSelectedIds(new Set());
      const msg = data.failed > 0
        ? `Pushed ${data.succeeded} passes, ${data.failed} failed`
        : `Pushed ${data.succeeded} passes`;
      toast.success(msg);
      void queryClient.invalidateQueries({ queryKey: ['tenant', 'passes'] });
    },
    onError: (err: Error) => {
      setBulkPushOpen(false);
      toast.error(`Bulk push failed: ${err.message}`);
    },
  });

  const isBulkPending = bulkVoidMutation.isPending || bulkPushMutation.isPending;
```

- [ ] **Step 3: Add checkbox column to table header**

Add a checkbox `<th>` as the first child of the `<tr>` inside `<thead>`, before the `{SORTABLE_COLUMNS.map(...)}`:

```tsx
<th className="pb-2 pl-3 pr-2 w-10">
  <Checkbox
    checked={
      passes.length > 0 && selectedIds.size === passes.length
        ? true
        : selectedIds.size > 0
          ? 'indeterminate'
          : false
    }
    onCheckedChange={toggleAll}
  />
</th>
```

Note: Radix UI Checkbox's `checked` prop accepts `boolean | 'indeterminate'`. There is no separate `indeterminate` prop.

- [ ] **Step 4: Add checkbox to each table row**

Update the `<tr>` in `<tbody>` to include the selection highlight and checkbox. Add `selectedIds.has(pass.id) ? 'bg-blue-50' : ''` to the className. Add as the first `<td>`:

```tsx
<td className="py-3 pl-3 pr-2" onClick={(e) => e.stopPropagation()}>
  <Checkbox
    checked={selectedIds.has(pass.id)}
    onCheckedChange={() => toggleOne(pass.id)}
  />
</td>
```

- [ ] **Step 5: Add floating bulk action bar and confirmation dialogs**

Add after the pagination `</div>` (inside the `<>` fragment), before `</>`:

```tsx
{/* Floating bulk action bar */}
{selectedIds.size > 0 && (
  <div className="sticky bottom-4 mx-4 mt-4 flex items-center justify-between rounded-lg bg-slate-800 px-4 py-3 text-sm text-white shadow-lg">
    <span><strong>{selectedIds.size}</strong> passes selected</span>
    <div className="flex gap-2">
      <Button
        size="sm"
        className="bg-blue-500 hover:bg-blue-600 text-white"
        disabled={isBulkPending}
        onClick={() => setBulkPushOpen(true)}
      >
        Push to Devices
      </Button>
      <Button
        size="sm"
        className="bg-red-500 hover:bg-red-600 text-white"
        disabled={isBulkPending}
        onClick={() => setBulkVoidOpen(true)}
      >
        Void Selected
      </Button>
    </div>
  </div>
)}

{/* Bulk push confirmation */}
<Dialog open={bulkPushOpen} onOpenChange={setBulkPushOpen}>
  <DialogContent>
    <DialogHeader>
      <DialogTitle>Push to Devices</DialogTitle>
      <DialogDescription>
        Push {selectedIds.size} passes to devices? This will trigger a refresh on all installed passes.
      </DialogDescription>
    </DialogHeader>
    <DialogFooter>
      <Button variant="outline" onClick={() => setBulkPushOpen(false)} disabled={bulkPushMutation.isPending}>
        Cancel
      </Button>
      <Button onClick={() => bulkPushMutation.mutate([...selectedIds])} disabled={bulkPushMutation.isPending}>
        {bulkPushMutation.isPending ? 'Pushing...' : 'Confirm'}
      </Button>
    </DialogFooter>
  </DialogContent>
</Dialog>

{/* Bulk void confirmation */}
<Dialog open={bulkVoidOpen} onOpenChange={setBulkVoidOpen}>
  <DialogContent>
    <DialogHeader>
      <DialogTitle>Void Selected Passes</DialogTitle>
      <DialogDescription>
        Void {selectedIds.size} passes? This action cannot be undone.
      </DialogDescription>
    </DialogHeader>
    <DialogFooter>
      <Button variant="outline" onClick={() => setBulkVoidOpen(false)} disabled={bulkVoidMutation.isPending}>
        Cancel
      </Button>
      <Button variant="destructive" onClick={() => bulkVoidMutation.mutate([...selectedIds])} disabled={bulkVoidMutation.isPending}>
        {bulkVoidMutation.isPending ? 'Voiding...' : 'Void'}
      </Button>
    </DialogFooter>
  </DialogContent>
</Dialog>
```

- [ ] **Step 6: Build and verify**

Run: `cd admin && npm run build`
Expected: Build succeeds with no type errors.

- [ ] **Step 7: Commit**

```bash
git add admin/src/routes/_tenant/passes.index.tsx
git commit -m "feat: add multi-select with bulk push and void to passes list"
```

---

### Task 6: Full test suite verification

- [ ] **Step 1: Run all backend tests**

Run: `npx vitest run`
Expected: All tests pass (446+ tests).

- [ ] **Step 2: Run frontend build**

Run: `cd admin && npm run build`
Expected: Build succeeds.

- [ ] **Step 3: Commit any final fixes if needed**
