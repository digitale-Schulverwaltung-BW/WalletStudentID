---
phase: 5
slug: pass-lifecycle-google-callbacks
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-03-06
---

# Phase 5 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest 4.x |
| **Config file** | none — discovered via `package.json` `"test": "vitest run"` |
| **Quick run command** | `npx vitest run --reporter=verbose src/services/pass.service.test.ts` |
| **Full suite command** | `npx vitest run` |
| **Estimated runtime** | ~15 seconds |

---

## Sampling Rate

- **After every task commit:** Run `npx vitest run --reporter=verbose <specific test file>`
- **After every plan wave:** Run `npx vitest run`
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** ~15 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 5-01-01 | 01 | 1 | LIFE-06 | unit | `npx vitest run src/db/schema.ts` | ❌ W0 | ⬜ pending |
| 5-01-02 | 01 | 1 | LIFE-07 | unit | `npx vitest run src/lib/signers/apple.signer.test.ts` | ✅ (modify) | ⬜ pending |
| 5-01-03 | 01 | 1 | LIFE-07 | unit | `npx vitest run src/lib/signers/google.signer.test.ts` | ❌ W0 | ⬜ pending |
| 5-02-01 | 02 | 2 | LIFE-02/03/04 | unit | `npx vitest run src/services/pass.service.test.ts` | ❌ W0 | ⬜ pending |
| 5-02-02 | 02 | 2 | LIFE-05 | unit | `npx vitest run src/services/pass.service.test.ts` | ❌ W0 | ⬜ pending |
| 5-02-03 | 02 | 2 | LIFE-05 | unit | `npx vitest run src/routes/apple-wallet/v1/latest-pass.test.ts` | ✅ (modify) | ⬜ pending |
| 5-02-04 | 02 | 2 | LIFE-06 | unit | `npx vitest run src/routes/v1/passes.test.ts` | ❌ W0 | ⬜ pending |
| 5-03-01 | 03 | 3 | GCALL-01 | unit | `npx vitest run src/routes/google-wallet/v1/callbacks.test.ts` | ❌ W0 | ⬜ pending |
| 5-03-02 | 03 | 3 | GCALL-02 | unit | `npx vitest run src/routes/google-wallet/v1/callbacks.test.ts` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `src/services/pass.service.test.ts` — stubs for LIFE-02, LIFE-03, LIFE-04, LIFE-05 (updatePass, voidPass)
- [ ] `src/routes/v1/passes.test.ts` — stubs for LIFE-06 (PATCH/DELETE route handlers + status field in GET response)
- [ ] `src/routes/google-wallet/v1/callbacks.test.ts` — stubs for GCALL-01, GCALL-02
- [ ] `src/lib/signers/google.signer.test.ts` — stubs for LIFE-04, LIFE-07 (walletPatch helper, validTimeInterval)

Existing test files that need modification (not creation):
- `src/routes/apple-wallet/v1/latest-pass.test.ts` — add test case for 401 on voided passes (LIFE-05)
- `src/lib/signers/apple.signer.test.ts` — add test for expirationDate in PKPass props (LIFE-07)

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| OBJECT_SAVE callback actually triggers when a student adds pass to Android Wallet | GCALL-01 | Requires live Google Wallet device | Add pass on Android device; verify google_installed_at set in DB |
| APNs push delivers to real iOS device after PATCH | LIFE-03 | Requires physical iOS device with registered pass | Update student data; verify pass updates on device within 30s |
| Apple Wallet removes pass after DELETE (server returns 401) | LIFE-05 | Requires physical iOS device | Delete pass via API; verify Wallet app removes pass on next sync |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 15s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
