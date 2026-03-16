---
phase: 11-tenant-admin-features
plan: "01"
subsystem: admin-api
tags: [tdd, wave-0, passes, tenant-admin]
dependency_graph:
  requires: []
  provides: [passes-test-contract]
  affects: [11-02-PLAN]
tech_stack:
  added: []
  patterns: [vitest-mock-db-chain, vi-mock-service-layer]
key_files:
  created:
    - src/routes/admin-api/passes.test.ts
  modified: []
decisions:
  - Mock DB chain (select/from/where/orderBy/limit/offset) follows exact tenants.test.ts pattern
  - voidPass mocked via vi.mock of pass.service.js — test isolation without real DB
  - buildAppleDownloadUrl mocked to return fixed URL — avoids HMAC/secret dependency in tests
  - NotFoundError imported dynamically in PASS-06 test to verify error propagation path
  - googleUrl expectation uses pay.google.com pattern — matches Google Wallet save link shape
metrics:
  duration_minutes: 5
  completed_date: "2026-03-16"
  tasks_completed: 1
  files_created: 1
  files_modified: 0
---

# Phase 11 Plan 01: Passes Admin API Test Stubs (Wave 0) Summary

**One-liner:** Failing test stubs for all 7 passes admin endpoint behaviors using mocked Drizzle chain and service layer.

## What Was Built

Created `src/routes/admin-api/passes.test.ts` with 10 test cases covering PASS-01 through PASS-07 plus role guard. The file imports from `./passes.js` which does not yet exist, causing `vitest run` to exit with code 1 (RED). This is the intended Wave 0 state — Plan 02 will implement `passes.ts` to drive all tests to GREEN.

## Tasks Completed

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | Write failing test stubs for passes admin API (Wave 0) | 0aeaa1a | src/routes/admin-api/passes.test.ts |

## Behaviors Covered

- **PASS-01** — GET /passes: empty response with pagination defaults; paginated rows scoped to tenant
- **PASS-02** — GET /passes?status=voided: only voided passes returned
- **PASS-03** — GET /passes?sort=name&dir=asc and sort=created_at&dir=desc: accepted without error
- **PASS-05** — GET /passes/:id: full detail row; 404 for wrong tenant
- **PASS-06** — DELETE /passes/:id: 204 + voidPass called with tenantId; 404 when voidPass throws NotFoundError
- **PASS-07** — POST /passes/:id/reissue-links: returns appleUrl (URL string) and googleUrl (pay.google.com)
- **Role guard** — platform_admin gets 403 on list, delete, and reissue-links endpoints

## Verification

```
npx vitest run src/routes/admin-api/passes.test.ts
# Exit code: 1 (RED — Cannot find module '/src/routes/admin-api/passes.js')
```

## Deviations from Plan

None - plan executed exactly as written.

## Self-Check: PASSED
