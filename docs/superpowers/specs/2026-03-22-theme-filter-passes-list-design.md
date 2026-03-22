# Theme Filter & Column for Admin Passes List

**Date:** 2026-03-22
**Status:** Approved

## Problem

The tenant admin passes list has no way to filter or identify passes by theme. As the system grows beyond student passes (e.g. teacher passes), theme becomes one of the most important sorting/filtering criteria.

## Solution

Add a theme filter dropdown and a theme name column to the admin passes list, using a server-side JOIN to include theme data in the passes query.

## Backend Changes

**File:** `src/routes/admin-api/passes.ts`

### New query parameter

- `themeId` (optional UUID) — filters passes to a specific theme

### Query changes

Replace the plain `select().from(passes)` with a LEFT JOIN:

```ts
import { getTableColumns } from 'drizzle-orm';
import { themes } from '../../db/schema.js';

// In the select — use getTableColumns to forward all passes columns without enumerating them:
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
  .offset(offset)
```

The count query does NOT need the LEFT JOIN — its WHERE clause only references `passes.themeId`, not `themes.name`.

When `themeId` is provided, add to WHERE conditions:

```ts
if (themeId) {
  conditions.push(eq(passes.themeId, themeId));
}
```

The LEFT JOIN ensures archived themes still show their name (not blank).

## Frontend Changes

**File:** `admin/src/routes/_tenant/passes.index.tsx`

### Search params

Add `themeId: string` (default `''`) to `PassesSearch` interface and `validateSearch`.

### Theme dropdown

- Native `<select>` element (no Select component in UI kit)
- Placed next to the search input
- Options fetched via `useQuery` on `GET /admin/api/themes` (same pattern as `themes.index.tsx`)
- Options: "All themes" (value `''`) + one entry per active theme
- Changing value navigates with `themeId` set and `page` reset to 1

### Table column

- "Theme" column added to `SORTABLE_COLUMNS` after "Name"
- Key NOT added to `SORTABLE_KEYS` (not sortable — would require backend sort support)
- Displays `pass.themeName ?? '—'`

### Type & query updates

- `PassRow` gains `themeName: string | null`
- `themeId` added to react-query key array
- `themeId` passed as query param to `GET /admin/api/passes` when non-empty

## Files Modified

| File | Change |
|------|--------|
| `src/routes/admin-api/passes.ts` | Add `themeId` filter, LEFT JOIN themes, return `themeName` |
| `admin/src/routes/_tenant/passes.index.tsx` | Add theme dropdown, theme column, search param |

## Out of Scope

- Sorting by theme name (would need backend sort column mapping)
- Theme filter persistence across sessions
- Pass count per theme in the dropdown
- Filtering by archived themes (dropdown shows active themes only; passes tied to archived themes still display the theme name in the column but the archived theme won't appear as a filter option)
