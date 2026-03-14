---
phase: 10
slug: platform-admin-features
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-03-14
---

# Phase 10 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest (existing, used in Phase 9) |
| **Config file** | `vitest.config.ts` (root) |
| **Quick run command** | `npx vitest run src/routes/admin-api/` |
| **Full suite command** | `npx vitest run` |
| **Estimated runtime** | ~10 seconds |

---

## Sampling Rate

- **After every task commit:** Run `npx vitest run src/routes/admin-api/`
- **After every plan wave:** Run `npx vitest run`
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** 10 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 10-01-01 | 01 | 0 | PLAT-01 | unit | `npx vitest run src/routes/admin-api/tenants.test.ts -t "GET /tenants"` | ❌ W0 | ⬜ pending |
| 10-01-02 | 01 | 0 | PLAT-02 | unit | `npx vitest run src/routes/admin-api/tenants.test.ts -t "POST /tenants"` | ❌ W0 | ⬜ pending |
| 10-01-03 | 01 | 0 | PLAT-03 | unit | `npx vitest run src/routes/admin-api/tenants.test.ts -t "PATCH /tenants"` | ❌ W0 | ⬜ pending |
| 10-01-04 | 01 | 0 | PLAT-04 | unit | `npx vitest run src/routes/admin-api/tenants.test.ts -t "DELETE /tenants"` | ❌ W0 | ⬜ pending |
| 10-01-05 | 01 | 0 | CRED-04 | unit | `npx vitest run src/routes/admin-api/tenants.test.ts -t "cert health"` | ❌ W0 | ⬜ pending |
| 10-02-01 | 02 | 0 | CRED-01 | unit | `npx vitest run src/routes/admin-api/credentials.test.ts -t "apple"` | ❌ W0 | ⬜ pending |
| 10-02-02 | 02 | 0 | CRED-02 | unit | `npx vitest run src/routes/admin-api/credentials.test.ts -t "google"` | ❌ W0 | ⬜ pending |
| 10-02-03 | 02 | 0 | CRED-03 | unit | `npx vitest run src/routes/admin-api/credentials.test.ts -t "activate"` | ❌ W0 | ⬜ pending |
| 10-03-01 | 03 | 0 | KEYS-01 | unit | `npx vitest run src/routes/admin-api/api-keys.test.ts -t "GET"` | ❌ W0 | ⬜ pending |
| 10-03-02 | 03 | 0 | KEYS-02 | unit | `npx vitest run src/routes/admin-api/api-keys.test.ts -t "POST"` | ❌ W0 | ⬜ pending |
| 10-03-03 | 03 | 0 | KEYS-03 | unit | `npx vitest run src/routes/admin-api/api-keys.test.ts -t "DELETE"` | ❌ W0 | ⬜ pending |
| 10-04-01 | 04 | 0 | JOBS-01 | unit | `npx vitest run src/routes/admin-api/jobs.test.ts` | ❌ W0 | ⬜ pending |
| 10-04-02 | 04 | 1 | JOBS-02 | manual | n/a — verify in browser | n/a | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `src/routes/admin-api/tenants.test.ts` — stubs for PLAT-01, PLAT-02, PLAT-03, PLAT-04, CRED-04
- [ ] `src/routes/admin-api/credentials.test.ts` — stubs for CRED-01, CRED-02, CRED-03
- [ ] `src/routes/admin-api/api-keys.test.ts` — stubs for KEYS-01, KEYS-02, KEYS-03
- [ ] `src/routes/admin-api/jobs.test.ts` — stubs for JOBS-01
- [ ] Mock pattern: `vi.mock('../../services/tenant.service.js')` following Phase 9 pattern from `src/routes/admin-api/auth.test.ts`

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Jobs list auto-refresh without manual reload | JOBS-02 | Requires browser polling observation | Open jobs list page, trigger a bulk job, verify list updates every ~5s without refreshing |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 10s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
