---
phase: 03-dual-platform-pass-generation
plan: "02"
subsystem: api
tags: [passkit-generator, node-forge, pkcs12, apple-wallet, pkpass, image-validation, fetch]

# Dependency graph
requires:
  - phase: 03-dual-platform-pass-generation
    provides: passkit-generator installed, wwdr-g4.pem committed, passes schema with StudentData
  - phase: 02-theme-system
    provides: ThemeConfig type, CanonicalField type, StudentFieldName type, apple.renderer.ts hexToRgb pattern

provides:
  - Apple .pkpass generation pipeline as a pure async function
  - AppleSignerInput interface with full type definitions for caller use
  - generateApplePkpass() that accepts decrypted p12 Buffer, wwdrPem, student data, themeConfig, image URLs
  - Image validation via HEAD request with Content-Type check before download
  - p12 PEM extraction using node-forge pkcs12FromAsn1

affects:
  - 03-04-pass-service (calls generateApplePkpass with decrypted credentials + student data + images)

# Tech tracking
tech-stack:
  added: []
  patterns:
    - Image URL validation via parallel HEAD requests before download (fail fast on bad URLs)
    - p12 PEM extraction via node-forge pkcs12FromAsn1 (consistent with Phase 1 validateAppleP12 pattern)
    - PKPass construction with passkit-generator: certificates in constructor, type set via setter, fields added after type is set
    - apple_overrides protected field stripping: barcode/passTypeIdentifier/serialNumber removed before Object.assign

key-files:
  created:
    - src/lib/signers/apple.signer.ts
  modified:
    - src/lib/signers/google.signer.ts (Rule 3 fix: auth cast scope)

key-decisions:
  - "AppleSignerInput.images.logo_url is required; logo.png is the only mandatory image — all others (logo@2x, thumbnail, icon, background) are optional"
  - "Image validation uses parallel HEAD requests before any GET download — fail fast if any URL is invalid"
  - "pass.props used for color assignment (backgroundColor/foregroundColor/labelColor) since PKPass exposes props as a writable object"
  - "apple_overrides merged onto pass.props (not pass.generic) since PKPass props is the top-level pass properties bag"

patterns-established:
  - "Image pipeline pattern: validate all URLs (parallel HEAD) -> then download all (parallel GET) -> addBuffer() to pass"
  - "Field mapping pattern: themeConfig.positions.X drives which fields appear in each Apple field array; resolveStudentValue() maps StudentFieldName to real data"

requirements-completed: [PASS-01, PASS-05, PASS-06]

# Metrics
duration: 2min
completed: 2026-03-04
---

# Phase 3 Plan 02: Apple Pass Signer Summary

**Apple .pkpass generation pipeline using node-forge p12 extraction, passkit-generator PKPass construction, and parallel HEAD-validated image fetching, returning a signed .pkpass Buffer**

## Performance

- **Duration:** 2 min
- **Started:** 2026-03-04T06:34:56Z
- **Completed:** 2026-03-04T06:37:37Z
- **Tasks:** 1
- **Files modified:** 2

## Accomplishments

- Created `src/lib/signers/apple.signer.ts` with `generateApplePkpass()` and `AppleSignerInput` interface
- p12 PEM extraction uses node-forge `pkcs12FromAsn1` (same pattern as Phase 1 `validateAppleP12` validator) — no hand-rolled DER parsing
- Image URLs validated by parallel HEAD requests with Content-Type check (`image/png` or `image/jpeg`) before download; `logo_url` is required, all others optional
- PKPass built with `webServiceURL` and `authenticationToken` baked into every pass (Phase 4 readiness per RESEARCH.md Pitfall 5)
- Student fields mapped to correct Apple field arrays (header/primary/secondary/auxiliary/back) driven by `themeConfig.positions`
- QR barcode set from `student.verification_url` via `setBarcodes()`

## Task Commits

Each task was committed atomically:

1. **Task 1: Apple signer — p12 PEM extraction and image fetch pipeline** - `ed64460` (feat)

**Plan metadata:** (see final commit below)

## Files Created/Modified

- `src/lib/signers/apple.signer.ts` - Complete Apple .pkpass generation pipeline: AppleSignerInput type, generateApplePkpass() function, image validation/download helpers, node-forge p12 extraction, PKPass construction, field mapping, and error handling
- `src/lib/signers/google.signer.ts` - Minimal fix: widened `auth as any` cast to `{ version, auth } as any` to resolve pre-existing TypeScript overload resolution error

## Decisions Made

- **logo_url is the only mandatory image:** All other images (logo@2x, thumbnail, thumbnail@2x, icon, background) are optional — callers provide what they have, missing images are simply omitted from the pass bundle.
- **Parallel image validation then parallel download:** All HEAD requests fire in parallel, then all GET downloads fire in parallel. This minimizes latency while keeping the two phases (validate-then-download) distinct.
- **Colors set on pass.props:** `pass.props.backgroundColor`, `pass.props.foregroundColor`, `pass.props.labelColor` — the passkit-generator API exposes `props` as the writable property bag for top-level pass.json fields.
- **apple_overrides merged onto pass.props:** Consistent with how passkit-generator exposes pass-level properties; protected fields (barcode, passTypeIdentifier, serialNumber) stripped before merge.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Fixed pre-existing TypeScript overload error in google.signer.ts**
- **Found during:** Task 1 verification (`npx tsc --noEmit`)
- **Issue:** `src/lib/signers/google.signer.ts` had a pre-existing TypeScript error at line 177: `google.walletobjects({ version: 'v1', auth: auth as any })` — the `as any` cast was on `auth` only, but TypeScript still failed overload resolution on the outer options object shape. The error blocked `tsc --noEmit` from exiting zero.
- **Fix:** Changed `auth: auth as any` to cast the entire options object: `google.walletobjects({ version: 'v1', auth: auth } as any)`.
- **Files modified:** `src/lib/signers/google.signer.ts`
- **Verification:** `npx tsc --noEmit` exits zero after the fix.
- **Committed in:** `ed64460` (Task 1 commit)

---

**Total deviations:** 1 auto-fixed (1 blocking)
**Impact on plan:** The fix was necessary to satisfy the `tsc --noEmit` verification requirement. Minimal change — narrowly scoped to the casting pattern in google.signer.ts.

## Issues Encountered

None — plan executed cleanly after the blocking tsc fix.

## User Setup Required

None - `apple.signer.ts` is a pure library module. The caller (pass service, Plan 04) is responsible for loading `wwdr-g4.pem`, decrypting the p12 credential, providing the `webServiceURL` from config, and generating the `authenticationToken`.

## Next Phase Readiness

- Apple signer complete: Plan 04 (pass service) can call `generateApplePkpass()` with decrypted credentials + student data + image URLs
- Google signer (Plan 03) is already present in `src/lib/signers/google.signer.ts` (was pre-placed alongside apple.signer.ts)
- Pass service (Plan 04) has both signers available for `Promise.allSettled` parallel invocation

## Self-Check: PASSED

---
*Phase: 03-dual-platform-pass-generation*
*Completed: 2026-03-04*
