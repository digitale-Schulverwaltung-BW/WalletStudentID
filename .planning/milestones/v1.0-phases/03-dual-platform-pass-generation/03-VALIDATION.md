---
phase: 3
slug: dual-platform-pass-generation
status: complete
nyquist_compliant: false
wave_0_complete: true
created: 2026-03-06
---

# Phase 3 — Validation Strategy

> Per-phase validation contract. Reconstructed from artifacts (State B) on 2026-03-06.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | vitest |
| **Config file** | none (auto-discovery) |
| **Quick run command** | `npm test -- --reporter=verbose` |
| **Full suite command** | `npm test` |
| **Estimated runtime** | ~2 seconds |

---

## Sampling Rate

- **After every task commit:** Run `npm test -- --reporter=verbose`
- **After every plan wave:** Run `npm test`
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** ~2 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 03-01-01 | 01 | 1 | PASS-07, PASS-10, PASS-11 | unit | `npx vitest run src/lib/link-tokens.test.ts` | ✅ | ✅ green |
| 03-01-02 | 01 | 1 | LIFE-01 | manual | n/a — DB migration, requires live PostgreSQL | n/a | ⬜ manual |
| 03-02-01 | 02 | 2 | PASS-01, PASS-05, PASS-06 | manual | n/a — requires passkit-generator, node-forge, real p12 cert, network | n/a | ⬜ manual |
| 03-03-01 | 03 | 2 | PASS-02, PASS-08, PASS-09 | manual | n/a — requires googleapis, Google Wallet API, service account credentials | n/a | ⬜ manual |
| 03-04-01 | 04 | 3 | PASS-10 | manual | n/a — orchestration layer requires live DB + both signers | n/a | ⬜ manual |
| 03-04-02 | 04 | 3 | PASS-07 | manual | n/a — pass service idempotency requires live DB | n/a | ⬜ manual |
| 03-05-01 | 05 | 4 | PASS-07 | manual | n/a — download endpoint requires live DB + Apple signing pipeline | n/a | ⬜ manual |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

Existing infrastructure covers all phase requirements. No framework installation needed.

Test files created by Nyquist audit (2026-03-06):
- `src/lib/link-tokens.test.ts` — 15 tests for PASS-11 (generateDownloadToken, verifyDownloadToken, buildAppleDownloadUrl, LINK_TTL_SECONDS)

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| passes table created with correct columns, RLS, and idempotency index | LIFE-01 | Requires live PostgreSQL + migration runner | Apply 0002_passes.sql; verify `\d passes`; check unique index on (tenant_id, external_id) and RLS policy |
| generateApplePkpass() produces valid signed .pkpass ZIP | PASS-01 | Requires passkit-generator + real p12 cert + WWDR PEM + network image URLs | POST /v1/passes with valid Apple credentials; unzip response; verify manifest.json hashes and signature |
| Image HEAD validation rejects non-image URLs before download | PASS-05 | Requires live fetch / HTTP mock server | POST /v1/passes with an invalid image URL; expect failure with image validation error |
| node-forge p12 PEM extraction works with real tenant cert | PASS-06 | Requires a real .p12 file + passphrase | Supply an actual Apple signing p12 through /v1/credentials/apple; POST /v1/passes; verify .pkpass is signed |
| createGooglePass() creates GenericClass and GenericObject via API | PASS-02 | Requires live Google Wallet API + service account credentials | POST /v1/passes with Google credentials; verify objectId returned and class/object visible in Google Console |
| Google classId format: {issuerId}.{tenantId}.{themeId} | PASS-08 | Requires live Google Wallet API | Inspect pass record google_object_id; derive classId; verify format matches |
| Google objectId format: {issuerId}.{tenantId}_{passUuid} | PASS-09 | Requires live Google Wallet API | Inspect pass record google_object_id; verify UUID portion is not derived from student data |
| Pass UUID is random (never derived from student data) | PASS-10 | Requires live pass creation flow | Create two passes for same student with different external_ids; verify UUIDs are unrelated to student fields |
| On-demand .pkpass download regenerates from stored snapshot | PASS-07 | Requires live DB + full signing pipeline | Create pass, call GET /v1/passes/:id/apple.pkpass with valid HMAC token; verify ZIP binary; verify 410 on expired token |
| Idempotency: same external_id returns same pass with fresh links | PASS-10 | Requires live DB | POST /v1/passes twice with same external_id; verify same pass record returned with fresh HMAC token |

---

## Validation Sign-Off

- [x] All tasks have automated verify or manual-only justification
- [x] PASS-11 (link-tokens) covered by 15 automated unit tests — all green
- [x] All signer/DB/orchestration requirements marked manual-only with clear test instructions
- [x] No watch-mode flags
- [x] Feedback latency ~2s (for automated tests)
- [ ] `nyquist_compliant: true` — NOT set; 9/10 requirements are manual-only

**Approval:** approved 2026-03-06

---

## Validation Audit 2026-03-06

| Metric | Count |
|--------|-------|
| Gaps found | 10 |
| Resolved (automated) | 1 (PASS-11) |
| Escalated to manual-only | 9 |
| New tests written | 15 |
| Total suite size | 175 |
