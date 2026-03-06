# Phase 5: Pass Lifecycle + Google Callbacks - Context

**Gathered:** 2026-03-06
**Status:** Ready for planning

<domain>
## Phase Boundary

Passes become living documents: updateable on student devices when data changes, expirable gracefully, voidable when students leave, with pass status tracked through its full lifecycle. Includes the Google Wallet callback endpoint that receives save/delete lifecycle events from Android devices. Apple's callback infrastructure (device registration, APNs push, latest-pass serve) was built in Phase 4 — this phase wires it into the PATCH/DELETE flows.

</domain>

<decisions>
## Implementation Decisions

### Pass status tracking (LIFE-06)
- Add a top-level `status` column to the passes table: `active | voided | expired`
- Unified status — both platforms follow the same lifecycle. Per-platform generation outcome stays in the existing `appleStatus`/`googleStatus` columns unchanged
- `installed` state is derived, not stored as a column: Apple-installed = a `device_registrations` row exists for this pass; Google-installed = tracked via `google_installed_at` timestamp (set by Google callback OBJECT_SAVE event)
- `downloaded` state tracked by recording when the Apple on-demand download endpoint is hit (a `apple_downloaded_at` timestamp or similar)
- Expiry is a concept tracked on the pass data (valid_until field); expiration != deletion — expired passes stay in wallets as expired/grayed-out. No auto-void job

### PATCH scope (LIFE-02, LIFE-03, LIFE-04)
- PATCH accepts **student data only** — same fields as POST. Theme and external_id are immutable after creation
- Full replacement: PATCH accepts the complete student object and replaces the stored snapshot entirely (no sparse merge)
- Only updates platforms that originally succeeded (appleStatus='success' or googleStatus='success') — no retry of previously failed platforms
- PATCH response includes fresh `apple_pass_url` and `google_save_url` with refreshed TTLs (same as POST response shape)
- APNs push is fire-and-forget: PATCH responds immediately (200 with fresh links), APNs notifications sent in background

### Deletion/voiding (LIFE-05)
- **Soft delete**: DELETE marks the pass `status='voided'` with a `voided_at` timestamp — row is kept in DB
- On void: call Google Wallet PATCH API to set the GenericObject `state=INACTIVE` (fire-and-forget — if Google call fails, pass is still marked voided in DB)
- Apple: the `/apple-wallet/v1/passes/:passTypeId/:serial` (latest-pass) endpoint returns **401** for voided passes — this is how Apple Wallet removes the pass from the device on next sync
- DELETE HTTP response: **204 No Content**
- `device_registrations` are cascade-deleted when the pass row is deleted, but since we soft-delete, they remain until a device tries to fetch (returning 401) at which point Apple removes the registration

### Google Wallet callbacks (GCALL-01, GCALL-02)
- Callback path: `/google-wallet/v1/callbacks` — mirrors Apple's `/apple-wallet/v1/...` pattern; stable, version-tagged
- Authentication: verify the Google-signed JWT on every callback request (Google provides public key / kid for verification)
- Track both events: `OBJECT_SAVE` and `OBJECT_DELETE`
  - `OBJECT_SAVE` → record `google_installed_at` timestamp on the pass (or set status to reflect installed)
  - `OBJECT_DELETE` → record that the pass was removed from the student's Android device
- Tenant resolution: extract `tenantId` and `passUuid` from the `objectId` in the callback payload using the deterministic scheme: `{issuerId}.{tenantId}_{passUuid}` — no extra DB lookup needed for tenant routing

### Claude's Discretion
- Exact schema migration: column names and types for `status`, `voided_at`, `google_installed_at`, `apple_downloaded_at`
- Whether `apple_downloaded_at` is a timestamp column or a boolean flag
- Exact Google JWT verification implementation (which Google JWKS endpoint to use)
- Whether to add a `google_removed_at` timestamp for OBJECT_DELETE events or just update status
- Error response if PATCH is called on a voided pass (likely 404 or 409)

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `apns.service.ts`: `sendPassUpdatesToAllDevices(db, passId, tenantId, p8Key, keyId, teamId)` — ready to call from the PATCH flow; handles APNs push + auto-deregisters bad tokens
- `google.signer.ts`: `walletGet` and `walletPost` helpers — PATCH flow needs a new `walletPatch` helper using the same pattern to update Google GenericObject
- `pass.service.ts`: `loadGoogleCredentials()` internal helper — reusable for PATCH and DELETE Google API calls
- `link-tokens.ts`: `buildAppleDownloadUrl()` — reusable in PATCH response for fresh Apple link generation
- `passes.ts` route plugin: has POST and GET, needs PATCH and DELETE route handlers added

### Established Patterns
- Soft status pattern already used for `tenantCredentials` (status: active | pending | previous) and `themes` (status: active | archived) — `passes` gets `status: active | voided | expired`
- Fire-and-forget pattern: established in Phase 4 APNs pushes; Google void PATCH uses same pattern
- `withTenant()` for all DB writes — PATCH and DELETE must wrap updates in `withTenant()`
- Error pattern: `AppError` with code + HTTP status — PATCH on voided pass returns appropriate code
- `Promise.allSettled` pattern from `createPass` — PATCH uses same for parallel Apple (APNs push) + Google (REST PATCH) with independent failure handling

### Integration Points
- `latest-pass.ts` route (Phase 4): must check `status !== 'voided'` before serving .pkpass — return 401 if voided
- `passes` table schema: needs `status`, `voided_at`, `google_installed_at`, `apple_downloaded_at` columns added via new migration
- `passes-download.ts` route: may record `apple_downloaded_at` when a valid download link is redeemed
- Google callback endpoint needs to be registered in `app.ts` alongside the Apple callback routes, excluded from admin-auth

</code_context>

<specifics>
## Specific Ideas

- The `/google-wallet/v1/callbacks` path mirrors the Apple pattern intentionally — consistent, stable, version-tagged
- Expiry != deletion is explicit in LIFE-07: expired passes stay visible in wallets as expired/grayed-out. No auto-void background job.
- Google OBJECT_DELETE callback represents a student choosing to remove the pass from their Android Wallet — tracked but does not trigger a DB status change (pass stays `active` until SIS explicitly DELETEs)

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 05-pass-lifecycle-google-callbacks*
*Context gathered: 2026-03-06*
