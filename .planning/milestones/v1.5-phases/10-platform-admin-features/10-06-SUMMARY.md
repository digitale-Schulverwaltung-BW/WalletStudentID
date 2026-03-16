---
plan: 10-06
title: Tenant Detail Page — Three Tabs
status: complete
completed: 2026-03-14
---

## What Was Built

`admin/src/routes/_platform/tenants.$tenantId.tsx` — Full tenant detail page with three tabs:

**Overview tab:** Fetches tenant from `GET /admin/api/tenants`, displays active pass count and cert health Badge.

**Credentials tab:**
- Lists Apple and Google credentials with status badge (Active/Pending/Inactive), days remaining (Apple only)
- Activate/Deactivate toggle via PATCH with `{ action }` body
- Upload Apple: Dialog with `.p12` file picker + passphrase → raw fetch (no Content-Type override)
- Upload Google: Dialog with `.json` file picker → raw fetch

**API Keys tab:**
- Lists keys in `prefix***last4` masked format with created date
- Generate Key: POST → reveals raw key once in Dialog with Copy button + "won't be shown again" message
- Revoke: AlertDialog confirmation → DELETE per key; revoked keys show "Revoked" badge

## Key Files

### Created
- `admin/src/routes/_platform/tenants.$tenantId.tsx`

### Modified (auto-generated)
- `admin/src/routeTree.gen.ts` — regenerated to include `/_platform/tenants/$tenantId`

## Verification

- `tsc --noEmit` passes with 0 errors
- `vite build` succeeds (1967 modules, 3.20s)
- All three tabs implemented per CRED-01..04, KEYS-01..03

## Deviations

- Ran `vite build` directly (not `npm run build`) to regenerate routeTree.gen.ts before TypeScript check, due to chicken-and-egg with route type registration.
- Plan executed by orchestrator (not subagent) due to Bash permission denial in subagent context.
