# Theme Filter & Column for Admin Passes List — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a theme filter dropdown and theme name column to the admin passes list so tenant admins can filter and identify passes by theme.

**Architecture:** Server-side LEFT JOIN on the `GET /admin/api/passes` endpoint adds `themeName` to each row. Frontend adds a theme selector dropdown and a new "Theme" table column, both driven by URL search params.

**Tech Stack:** Fastify, Drizzle ORM (`getTableColumns`, `leftJoin`), React, TanStack Router/Query, Vitest

**Spec:** `docs/superpowers/specs/2026-03-22-theme-filter-passes-list-design.md`

---

## File Map

| File | Action | Responsibility |
|------|--------|---------------|
| `src/routes/admin-api/passes.ts` | Modify | Add `themeId` filter + LEFT JOIN for `themeName` |
| `src/routes/admin-api/passes.test.ts` | Modify | Add tests for `themeId` filter and `themeName` in response |
| `admin/src/routes/_tenant/passes.index.tsx` | Modify | Add theme dropdown, theme column, search param |

---

### Task 1: Backend — Add themeId filter and themeName JOIN

**Files:**
- Modify: `src/routes/admin-api/passes.ts`

- [ ] **Step 1: Add imports**

At the top of `src/routes/admin-api/passes.ts`, add `getTableColumns` to the drizzle-orm import and import `themes` from schema:

```ts
import { eq, and, ilike, or, asc, desc, count, sql, getTableColumns } from 'drizzle-orm';
import { passes, themes } from '../../db/schema.js';
```

- [ ] **Step 2: Extract `themeId` from query params**

In the GET `/passes` handler, add `themeId` to the destructured query params (line 36):

```ts
const { q, status, themeId, sort = 'created_at', dir = 'desc', page = '1', limit = '25' } = query;
```

- [ ] **Step 3: Add themeId WHERE condition**

After the existing `if (q)` block (after line 57), add:

```ts
if (themeId) {
  conditions.push(eq(passes.themeId, themeId));
}
```

- [ ] **Step 4: Replace `select().from(passes)` with LEFT JOIN**

Replace the data query (lines 78-84) from:

```ts
fastify.db
  .select()
  .from(passes)
  .where(whereClause)
  .orderBy(orderExpr)
  .limit(limitNum)
  .offset(offset),
```

to:

```ts
fastify.db
  .select({
    ...getTableColumns(passes),
    themeName: themes.name,
  })
  .from(passes)
  .leftJoin(themes, eq(passes.themeId, themes.id))
  .where(whereClause)
  .orderBy(orderExpr)
  .limit(limitNum)
  .offset(offset),
```

The count query (lines 85-88) stays unchanged — it only needs `passes.themeId` in its WHERE, not the JOIN.

- [ ] **Step 5: Verify TypeScript compiles**

Run: `npx tsc --noEmit`
Expected: No errors related to `passes.ts`

- [ ] **Step 6: Commit**

```bash
git add src/routes/admin-api/passes.ts
git commit -m "feat: add themeId filter and themeName JOIN to GET /admin/api/passes"
```

---

### Task 2: Backend tests — Verify themeId filter and themeName

**Files:**
- Modify: `src/routes/admin-api/passes.test.ts`

- [ ] **Step 1: Update schema mock to include themes table and themeId**

In the `vi.mock('../../db/schema.js')` block, add `themeId` to the `passes` mock object and add a `themes` mock:

```ts
vi.mock('../../db/schema.js', () => ({
  passes: {
    id: 'id',
    tenantId: 'tenantId',
    themeId: 'themeId',
    studentData: 'studentData',
    appleStatus: 'appleStatus',
    googleStatus: 'googleStatus',
    status: 'status',
    googleObjectId: 'googleObjectId',
    createdAt: 'createdAt',
    voidedAt: 'voidedAt',
    appleDownloadedAt: 'appleDownloadedAt',
    googleInstalledAt: 'googleInstalledAt',
  },
  themes: {
    id: 'themes.id',
    name: 'themes.name',
  },
}));
```

- [ ] **Step 2: Add `getTableColumns` to drizzle-orm mock**

In the `vi.mock('drizzle-orm')` block, add:

```ts
getTableColumns: vi.fn((table: Record<string, unknown>) => table),
```

- [ ] **Step 3: Add `leftJoin` to the `makeDbMock` chain**

In the `makeDbMock` function, add `leftJoin` to the chain object:

```ts
const chain = {
  from: vi.fn(() => chain),
  leftJoin: vi.fn(() => chain),
  where: vi.fn(() => chain),
  orderBy: vi.fn(() => chain),
  limit: vi.fn(() => chain),
  offset: vi.fn(() => chain),
  then: resultPromise.then.bind(resultPromise),
  catch: resultPromise.catch.bind(resultPromise),
  finally: resultPromise.finally.bind(resultPromise),
};
```

- [ ] **Step 4: Add `themeId` and `themeName` to mock pass data**

Update `MOCK_PASS_1` to include:

```ts
themeId: 'theme-uuid-1',
themeName: 'Student Pass',
```

And `MOCK_PASS_VOIDED`:

```ts
themeId: 'theme-uuid-2',
themeName: 'Teacher Pass',
```

(Override `themeId` and add `themeName` in the spread.)

- [ ] **Step 5: Write test for themeId filter**

Add a new describe block after the existing "PASS-02" section:

```ts
// ---------------------------------------------------------------------------
// PASS-08: GET /admin/api/passes?themeId=<uuid> — filter by theme
// ---------------------------------------------------------------------------

describe('GET /admin/api/passes?themeId=<uuid>', () => {
  it('PASS-08: returns only passes for the specified theme', async () => {
    const db = makeDbMock([[MOCK_PASS_1], [{ count: 1 }]]);
    const build = buildApp('tenant_admin', 'tenant-uuid', db);
    const app = await build();

    const res = await app.inject({
      method: 'GET',
      url: '/admin/api/passes?themeId=theme-uuid-1',
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as {
      passes: Array<{ id: string; themeName: string }>;
      total: number;
    };
    expect(body.passes).toHaveLength(1);
    expect(body.passes[0].themeName).toBe('Student Pass');
  });
});
```

- [ ] **Step 6: Write test for themeName in response**

Add to the existing "PASS-01" describe block:

```ts
it('PASS-01: response rows include themeName from joined themes table', async () => {
  const db = makeDbMock([[MOCK_PASS_1], [{ count: 1 }]]);
  const build = buildApp('tenant_admin', 'tenant-uuid', db);
  const app = await build();

  const res = await app.inject({
    method: 'GET',
    url: '/admin/api/passes',
  });

  expect(res.statusCode).toBe(200);
  const body = JSON.parse(res.body) as {
    passes: Array<{ themeName: string }>;
  };
  expect(body.passes[0].themeName).toBe('Student Pass');
});
```

- [ ] **Step 7: Run tests**

Run: `npx vitest run src/routes/admin-api/passes.test.ts`
Expected: All tests pass (existing + new)

- [ ] **Step 8: Commit**

```bash
git add src/routes/admin-api/passes.test.ts
git commit -m "test: add tests for themeId filter and themeName in passes list"
```

---

### Task 3: Frontend — Add theme dropdown and theme column

**Files:**
- Modify: `admin/src/routes/_tenant/passes.index.tsx`

- [ ] **Step 1: Add `themeId` to search params**

Update the `PassesSearch` interface to include `themeId`:

```ts
interface PassesSearch {
  page:    number;
  sort:    string;
  dir:     SortDir;
  status:  string;
  q:       string;
  themeId: string;
}
```

Update `validateSearch` to include:

```ts
themeId: typeof search.themeId === 'string' ? search.themeId : '',
```

- [ ] **Step 2: Add ThemeRecord type and themes query**

Add a type and import `useQuery` usage for themes. Near the top types section:

```ts
interface ThemeOption {
  id: string;
  name: string;
}
```

Inside `PassesPage()`, after the existing `useQuery` for passes, add:

```ts
const { data: themesData } = useQuery({
  queryKey: ['tenant', 'themes'],
  queryFn: () => apiFetch<{ themes: ThemeOption[] }>('/admin/api/themes'),
});
const themeOptions = themesData?.themes ?? [];
```

- [ ] **Step 3: Add `themeId` to passes query**

Destructure `themeId` from the search params:

```ts
const { page, sort, dir, status, q, themeId } = Route.useSearch();
```

Add `themeId` to the query key array:

```ts
queryKey: ['tenant', 'passes', { page, sort, dir, status, q, themeId }],
```

In the `queryFn`, add the param:

```ts
if (themeId) params.set('themeId', themeId);
```

- [ ] **Step 4: Add theme change handler**

After the existing `commitSearch` function:

```ts
function handleThemeChange(value: string) {
  void navigate({ search: (prev: PassesSearch) => ({ ...prev, themeId: value, page: 1 }) });
}
```

- [ ] **Step 5: Add theme dropdown to the UI**

Replace the search box wrapper div (the `<div className="mb-4 max-w-sm">` block) with a flex row containing both the search input and the theme dropdown:

```tsx
{/* Search box + theme filter */}
<div className="flex gap-3 mb-4">
  <Input
    className="max-w-sm"
    placeholder="Search by name or shortcode..."
    value={localQ}
    onChange={(e) => setLocalQ(e.target.value)}
    onKeyDown={handleSearchKeyDown}
    onBlur={handleSearchBlur}
  />
  <select
    value={themeId}
    onChange={(e) => handleThemeChange(e.target.value)}
    className="h-9 rounded-md border border-input bg-background px-3 text-sm"
  >
    <option value="">All themes</option>
    {themeOptions.map((t) => (
      <option key={t.id} value={t.id}>{t.name}</option>
    ))}
  </select>
</div>
```

- [ ] **Step 6: Add "Theme" column to the table**

Add to `SORTABLE_COLUMNS` after the "Name" entry:

```ts
{ key: 'theme', label: 'Theme' },
```

Note: do NOT add `'theme'` to `SORTABLE_KEYS` — this column is display-only, not sortable.

- [ ] **Step 7: Add `themeName` to `PassRow` type and render the cell**

Add to `PassRow` interface:

```ts
themeName: string | null;
```

In the table body, after the Name `<td>` cell and before the Shortcode `<td>` cell, add:

```tsx
<td className="py-3 pr-4 text-muted-foreground">
  {pass.themeName ?? '—'}
</td>
```

- [ ] **Step 8: Update `hasSearch` to include theme filter**

Update the derived state:

```ts
const hasSearch = q.trim() !== '' || status !== '' || themeId !== '';
```

- [ ] **Step 9: Verify the frontend builds**

Run: `cd admin && npm run build`
Expected: Build succeeds with no errors

- [ ] **Step 10: Commit**

```bash
git add admin/src/routes/_tenant/passes.index.tsx
git commit -m "feat: add theme filter dropdown and theme column to passes list"
```
