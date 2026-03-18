---
gsd_state_version: 1.0
milestone: v2.0
milestone_name: Get Visual
status: planning
last_updated: "2026-03-18T07:14:26.918Z"
last_activity: 2026-03-17 — Roadmap created; 4 phases (12-15), 11 requirements mapped
progress:
  total_phases: 4
  completed_phases: 4
  total_plans: 10
  completed_plans: 10
  percent: 0
---

# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-03-16)

**Core value:** When a school management system creates a pass, the student receives working download links for both Apple and Google wallets.
**Current focus:** Phase 12 — Preview Widget Foundation

## Current Position

Phase: 12 of 15 (Preview Widget Foundation)
Plan: — (not yet planned)
Status: Ready to plan
Last activity: 2026-03-17 — Roadmap created; 4 phases (12-15), 11 requirements mapped

Progress: [░░░░░░░░░░] 0%

## Performance Metrics

**Velocity:**
- Total plans completed: 0 (v2.0)
- Average duration: —
- Total execution time: —

**By Phase:**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| - | - | - | - |

## Accumulated Context
| Phase 12-preview-widget-foundation P01 | 4 | 2 tasks | 7 files |
| Phase 12 P02 | 2min | 2 tasks | 5 files |
| Phase 13-json-theme-editor P01 | 2min | 2 tasks | 3 files |
| Phase 13-json-theme-editor P02 | 2min | 2 tasks | 4 files |
| Phase 13-json-theme-editor P03 | 3min | 3 tasks | 5 files |
| Phase 14-pass-field-editor-push P01 | 2min | 1 tasks | 2 files |
| Phase 14-pass-field-editor-push P02 | 5min | 1 tasks | 1 files |
| Phase 15 P01 | 3min | 2 tasks | 4 files |
| Phase 15-form-based-theme-editor P02 | 7min | 2 tasks | 5 files |
| Phase 15 P03 | 2 | 2 tasks | 1 files |

### Decisions

All milestone decisions captured in PROJECT.md Key Decisions table.

Key architectural decisions for v2.0:
- Preview widget is pure client-side (no server round-trips); renderer functions duplicated into admin/src/lib/preview/
- CodeMirror 6 chosen over Monaco (React 19 compatible; 10x smaller bundle)
- Admin theme API routes at /admin/api/themes use session JWT (not tenantAuth); thin layer over existing theme.service.ts
- Phase 13 admin backend routes merged into JSON Theme Editor phase (no standalone backend phase — no orphaned phase)
- Phase 14 (Pass Field Editor) depends only on Phase 12; can be planned/executed in parallel with Phase 13 if needed
- [Phase 12-01]: Drop .js import extensions in admin/src/lib/preview/ — Vite bundler moduleResolution does not require them and they cause ERR_MODULE_NOT_FOUND
- [Phase 12-01]: studentData override via spread { ...PLACEHOLDER, ...studentData } — absent fields automatically inherit placeholder values
- [Phase 12-01]: vitest environment: node — preview renderers are pure functions with no DOM dependency
- [Phase 12]: All dynamic theme colors use inline style={} — Tailwind v4 cannot generate runtime dynamic utility classes
- [Phase 12]: Renderers called synchronously in render body — pure functions with no side effects; no useEffect or useMemo needed
- [Phase 12]: Face state resets to front on tab change — prevents stale Apple back-face state when switching to Google tab
- [Phase 13-json-theme-editor]: No try/catch in route handlers — NotFoundError propagates to errorHandlerPlugin (mirrors passes.ts pattern)
- [Phase 13-json-theme-editor]: window.confirm used for delete guard in themes list — full Dialog deferred until Plan 03 pattern established
- [Phase 13-json-theme-editor]: PassPreviewWidget prop is config not theme — plan had wrong prop name; auto-fixed during TypeScript build
- [Phase 13-json-theme-editor]: CodeMirror editor mounts with empty useEffect deps (seed-once pattern) to prevent re-mount when query data arrives
- [Phase 14-pass-field-editor-push]: No try/catch in PATCH route — NotFoundError propagates to errorHandlerPlugin (mirrors DELETE pattern)
- [Phase 14-pass-field-editor-push]: body.student cast as CreatePassInput['student'] is intentional — extra/missing keys safe at runtime
- [Phase 14-pass-field-editor-push]: Seed-once form pattern: useEffect with Object.keys(formValues).length === 0 guard prevents re-seed on re-render
- [Phase 14-pass-field-editor-push]: isDirty computed inline via Object.keys(formValues).some() — avoids extra useState and useEffect
- [Phase 14-pass-field-editor-push]: Static Tailwind ring classes for dirty indicator — Tailwind v4 cannot generate dynamic utility classes at runtime
- [Phase 15]: CombinedSlotEntry.originalIndex preserved through themeConfigToForm/formToThemeConfig round-trip to keep combined fields at their original positions
- [Phase 15]: images key omitted from ThemeConfig output when all URL fields are empty strings
- [Phase 15]: label key omitted from CanonicalField output when empty string (mirrors existing ThemeConfig conventions)
- [Phase 15-form-based-theme-editor]: ThemeFormEditor uses forwardRef + useImperativeHandle to expose ThemeFormEditorHandle (getConfig/resetFromConfig) for Plan 03 tab-switch integration
- [Phase 15-form-based-theme-editor]: Color and image inputs managed outside RHF (useState) for immediate live preview updates; static border-red-500 on invalid hex satisfies Tailwind v4 dynamic class rule
- [Phase 15]: activeTab defaults to 'form' — Form tab is the primary editing surface; JSON tab available for power users
- [Phase 15]: handleTabChange aborts JSON→form switch on parse error; formTabJsonError banner displayed instead of calling setActiveTab

### Pending Todos

None.

### Blockers/Concerns

- [Phase 15] react-hook-form useFieldArray behavior with position-constrained repeaters needs verification during Phase 15 planning
- [Phase 13] Confirm routeTree.gen.ts commit status before adding new routes (CI build order: vite build before tsc -b)
