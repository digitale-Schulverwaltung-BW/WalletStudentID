---
phase: "01"
slug: multi-tenant-api-foundation
status: complete
nyquist_compliant: true
wave_0_complete: true
created: 2026-03-06
audited: 2026-03-06
---

# Phase 01 — Validation Strategy

> Per-phase validation contract for Nyquist coverage. Retroactively created from phase artifacts.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | vitest ^4.0.18 |
| **Config file** | none — vitest defaults (discovers `**/*.test.ts`) |
| **Quick run command** | `npm test -- --reporter=dot` |
| **Full suite command** | `npm test` |
| **Estimated runtime** | ~3 seconds (unit + lightweight integration, no DB) |

---

## Sampling Rate

- **After every task commit:** Run `npm test -- --reporter=dot`
- **After every plan wave:** Run `npm test`
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** ~3 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 01-01 T4 | 01-01 | 1 | API-02 | unit | `npx vitest run src/lib/encryption.test.ts` | yes | green |
| 01-01 T2 | 01-01 | 1 | API-02, API-03 | unit | `npx vitest run src/lib/errors.test.ts` | yes | green |
| 01-01 T2 | 01-01 | 1 | API-03 | integration | `npx vitest run src/plugins/error-handler.test.ts` | yes | green |
| 01-02 T1 | 01-02 | 2 | TENANT-01, TENANT-06 | unit | `npx vitest run src/services/tenant.service.test.ts` | yes | green |
| 01-02 T2 | 01-02 | 2 | API-05 | integration | `npx vitest run src/routes/health.test.ts` | yes | green |
| 01-03 T1 | 01-03 | 3 | TENANT-02 | unit | `npx vitest run src/services/api-key.service.test.ts` | yes | green |
| 01-03 T2 | 01-03 | 3 | TENANT-05 | integration | `npx vitest run src/plugins/tenant-auth.test.ts` | yes | green |
| 01-04 T1 | 01-04 | 2 | TENANT-03 | unit | `npx vitest run src/lib/validators/apple-certificate.test.ts` | yes | green |
| 01-04 T1 | 01-04 | 2 | TENANT-04 | unit | `npx vitest run src/lib/validators/google-service-account.test.ts` | yes | green |

*Status: green = passing as of 2026-03-06*

---

## Wave 0 Requirements

Retroactively created. Existing infrastructure covers all phase requirements. No Wave 0 stub creation needed.

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| PostgreSQL RLS: query without tenant context returns zero rows | TENANT-07 | Requires live PostgreSQL with migration applied | `psql -c "SELECT * FROM api_keys"` (without SET app.tenant_id) — expect 0 rows |
| Google dry-run auth with real service account | TENANT-04 (partial) | `getAccessToken()` requires Google network connectivity and real credentials | Upload real service account JSON via `POST /v1/tenants/{id}/credentials/google`; valid → 201, revoked → 400 GOOGLE_AUTH_FAILED |
| Apple .p12 upload with real Apple Developer certificate | TENANT-03 (partial) | Real Apple Developer cert required to verify CN/OU field extraction exactly | Upload real .p12 via `POST /v1/tenants/{id}/credentials/apple`; verify passTypeId, teamId, expiresAt in response |
| TypeScript compilation | API-04 | tsc not available in automation context | `npx tsc --noEmit` — expect exit code 0 |

---

## Validation Audit 2026-03-06

| Metric | Count |
|--------|-------|
| Gaps found | 8 auto-testable, 2 manual-only |
| Resolved | 8 (auto-testable) |
| Escalated to manual-only | 2 (RLS + Google auth dry-run) |
| Total tests generated | 81 across 9 files |

---

## Validation Sign-Off

- [x] All tasks have automated verify or manual-only justification
- [x] Sampling continuity: all 9 plan tasks have automated coverage
- [x] Wave 0 covers all MISSING references (retroactive)
- [x] No watch-mode flags in test commands
- [x] Feedback latency < 5s
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** approved 2026-03-06
