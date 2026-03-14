---
phase: 10-platform-admin-features
plan: 04
subsystem: admin-api
tags: [jobs, drizzle, cross-tenant, platform-admin]
dependency_graph:
  requires: [10-01]
  provides: [JOBS-01]
  affects: [src/app.ts]
tech_stack:
  added: []
  patterns: [Drizzle leftJoin for cross-table reads, platform_admin onRequest role guard]
key_files:
  created:
    - src/routes/admin-api/jobs.ts
  modified:
    - src/app.ts
    - src/routes/admin-api/jobs.test.ts
decisions:
  - adminSessionPlugin registered in test helper to populate request.adminSession from JWT — mirrors production registration pattern
metrics:
  duration: 2m
  completed_date: "2026-03-14"
  tasks_completed: 1
  files_changed: 3
---

# Phase 10 Plan 04: Cross-Tenant Bulk Jobs Listing Summary

**One-liner:** `GET /admin/api/jobs` returns last 50 bulk jobs across all tenants with tenantName joined from the tenants table, platform_admin only.

## What Was Built

Implemented `adminApiJobsRoutes` Fastify plugin at `src/routes/admin-api/jobs.ts`:

- `GET /jobs` executes a Drizzle `leftJoin` on `tenants` to include `tenantName` alongside each job row
- `.orderBy(desc(bulkJobs.createdAt)).limit(50)` — newest 50 jobs across all tenants
- `onRequest` hook returns 403 FORBIDDEN for any role other than `platform_admin`
- Registered in `src/app.ts` under `/admin/api` prefix, after `adminApiAuthRoutes`

## Tasks

| Task | Name | Commit | Status |
|------|------|--------|--------|
| 1 | Jobs listing route + app.ts registration | 50ef0a0 | Complete |

## TDD Trace

- **RED commit:** `0b89c2c` — proper Fastify inject tests replacing placeholder stubs
- **GREEN commit:** `50ef0a0` — route implementation + app.ts registration

## Deviations from Plan

### Auto-fixed Issues

None — plan executed exactly as written.

**Note:** Pre-existing TypeScript errors in `credentials.test.ts` (missing module) and `tenants.test.ts` (type cast issues) are out of scope for this plan. These pre-date 10-04 and are tracked for their respective implementation plans.

## Self-Check: PASSED

- `src/routes/admin-api/jobs.ts` — FOUND
- Commit `50ef0a0` — FOUND (feat(10-04): implement GET /admin/api/jobs)
- JOBS-01 tests GREEN: 2 passed
