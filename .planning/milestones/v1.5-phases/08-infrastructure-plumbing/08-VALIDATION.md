---
phase: 8
slug: infrastructure-plumbing
status: complete
nyquist_compliant: true
wave_0_complete: true
created: 2026-03-13
audited: 2026-03-16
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
| Wave 0 setup | 01 | 0 | INFRA-01,02,03 | unit | `npx vitest run src/routes/admin-spa.test.ts` | ✅ | ✅ green |
| admin/ workspace | 01 | 1 | INFRA-01 | integration | `npx vitest run src/routes/admin-spa.test.ts -t "GET /admin"` | ✅ | ✅ green |
| @fastify/static + SPA routes | 02 | 2 | INFRA-01, INFRA-02 | integration | `npx vitest run src/routes/admin-spa.test.ts -t "API namespace isolation"` | ✅ | ✅ green |
| Vite CSP config | 01 | 1 | INFRA-03 | build artifact | `npx vitest run src/routes/admin-spa.test.ts -t "CSP"` | ✅ | ✅ green |
| Dockerfile + CI | 02 | 2 | INFRA-04 | smoke (manual/CI) | `docker build -t walletstudentid-test . && docker run --rm walletstudentid-test ls dist/admin/index.html` | manual | ✅ manual-verified |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [x] `src/routes/admin-spa.test.ts` — integration test stubs for INFRA-01, INFRA-02, INFRA-03
- [x] `admin/package.json` — workspace declaration required before `npm install`
- [x] `admin/vite.config.ts` — required before `build:admin` works
- [x] `admin/index.html` + `admin/src/main.tsx` — minimum viable Vite entry point

*Wave 0 must be committed before Wave 1 tasks begin.*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| `docker build` exits 0 and `dist/admin/index.html` is in the image | INFRA-04 | Requires Docker daemon; not available in Vitest | `docker build -t walletstudentid-test . && docker run --rm walletstudentid-test ls dist/admin/index.html` |
| Admin SPA loads in browser without CSP errors | INFRA-03 (browser check) | Console CSP violations only visible in browser DevTools | Run `npm run build:all && npm start`, visit `/admin`, check DevTools console for CSP errors |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references
- [x] No watch-mode flags
- [x] Feedback latency < 15s
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** complete

---

## Validation Audit 2026-03-16

| Metric | Count |
|--------|-------|
| Gaps found | 0 |
| Resolved | 0 |
| Escalated | 0 |

All 4 requirements (INFRA-01 through INFRA-04) have verification coverage:
- INFRA-01: 5 automated tests (GET /admin 200, root div, trailing slash, SPA fallback, static asset)
- INFRA-02: 1 automated test (GET /v1/nonexistent → 404 JSON)
- INFRA-03: 1 automated test (no inline scripts in build output) + manual browser check
- INFRA-04: manual-only (Docker daemon required)
