# Roadmap: WalletStudentID

## Milestones

- [x] **v1.0 MVP** — Phases 1-5 (shipped 2026-03-07)
- [ ] **v1.1 Bulk Operations + Cert Alerting** — Phases 6-7 (in progress)

## Phases

<details>
<summary>[x] v1.0 MVP (Phases 1-5) — SHIPPED 2026-03-07</summary>

- [x] Phase 1: Multi-Tenant API Foundation (4/4 plans) — completed 2026-03-03
- [x] Phase 2: Theme System (4/4 plans) — completed 2026-03-03
- [x] Phase 3: Dual-Platform Pass Generation (5/5 plans) — completed 2026-03-06
- [x] Phase 4: Apple Callback Web Service (3/3 plans) — completed 2026-03-06
- [x] Phase 5: Pass Lifecycle + Google Callbacks (3/3 plans) — completed 2026-03-06

Full phase details: .planning/milestones/v1.0-ROADMAP.md

</details>

### v1.1 Bulk Operations + Cert Alerting (In Progress)

**Milestone Goal:** Extend the API with async batch pass processing and proactive certificate expiration monitoring so SIS operators can onboard full student cohorts efficiently and operations teams receive advance warning before Apple certificates expire.

**Pre-work (start of Phase 6):**
- Upgrade node-forge to >= 1.3.2 (CVE-2025-12816 patch)
- `npm install pg-boss@^12 p-limit@^6` (note: ^12, not ^10 — Node 24 satisfies >=22.12 requirement)
- `npm install nodemailer@^8 && npm install -D @types/nodemailer`
- Add SMTP env vars to `src/config.ts` and `.env.example`

- [x] **Phase 6: Bulk Pass Operations** - Async bulk create/update/delete via pg-boss job queue with per-item partial success and tenant-isolated status polling (completed 2026-03-09)
- [x] **Phase 7: Certificate Expiration Alerting** - Daily cron cert expiry scanner with threshold-based SMTP alerts, deduplication, and ops visibility endpoint (completed 2026-03-09)

## Phase Details

### Phase 6: Bulk Pass Operations
**Goal**: SIS operators can submit up to 500 student passes in a single API call, get a job ID immediately, and poll for per-item results — without risking data leakage across tenants or pool exhaustion from concurrent processing
**Depends on**: Phase 5 (v1.0 complete)
**Requirements**: BULK-01, BULK-02, BULK-03, BULK-04, BULK-05, BULK-06
**Success Criteria** (what must be TRUE):
  1. Operator sends POST /v1/passes/bulk with 500 student records and receives 202 Accepted with a jobId within normal HTTP response time (no timeout waiting for pass generation)
  2. Operator polls GET /v1/jobs/:jobId and sees each student record marked succeeded or failed, plus a summary with total/succeeded/failed/pending counts
  3. One student record with invalid data causes only that item to fail; all other items in the batch continue processing and complete
  4. Operator can patch existing passes and delete/void passes in bulk via PATCH /v1/passes/bulk and DELETE /v1/passes/bulk, each returning a jobId
  5. A tenant polling a jobId created by a different tenant receives 404, not the other tenant's job data
**Plans**: 6 plans

Plans:
- [ ] 06-01-PLAN.md — DB migration + pg-boss queue plugin + Wave 0 test scaffolds
- [ ] 06-02-PLAN.md — POST /v1/passes/bulk route + bulk-pass-create worker (BULK-01, BULK-03)
- [ ] 06-03-PLAN.md — PATCH + DELETE /v1/passes/bulk routes + update/delete workers (BULK-04, BULK-05)
- [ ] 06-04-PLAN.md — GET /v1/jobs/:jobId status polling + 24-hour cleanup cron (BULK-02, BULK-06)
- [ ] 06-05-PLAN.md — Gap closure: DELETE worker field name fix + BULK-06 test hardening (BULK-05, BULK-06)
- [ ] 06-06-PLAN.md — Gap closure: job[0].data fix in all 3 workers + TS type errors cleanup (BULK-01, BULK-03, BULK-04, BULK-05)

### Phase 7: Certificate Expiration Alerting
**Goal**: Operations team receives email at 60, 30, and 7 days before any Apple p12 certificate expires, each threshold fires exactly once per credential, and a single API call shows current expiry status for all tenants
**Depends on**: Phase 6
**Requirements**: CERT-01, CERT-02, CERT-03, CERT-04
**Success Criteria** (what must be TRUE):
  1. When an Apple credential's p12 expires in 60 days, 30 days, or 7 days, an alert email is sent to the configured recipient
  2. Running the daily cert check 60 consecutive days before expiry sends exactly three emails (one at each threshold), not 60
  3. Operator calls GET /v1/credentials/status and sees each Apple credential's tenant, expiry date, and days-remaining in a single response
  4. When SMTP environment variables are not set, cert threshold warnings appear in the application log (log.warn) instead of crashing or silently doing nothing
**Plans**: 5 plans

Plans:
- [ ] 07-01-PLAN.md — nodemailer install + optional SMTP env vars in config + Wave 0 test scaffolds
- [ ] 07-02-PLAN.md — cert-alert.service.ts: checkCertificates() with threshold loop, deduplication, SMTP fallback (CERT-01, CERT-02, CERT-04)
- [ ] 07-03-PLAN.md — GET /v1/credentials/status route with tenantAuth (CERT-03)
- [ ] 07-04-PLAN.md — cert-check cron plugin + wire both into app.ts (CERT-01, CERT-02, CERT-03, CERT-04)
- [ ] 07-05-PLAN.md — Gap closure: double-prefix fix in app.ts + makeFastify destructuring bug fix (CERT-03, CERT-04)

## Progress

| Phase | Milestone | Plans Complete | Status | Completed |
|-------|-----------|----------------|--------|-----------|
| 1. Multi-Tenant API Foundation | v1.0 | 4/4 | Complete | 2026-03-03 |
| 2. Theme System | v1.0 | 4/4 | Complete | 2026-03-03 |
| 3. Dual-Platform Pass Generation | v1.0 | 5/5 | Complete | 2026-03-06 |
| 4. Apple Callback Web Service | v1.0 | 3/3 | Complete | 2026-03-06 |
| 5. Pass Lifecycle + Google Callbacks | v1.0 | 3/3 | Complete | 2026-03-06 |
| 6. Bulk Pass Operations | 6/6 | Complete   | 2026-03-09 | - |
| 7. Certificate Expiration Alerting | 5/5 | Complete   | 2026-03-10 | - |
