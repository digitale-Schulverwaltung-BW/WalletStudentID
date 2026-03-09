# Requirements: WalletStudentID

**Defined:** 2026-03-07
**Core Value:** When a school management system creates a pass, the student receives working download links for both Apple and Google wallets.

## v1.1 Requirements

Requirements for v1.1 milestone. Each maps to roadmap phases.

### Bulk Pass Operations

- [x] **BULK-01**: Operator can submit up to 500 pass creates in a single `POST /v1/passes/bulk` call and receive a `jobId` immediately (202 Accepted)
- [x] **BULK-02**: Operator can poll `GET /v1/jobs/:jobId` to view per-item status (succeeded/failed) and summary counts (total/succeeded/failed/pending)
- [x] **BULK-03**: A failed item in a bulk create does not abort other items — each processes independently
- [x] **BULK-04**: Operator can update up to 500 existing passes via `PATCH /v1/passes/bulk` with async processing
- [x] **BULK-05**: Operator can delete/void up to 500 passes via `DELETE /v1/passes/bulk` with async processing
- [x] **BULK-06**: Bulk job status is tenant-isolated — a tenant can only access job records they created

### Certificate Expiration Alerting

- [x] **CERT-01**: System sends email alert at 60, 30, and 7 days before an Apple p12 certificate expires
- [x] **CERT-02**: Each threshold alert fires exactly once per credential (no duplicate emails across daily checks)
- [x] **CERT-03**: Operator can view expiry status for all Apple credentials via `GET /v1/credentials/status`
- [x] **CERT-04**: Alert email delivery is configurable via SMTP environment variables; falls back to `log.warn` if SMTP is not configured

## v1.2 Requirements

Deferred to future release. Tracked but not in current roadmap.

### Bulk Operations

- **BULK-07**: Idempotency-Key header support on bulk endpoints — prevents duplicate pass creation on SIS retry

### Certificate Alerting

- **CERT-05**: Google service account key age alerting (policy-based rotation reminders, configurable threshold)
- **CERT-06**: Daily re-send alerts during 7-day critical window

### Webhook Notifications

- **WBHK-01**: System notifies SIS via webhook on pass lifecycle events (installed, removed, expired, error)

## Out of Scope

Explicitly excluded. Documented to prevent scope creep.

| Feature | Reason |
|---------|--------|
| Real-time job progress (SSE/WebSocket) | Polling every 2-5 seconds is sufficient; streaming adds complexity |
| Automatic server-side item retry | Expose `retryable` flag; let SIS resubmit a follow-up batch |
| Google credential expiry alerting (v1.1) | Service account keys have no cryptographic expiry; deferred to v1.2 as rotation-age alerting |
| Webhook alert channel for cert alerts | Email first; webhook adds per-tenant config complexity; deferred |
| Admin web UI | Deferred to v1.5 |
| Theme editor | Deferred to v2.0 |

## Traceability

Which phases cover which requirements. Updated during roadmap creation.

| Requirement | Phase | Status |
|-------------|-------|--------|
| BULK-01 | Phase 6 | Complete |
| BULK-02 | Phase 6 | Complete |
| BULK-03 | Phase 6 | Complete |
| BULK-04 | Phase 6 | Complete |
| BULK-05 | Phase 6 | Complete |
| BULK-06 | Phase 6 | Complete |
| CERT-01 | Phase 7 | Complete |
| CERT-02 | Phase 7 | Complete |
| CERT-03 | Phase 7 | Complete |
| CERT-04 | Phase 7 | Complete |

**Coverage:**
- v1.1 requirements: 10 total
- Mapped to phases: 10
- Unmapped: 0 ✓

---
*Requirements defined: 2026-03-07*
*Last updated: 2026-03-07 after roadmap creation*
