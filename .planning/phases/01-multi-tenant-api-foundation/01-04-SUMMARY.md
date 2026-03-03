---
phase: 01-multi-tenant-api-foundation
plan: 04
subsystem: api
tags: [node-forge, google-auth-library, pkcs12, aes-256-gcm, fastify, multipart, credential-rotation]

requires:
  - phase: 01-01
    provides: AES-256-GCM encryption module (encryptToDb), AppError hierarchy (ValidationError, NotFoundError), Drizzle schema (tenantCredentials table), DatabasePlugin with withTenant helper
  - phase: 01-02
    provides: Admin auth plugin protecting /v1/ routes, tenant CRUD foundation

provides:
  - Apple .p12 certificate validator (validateAppleP12): PKCS#12 parsing via node-forge, passphrase verification, Pass Type ID and Team ID extraction, expiration check
  - Google service account JSON validator (validateGoogleServiceAccount): structure/type/required-field/PEM-key validation
  - Credential service: uploadAppleCredential, uploadGoogleCredential (with dry-run Google auth), getCredentialStatus, activatePendingCredential, deletePreviousCredentials
  - Credential routes: POST /credentials/apple (multipart .p12), POST /credentials/google (JSON body), GET /credentials (metadata only), POST /credentials/:id/activate

affects:
  - Phase 3 (pass generation: credential retrieval for .pkpass signing and Google Wallet API calls)
  - All future phases (credential rotation pattern established)

tech-stack:
  added: []
  patterns:
    - Credential storage pattern: encrypt entire payload (p12+passphrase or JSON) as single encrypted blob via encryptToDb(); store unencrypted metadata (passTypeId, teamId, expiresAt, clientEmail, projectId) in JSONB column for operational queries
    - Credential rotation: pending -> active -> previous; new upload while active exists creates pending; operator explicitly calls /activate to promote
    - Validator pattern: pure functions throwing ValidationError with machine-readable codes; service layer calls validator then encrypts; never encrypt before validating
    - Google auth gate: dry-run getAccessToken() call at upload time to catch revoked/misconfigured service accounts early
    - Multipart file upload: @fastify/multipart registered per-plugin scope with 10MB size limit; fields iterated with async iterator

key-files:
  created:
    - src/lib/validators/apple-certificate.ts
    - src/lib/validators/google-service-account.ts
    - src/services/credential.service.ts
    - src/routes/v1/credentials.ts
  modified:
    - src/app.ts

key-decisions:
  - "Combined payload encryption: p12 bytes and passphrase encrypted together as JSON blob so signing pipeline can retrieve both in one decrypt call"
  - "Dry-run Google auth at upload time: catches revoked service accounts before a 3 AM pass generation failure"
  - "Rotation is explicit: new upload creates pending; operator must call /activate to go live -- prevents accidental disruption"
  - "No RLS on credential queries in service layer: admin routes use platform-level auth (PLATFORM_ADMIN_KEY), not tenant-scoped API keys"

patterns-established:
  - "Credential pattern: validate -> encrypt -> store metadata separately -> return metadata only (never encrypted data in responses)"
  - "Error codes follow SCREAMING_SNAKE_CASE: INVALID_PASSPHRASE, CERTIFICATE_EXPIRED, NO_SIGNING_CERT, MISSING_FIELD, INVALID_CREDENTIAL_TYPE, GOOGLE_AUTH_FAILED"

requirements-completed:
  - TENANT-03
  - TENANT-04
  - API-02

duration: 3min
completed: 2026-03-03
---

# Phase 1 Plan 04: Credential Upload and Management Summary

**Apple .p12 and Google service account credential upload with PKCS#12 validation, AES-256-GCM encryption, dry-run Google auth, and pending/active/previous rotation workflow**

## Performance

- **Duration:** ~3 minutes
- **Started:** 2026-03-03T09:13:36Z
- **Completed:** 2026-03-03T09:16:20Z
- **Tasks:** 2
- **Files modified:** 4 created, 1 modified

## Accomplishments

- Apple .p12 validator using node-forge: parses PKCS#12 binary, verifies passphrase with specific INVALID_PASSPHRASE error, finds Pass Type ID signing certificate, checks expiration (CERTIFICATE_EXPIRED with ISO date), extracts passTypeId from CN and teamId from OU
- Google service account validator: checks JSON structure, required fields (type, project_id, private_key, client_email, private_key_id), type assertion, and PEM private key header format
- Credential service with AES-256-GCM encryption via existing encryptToDb() helper; combined blob stores p12+passphrase together; dry-run Google API auth via google-auth-library getAccessToken() validates credentials before storage
- Rotation workflow: pending/active/previous states; upload when active exists creates pending; activatePendingCredential() runs in a DB transaction to atomically demote active to previous and promote pending to active
- Credential routes: multipart .p12 upload (10MB limit), JSON body Google upload, metadata-only status endpoint, activate endpoint; all protected by existing admin-auth hook

## Task Commits

Each task was committed atomically:

1. **Task 1: Build credential validators for Apple .p12 and Google service account** - `4c050c3` (feat)
2. **Task 2: Implement credential service and upload routes with encryption and rotation** - `789f1c0` (feat)

## Files Created/Modified

- `src/lib/validators/apple-certificate.ts` - validateAppleP12(): PKCS#12 parsing, passphrase check, cert extraction, expiry validation, metadata extraction
- `src/lib/validators/google-service-account.ts` - validateGoogleServiceAccount(): JSON parse, required fields, type assertion, PEM key format check
- `src/services/credential.service.ts` - uploadAppleCredential, uploadGoogleCredential (with Google auth dry-run), getCredentialStatus, activatePendingCredential, deletePreviousCredentials
- `src/routes/v1/credentials.ts` - Fastify plugin: POST /apple (multipart), POST /google (JSON), GET (status), POST /:id/activate
- `src/app.ts` - Registered credentialRoutesPlugin under /v1 prefix

## Decisions Made

- **Combined payload encryption:** The .p12 binary and passphrase are serialized together as a JSON blob `{ p12: base64, passphrase }` before encryption. This ensures the signing pipeline can retrieve both in a single decrypt operation without managing two separate encrypted records.
- **Dry-run Google auth at upload:** `GoogleAuth.getAccessToken()` is called at upload time. This catches revoked service accounts, wrong key scopes, and network-level issues before they surface at pass generation time. Failure throws GOOGLE_AUTH_FAILED with the underlying error message.
- **Explicit activation flow:** A new upload always creates a 'pending' credential when one is already active. Operators call `/activate` manually to go live. This prevents accidental service disruption from a misconfigured cert immediately overriding the working one.
- **No RLS in credential service queries:** Credential routes are platform-admin-only (protected by PLATFORM_ADMIN_KEY bearer check), not tenant-scoped API keys. RLS would require set_config() which is appropriate for tenant API key operations but not platform admin.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Fixed `deletePreviousCredentials` to use proper date filter**
- **Found during:** Task 2 (credential service implementation)
- **Issue:** Initial implementation had a placeholder `void cutoff` comment -- the 7-day cutoff was calculated but not applied to the DB query
- **Fix:** Added `lt(tenantCredentials.updatedAt, cutoff)` to the WHERE clause using Drizzle's `lt` comparator; added `lt` to the drizzle-orm import
- **Files modified:** `src/services/credential.service.ts`
- **Verification:** TypeScript compiled with zero errors after fix
- **Committed in:** `789f1c0` (Task 2 commit)

---

**Total deviations:** 1 auto-fixed (Rule 1 bug)
**Impact on plan:** Minor correctness fix in an optional cleanup function. No scope creep.

## Issues Encountered

None. TypeScript compiled with zero errors after each task. Both validators and the credential service type-checked cleanly against the existing schema, encryption module, and error hierarchy.

## User Setup Required

None - credential upload endpoints are available but require a running PostgreSQL instance with the migration applied. No external service configuration required at this stage (Google auth dry-run requires a real service account at runtime, not at setup time).

## Next Phase Readiness

- Apple credential upload validates PKCS#12, extracts Pass Type ID and Team ID -- signing pipeline in Phase 3 can retrieve and decrypt credentials to sign .pkpass files
- Google credential upload validates JSON structure and confirms auth -- Google Wallet API calls in Phase 3 can retrieve and use stored credentials
- Rotation workflow is established -- operators can upload new credentials safely without disrupting active pass signing
- No blockers for Phase 1 Plan 03 (API key management) or Phase 2 (pass templates)

## Self-Check: PASSED

All 4 created files confirmed present on disk. Both task commits (4c050c3, 789f1c0) confirmed in git history.

---
*Phase: 01-multi-tenant-api-foundation*
*Completed: 2026-03-03*
