---
status: complete
phase: 06-bulk-pass-operations
source: 06-01-SUMMARY.md, 06-02-SUMMARY.md, 06-03-SUMMARY.md, 06-04-SUMMARY.md, 06-05-SUMMARY.md, 06-06-SUMMARY.md
started: 2026-03-11T00:00:00Z
updated: 2026-03-13T00:00:00Z
---

## Current Test

number: 3
name: PATCH /v1/passes/bulk — Bulk Update
expected: |
  PATCH /v1/passes/bulk with `{ items: [{ id: <uuid>, student: {...} }] }` returns
  HTTP 202 immediately with `jobId` and `statusUrl`. The response does not wait for
  passes to be updated.
awaiting: user response

## Tests

### 1. Cold Start Smoke Test
expected: Kill any running server. Start fresh. Server boots without errors and a basic API call returns live data.
result: pass

### 2. POST /v1/passes/bulk — Bulk Create
expected: POST /v1/passes/bulk with a valid array of student items returns HTTP 202 immediately (not after processing) with a JSON body containing `jobId` (UUID) and `statusUrl` (path to poll).
result: pass

### 3. PATCH /v1/passes/bulk — Bulk Update
expected: PATCH /v1/passes/bulk with `{ items: [{ id: <uuid>, student: {...} }] }` returns HTTP 202 immediately with `jobId` and `statusUrl`. The response does not wait for passes to be updated.
result: pass

### 4. DELETE /v1/passes/bulk — Bulk Delete
expected: DELETE /v1/passes/bulk with `{ ids: [<uuid>, ...] }` returns HTTP 202 immediately with `jobId` and `statusUrl`.
result: pass

### 5. GET /v1/jobs/:jobId — Job Status Polling
expected: After submitting a bulk operation, GET /v1/jobs/:jobId (using the jobId from the 202 response) returns 200 with a flat object containing `id`, `status` (e.g. "processing" or "completed"), and summary counts (`total`, `succeeded`, `failed`, `pending`) plus an `items` array.
result: pass

### 6. Tenant Isolation — Cross-Tenant Job 404
expected: Attempting GET /v1/jobs/:jobId where the jobId belongs to a different tenant returns 404 (not the job data). A tenant cannot see another tenant's job.
result: pass

### 7. Max Items Limit — 422 on Overflow
expected: POST /v1/passes/bulk with more than 500 items returns HTTP 422 (not 202). The response should indicate the limit was exceeded.
result: pass

### 8. Bulk Cleanup Cron — Registered at Startup
expected: Server logs at startup mention the bulk-cleanup cron being registered (or no error about it). The cron is scheduled to run at 04:00 daily to delete bulk_jobs older than 24 hours.
result: pass

## Summary

total: 8
passed: 8
issues: 0
pending: 0
skipped: 0

## Gaps

[none yet]
