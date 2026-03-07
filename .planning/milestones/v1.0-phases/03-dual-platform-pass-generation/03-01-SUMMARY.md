---
phase: 03-dual-platform-pass-generation
plan: "01"
subsystem: database
tags: [passkit-generator, googleapis, jsonwebtoken, drizzle, postgres, hmac, crypto]

# Dependency graph
requires:
  - phase: 02-theme-system
    provides: themes table (passes.theme_id references themes.id)
  - phase: 01-foundation
    provides: tenants table, RLS pattern, DB migration conventions

provides:
  - passkit-generator, googleapis, jsonwebtoken packages installed
  - Apple WWDR G4 intermediate certificate as committed source asset
  - passes Drizzle table definition with StudentData type and Pass/NewPass inferred types
  - 0002_passes.sql migration with RLS, idempotency index, and GRANT
  - link-tokens.ts HMAC-SHA256 download token module (generate, verify, buildAppleDownloadUrl)

affects:
  - 03-02-apple-signer (uses wwdr-g4.pem, passes schema, passkit-generator)
  - 03-03-google-signer (uses passes schema, googleapis)
  - 03-04-pass-service (uses passes schema, link-tokens.ts, all three packages)

# Tech tracking
tech-stack:
  added:
    - passkit-generator ^3.5.7 (Apple .pkpass generation)
    - googleapis ^171.4.0 (Google Wallet API)
    - jsonwebtoken ^9.0.3 (Google Wallet JWT signing)
    - "@types/jsonwebtoken ^9.0.9 (dev)"
  patterns:
    - HMAC-SHA256 token with base64url encoding and timingSafeEqual length-guard verification
    - Source-committed public certificate pattern (gitignore exception for non-secret PEM)

key-files:
  created:
    - src/assets/wwdr-g4.pem
    - src/db/migrations/0002_passes.sql
    - src/lib/link-tokens.ts
  modified:
    - src/db/schema.ts (StudentData interface + passes table + Pass/NewPass types)
    - package.json (3 new dependencies + 1 dev dependency)
    - .gitignore (exception for wwdr-g4.pem public cert)

key-decisions:
  - "gitignore exception for wwdr-g4.pem: *.pem blanket rule updated with !src/assets/wwdr-g4.pem negation since WWDR cert is public, not a secret"
  - "StudentData interface defined in schema.ts (co-located with passes table) rather than a separate types file — keeps schema self-contained"

patterns-established:
  - "HMAC token pattern: passId:expiresAt payload, timingSafeEqual with length guard before comparison (consistent with Phase 1 decision)"
  - "Source-committed public certs: gitignore negation exception distinguishes public assets from secret keys"

requirements-completed: [PASS-07, PASS-10, PASS-11, LIFE-01]

# Metrics
duration: 3min
completed: 2026-03-04
---

# Phase 3 Plan 01: Pass Generation Foundation Summary

**passkit-generator/googleapis/jsonwebtoken installed, Apple WWDR G4 cert committed, passes table with RLS + idempotency index, and HMAC-SHA256 download token module with timingSafeEqual verification**

## Performance

- **Duration:** 3 min
- **Started:** 2026-03-04T06:28:42Z
- **Completed:** 2026-03-04T06:31:42Z
- **Tasks:** 2
- **Files modified:** 6

## Accomplishments

- Installed all three Phase 3 packages at exact RESEARCH.md versions (passkit-generator ^3.5.7, googleapis ^171.4.0, jsonwebtoken ^9.0.3) and verified importability
- Committed Apple WWDR CA G4 certificate (expires 2030-12-10) as source asset with .gitignore exception, unblocking Apple signing pipeline
- Added passes Drizzle table with StudentData interface, jsonb .$type<> column typing, idempotency unique index, and RLS migration — same pattern as themes table
- Created link-tokens.ts with HMAC-SHA256 generate/verify/buildAppleDownloadUrl; smoke test confirms correct-secret returns valid:true, wrong-secret returns valid:false, expired token returns expired:true

## Task Commits

Each task was committed atomically:

1. **Task 1: Install dependencies, commit WWDR G4 cert, create passes DB schema** - `1f248bb` (feat)
2. **Task 2: Implement HMAC download token module** - `7ef445b` (feat)

## Files Created/Modified

- `src/assets/wwdr-g4.pem` - Apple WWDR CA G4 intermediate certificate (public, non-secret; committed for signing pipeline use)
- `src/db/migrations/0002_passes.sql` - passes table DDL with RLS tenant isolation, unique idempotency index on (tenant_id, external_id), partial index for active pass lookup, and GRANT
- `src/db/schema.ts` - Added StudentData interface, passes pgTable definition with .$type<> column typing, Pass and NewPass inferred types
- `src/lib/link-tokens.ts` - HMAC-SHA256 token module: generateDownloadToken, verifyDownloadToken (timingSafeEqual + length guard), buildAppleDownloadUrl, LINK_TTL_SECONDS=900
- `package.json` - Added passkit-generator, googleapis, jsonwebtoken, @types/jsonwebtoken
- `.gitignore` - Added !src/assets/wwdr-g4.pem exception to allow committing the public cert

## Decisions Made

- **gitignore exception for wwdr-g4.pem:** The `*.pem` blanket rule was updated with a negation exception `!src/assets/wwdr-g4.pem`. The WWDR certificate is a public Apple certificate — not a secret — so tracking it in source is correct and required for the signing pipeline.
- **StudentData in schema.ts:** Co-located with the passes table for discoverability. Future phases referencing the passes table will naturally find the StudentData type alongside it.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] .gitignore blocked committing wwdr-g4.pem**
- **Found during:** Task 1 (committing WWDR G4 cert)
- **Issue:** Project `.gitignore` contains `*.pem` which prevented staging `src/assets/wwdr-g4.pem`. The plan explicitly states this is a public certificate that must be committed.
- **Fix:** Added `!src/assets/wwdr-g4.pem` negation exception after the `*.pem` rule in `.gitignore`, preserving protection for private keys while allowing this specific public cert.
- **Files modified:** `.gitignore`
- **Verification:** `git add src/assets/wwdr-g4.pem` succeeded after the fix
- **Committed in:** `1f248bb` (Task 1 commit)

---

**Total deviations:** 1 auto-fixed (1 blocking)
**Impact on plan:** The fix was necessary to complete the task as specified. No scope creep — the .gitignore change is narrowly scoped to the single public cert file.

## Issues Encountered

- The plan's smoke test used `.js` extension for the ESM import (`./src/lib/link-tokens.js`) which doesn't exist in a TypeScript project without compilation. Used `tsx` instead for direct TypeScript execution — the TypeScript source compiled cleanly with `tsc --noEmit`.

## User Setup Required

None - no external service configuration required for this plan. Credentials and env vars (LINK_SIGNING_SECRET) are consumed by callers, not this module.

## Next Phase Readiness

- Apple signer (Plan 02) can proceed: wwdr-g4.pem committed, passkit-generator installed, passes schema ready
- Google signer (Plan 03) can proceed: googleapis installed, passes schema ready
- Pass service (Plan 04) can proceed: link-tokens.ts available, all three packages installed, passes Drizzle table typed and ready
- Blocker resolved: Apple WWDR certificate version confirmed as G4 (was listed as a concern in STATE.md)

## Self-Check: PASSED

All created files exist and both task commits are present in git history.

- src/assets/wwdr-g4.pem: FOUND
- src/db/migrations/0002_passes.sql: FOUND
- src/lib/link-tokens.ts: FOUND
- 03-01-SUMMARY.md: FOUND
- commit 1f248bb (Task 1): FOUND
- commit 7ef445b (Task 2): FOUND

---
*Phase: 03-dual-platform-pass-generation*
*Completed: 2026-03-04*
