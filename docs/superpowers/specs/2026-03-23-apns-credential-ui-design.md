# APNs Credential Upload in Platform Admin UI

**Date:** 2026-03-23
**Status:** Approved

## Problem

The backend supports APNs push notification credentials (`apple-apns` platform) and uses them to notify Apple devices when a pass is updated. However, the platform admin UI only shows credential cards for `apple` and `google` — there is no way to upload or manage APNs credentials through the UI. Operators must use raw API calls.

## Solution

Extend the existing `CredentialsTab` in `admin/src/routes/_platform/tenants.$tenantId.tsx` to include `apple-apns` as a third credential card alongside Apple signing and Google service account credentials.

## Design

### Credential Card Row

Extend the platform array from `['apple', 'google']` to `['apple', 'google', 'apple-apns']`.

Each card already renders: platform label, status badge, activate/deactivate toggle, and an "Upload New" button. For `apple-apns`:

- **Label:** "Apple APNs" (display name, not the raw platform string `apple-apns`)
- **Status badge:** Same as existing cards (Active / Pending / Inactive)
- **Metadata display:** When a credential exists, show Key ID and Team ID as small text (from `cred.metadata.keyId` / `cred.metadata.teamId`)
- **No expiry display:** APNs `.p8` keys do not expire, so no "days remaining" is shown

### Upload Dialog

A new dialog triggered by "Upload New" on the APNs row:

- **File input:** Accepts `.p8` files
- **Key ID input:** Text field, placeholder "10-character Key ID"
- **Team ID input:** Text field, placeholder "10-character Team ID"
- **Upload button:** Disabled until file is selected AND both Key ID and Team ID have values

Dialog title: "Upload APNs Push Key"

### Upload Function

The existing `uploadCredential` helper builds a `FormData` and posts to `/admin/api/tenants/:tenantId/credentials`. It currently accepts an optional `passphrase` string.

**Change:** Add an optional `extraFields` parameter (`Record<string, string>`) that appends additional form fields. For APNs uploads, this carries `keyId` and `teamId`.

```typescript
async function uploadCredential(
  tenantId: string,
  platform: string,
  file: File,
  passphrase?: string,
  extraFields?: Record<string, string>,
): Promise<unknown> {
  const form = new FormData();
  form.append('file', file);
  form.append('platform', platform);
  if (passphrase) form.append('passphrase', passphrase);
  if (extraFields) {
    for (const [key, value] of Object.entries(extraFields)) {
      form.append(key, value);
    }
  }
  // ... existing fetch call
}
```

### Documentation Update

Update `docs/wallet-provider-setup.md` section "4. APNs Push Key" to mention that after obtaining the `.p8` key, Key ID, and Team ID from the Apple Developer Portal, they can be uploaded through the platform admin UI (Credentials tab) as an alternative to the API.

## Files Changed

| File | Change |
|------|--------|
| `admin/src/routes/_platform/tenants.$tenantId.tsx` | Add APNs card, upload dialog, state, mutation |
| `docs/wallet-provider-setup.md` | Add note about admin UI upload option |

## Backend

No backend changes required. The endpoint `POST /admin/api/tenants/:tenantId/credentials` already handles `platform: 'apple-apns'` with multipart fields `file`, `keyId`, and `teamId`.

## Testing

- Manual: Upload a `.p8` file with Key ID and Team ID via the new dialog, verify it appears as "Pending", activate it, verify status changes to "Active"
- Verify existing Apple and Google upload flows are unaffected
