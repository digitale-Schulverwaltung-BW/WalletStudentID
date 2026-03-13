---
phase: 8
slug: infrastructure-plumbing
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-03-13
---

# Phase 8 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest 4.0.18 |
| **Config file** | `vitest.config.ts` (root) |
| **Quick run command** | `npx vitest run src/routes/admin-spa.test.ts` |
| **Full suite command** | `npx vitest run --coverage` |
| **Estimated runtime** | ~10 seconds (quick), ~30 seconds (full) |

---

## Sampling Rate

- **After every task commit:** Run `npx vitest run src/routes/admin-spa.test.ts`
- **After every plan wave:** Run `npx vitest run --coverage`
- **Before `/gsd:verify-work`:** Full suite must be green + manual Docker smoke test
- **Max feedback latency:** ~10 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| Wave 0 setup | 01 | 0 | INFRA-01,02,03 | unit | `npx vitest run src/routes/admin-spa.test.ts` | ❌ W0 | ⬜ pending |
| admin/ workspace | 01 | 1 | INFRA-01 | integration | `npx vitest run src/routes/admin-spa.test.ts -t "GET /admin"` | ❌ W0 | ⬜ pending |
| @fastify/static + SPA routes | 01 | 1 | INFRA-01, INFRA-02 | integration | `npx vitest run src/routes/admin-spa.test.ts -t "API namespace isolation"` | ❌ W0 | ⬜ pending |
| Vite CSP config | 01 | 1 | INFRA-03 | build artifact | `npx vitest run src/routes/admin-spa.test.ts -t "CSP"` | ❌ W0 | ⬜ pending |
| Dockerfile + CI | 02 | 2 | INFRA-04 | smoke (manual/CI) | `docker build -t walletstudentid-test . && docker run --rm walletstudentid-test ls dist/admin/index.html` | manual | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `src/routes/admin-spa.test.ts` — integration test stubs for INFRA-01, INFRA-02, INFRA-03
- [ ] `admin/package.json` — workspace declaration required before `npm install`
- [ ] `admin/vite.config.ts` — required before `build:admin` works
- [ ] `admin/index.html` + `admin/src/main.tsx` — minimum viable Vite entry point

*Wave 0 must be committed before Wave 1 tasks begin.*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| `docker build` exits 0 and `dist/admin/index.html` is in the image | INFRA-04 | Requires Docker daemon; not available in Vitest | `docker build -t walletstudentid-test . && docker run --rm walletstudentid-test ls dist/admin/index.html` |
| Admin SPA loads in browser without CSP errors | INFRA-03 (browser check) | Console CSP violations only visible in browser DevTools | Run `npm run build:all && npm start`, visit `/admin`, check DevTools console for CSP errors |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 15s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
