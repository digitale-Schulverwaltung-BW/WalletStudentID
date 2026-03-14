---
plan: 10-05
title: shadcn/ui Components + Platform Shell + Tenants List Page
status: complete
completed: 2026-03-14
---

## What Was Built

### UI Components (Task 1)
- `admin/src/components/ui/badge.tsx` — Badge with green/yellow/red/neutral variants
- `admin/src/components/ui/dialog.tsx` — Dialog + AlertDialog suites using @radix-ui/react-dialog
- `admin/src/components/ui/tabs.tsx` — Tabs/TabsList/TabsTrigger/TabsContent using @radix-ui/react-tabs
- Installed: `@radix-ui/react-dialog`, `@radix-ui/react-tabs`

### Platform Shell + Tenants List (Task 2)
- `admin/src/routes/_platform.tsx` — Two-column layout with sidebar: "WalletStudentID Admin" title, Tenants link, Bulk Jobs link, Logout at bottom
- `admin/src/routes/_platform/tenants.tsx` — Full tenants list page:
  - Table with Name (link to detail), Active Passes, Cert Health badge, Actions
  - Cert health: green (>60d), yellow (30-60d), red (<30d), neutral (no cert)
  - Create Tenant: Dialog modal with name + slug fields → POST /admin/api/tenants
  - Rename: per-row Dialog with pre-filled name → PATCH /admin/api/tenants/:id
  - Delete: per-row AlertDialog with confirmation → DELETE /admin/api/tenants/:id
  - Empty / loading / error states

## Key Files

### Created
- `admin/src/components/ui/badge.tsx`
- `admin/src/components/ui/dialog.tsx`
- `admin/src/components/ui/tabs.tsx`

### Modified
- `admin/src/routes/_platform.tsx`
- `admin/src/routes/_platform/tenants.tsx`
- `admin/package.json` (new Radix deps)

## Verification

- `tsc --noEmit` passes with 0 errors
- `npm run build` succeeds (2.88s, 1956 modules)

## Deviations

- Plan was executed by orchestrator (not subagent) due to Bash permission denial in subagent context.
