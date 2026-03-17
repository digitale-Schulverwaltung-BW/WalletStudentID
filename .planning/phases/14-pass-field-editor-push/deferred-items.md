## Deferred Items

### Pre-existing TypeScript error in themes.test.ts (out of scope for 14-01)

**Found during:** Task 1 — TypeScript check after implementing PATCH route
**File:** src/routes/admin-api/themes.test.ts (lines 175, 210, 250, 279, 301, 385)
**Error:** `Type 'null' is not assignable to type 'string | undefined'` for `config.images.logo`
**Status:** Pre-existing; unrelated to 14-01 changes; no errors in passes.ts or passes.test.ts
**Action needed:** Fix mock theme objects in themes.test.ts to use `undefined` instead of `null` for optional image fields (or update ThemeConfig type to accept `null`)
