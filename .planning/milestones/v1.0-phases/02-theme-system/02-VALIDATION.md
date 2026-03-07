---
phase: 2
slug: theme-system
status: complete
nyquist_compliant: true
wave_0_complete: true
created: 2026-03-06
---

# Phase 2 — Validation Strategy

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
| 02-01-01 | 01 | 1 | THEME-01, THEME-03, THEME-06, THEME-08 | unit | `npx vitest run src/lib/renderers/apple.renderer.test.ts` | ✅ | ✅ green |
| 02-01-02 | 01 | 1 | THEME-01, THEME-03, THEME-07, THEME-08 | unit | `npx vitest run src/lib/renderers/google.renderer.test.ts` | ✅ | ✅ green |
| 02-02-01 | 02 | 2 | THEME-01, THEME-02 | manual | n/a — DB schema/migration, verified by tsc + SQL | n/a | ⬜ manual |
| 02-02-02 | 02 | 2 | THEME-02 | manual | n/a — SQL migration, verified by tsc + SQL review | n/a | ⬜ manual |
| 02-03-01 | 03 | 3 | THEME-02, THEME-03, THEME-04, THEME-05 | unit | `npx vitest run src/services/theme.service.test.ts` | ✅ | ✅ green |
| 02-03-02 | 03 | 3 | THEME-02, THEME-04, THEME-05 | manual | n/a — route integration requires live DB | n/a | ⬜ manual |
| 02-04-01 | 04 | 1 | THEME-05 | manual | n/a — TSDoc content verification | n/a | ⬜ manual |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

Existing infrastructure covers all phase requirements. No framework installation needed.

Test files created by Nyquist audit (2026-03-06):
- `src/lib/renderers/apple.renderer.test.ts` — 27 tests for THEME-03, THEME-06, THEME-08
- `src/lib/renderers/google.renderer.test.ts` — 27 tests for THEME-03, THEME-07, THEME-08
- `src/services/theme.service.test.ts` — 25 tests for THEME-04, THEME-05 (pure functions only)

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| themes table created with correct columns, indexes, RLS | THEME-01, THEME-02 | Requires live PostgreSQL + migration runner | Apply 0001_theme_system.sql; `\d themes`; verify partial unique index and RLS policy |
| All 7 CRUD endpoints respond with correct HTTP codes | THEME-04 | Requires live DB + HTTP stack | Start server; POST /v1/themes, GET /v1/themes, PATCH, DELETE, set-default — verify 201/200/204 |
| Hex color validation (^#[0-9A-Fa-f]{6}$) at route layer | THEME-05 | Requires Fastify + Ajv live | POST /v1/themes/validate with invalid color → 400 |
| Image dimension specs present in ThemeConfig.images TSDoc | THEME-05 | Static doc verification | `grep "160" src/lib/renderers/types.ts` and `grep "1032" src/lib/renderers/types.ts` |
| RLS enforcement — tenant A cannot read tenant B's themes | THEME-02 | Requires live DB with RLS active | Create 2 tenants, create themes for each, verify cross-tenant API key returns empty/404 |

---

## Validation Sign-Off

- [x] All tasks have automated verify or manual-only justification
- [x] Sampling continuity: renderer and constraint tests cover Plans 01 and 03
- [x] Wave 0 test files all created and green (79 new tests)
- [x] No watch-mode flags
- [x] Feedback latency ~2s
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** approved 2026-03-06

---

## Validation Audit 2026-03-06

| Metric | Count |
|--------|-------|
| Gaps found | 8 |
| Resolved (automated) | 5 |
| Escalated to manual-only | 3 |
| New tests written | 79 |
| Total suite size | 160 |
