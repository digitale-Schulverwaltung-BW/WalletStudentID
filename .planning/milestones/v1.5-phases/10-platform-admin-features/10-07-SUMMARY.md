---
plan: 10-07
phase: 10-platform-admin-features
title: Bulk Jobs Page with Auto-Refresh
status: complete
completed: 2026-03-14
subsystem: admin-ui
tags: [jobs, polling, tanstack-query, auto-refresh]
requirements: [JOBS-01, JOBS-02]

dependency_graph:
  requires: [10-04, 10-05, 10-06]
  provides: [bulk-jobs-ui, auto-refresh-polling]
  affects: [admin/src/routeTree.gen.ts]

tech_stack:
  added: []
  patterns:
    - TanStack Query refetchInterval: 5000 for live polling without manual reload
    - Status badge variants mapped from job status (queued/processing/completed/failed)

key_files:
  created:
    - admin/src/routes/_platform/jobs.tsx
  modified:
    - admin/src/routeTree.gen.ts (auto-regenerated, includes /_platform/jobs)

decisions:
  - Ran vite build directly before tsc -b to break chicken-and-egg: new route file references routeTree types that only exist after vite generates them. Same pattern as plan 10-06.

metrics:
  duration_seconds: 122
  completed_date: 2026-03-14
  tasks_completed: 3
  files_changed: 2
---

# Phase 10 Plan 07: Bulk Jobs Page with Auto-Refresh Summary

**One-liner:** Bulk jobs monitoring page at /jobs with 5-second TanStack Query polling showing cross-tenant job status.

## What Was Built

`admin/src/routes/_platform/jobs.tsx` — Bulk jobs page showing last 50 cross-tenant jobs with live auto-refresh:

- `useQuery({ queryKey: ['admin', 'jobs'], queryFn: () => apiFetch('/admin/api/jobs'), refetchInterval: 5000 })` — polls every 5 seconds without manual reload (JOBS-02)
- Table columns: Tenant, Job ID (8-char UUID prefix), Operation, Status badge, Total, Processed, Failed, Created
- Status badge color coding: queued=neutral, processing=yellow, completed=green, failed=red (JOBS-01)
- Tenant name falls back to "Unknown" when tenant deleted (null left-join result)
- Numeric columns show "—" for null values
- Loading/empty/error states present
- Page heading includes "(auto-refreshes every 5s)" hint for visual verification

## Key Files

### Created
- `admin/src/routes/_platform/jobs.tsx`

### Modified (auto-generated)
- `admin/src/routeTree.gen.ts` — regenerated to include `/_platform/jobs` route

## Verification

- `tsc -b --noEmit` passes with 0 errors (server + admin workspaces)
- `npm run build` succeeds (1968 modules, 2.14s)
- `npx vitest run` — 35 test files, 319 tests, all GREEN
- `routeTree.gen.ts` includes `/_platform/jobs` entry confirmed via grep
- `refetchInterval: 5000` present in useQuery call confirmed via grep
- checkpoint:human-verify auto-approved (auto_advance: true in config.json)

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Chicken-and-egg: routeTree types not yet generated**
- **Found during:** Task 1
- **Issue:** `npm run build` (tsc -b first) failed with TS2345 because routeTree.gen.ts didn't yet know about /_platform/jobs, causing the `createFileRoute` call to fail type checking
- **Fix:** Ran `npx vite build` directly first to regenerate routeTree.gen.ts, then ran `npm run build` successfully — exact same pattern used in plan 10-06
- **Files modified:** admin/src/routeTree.gen.ts
- **Commit:** 349e4c5

## Auth Gates

None.

## Self-Check: PASSED

- admin/src/routes/_platform/jobs.tsx — FOUND
- .planning/phases/10-platform-admin-features/10-07-SUMMARY.md — FOUND
- commit 349e4c5 — FOUND
