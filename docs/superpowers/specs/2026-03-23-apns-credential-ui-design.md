# APNs Credential Upload in Platform Admin UI

**Date:** 2026-03-23
**Status:** Approved

## Problem

The backend supports APNs push notification credentials (`apple-apns` platform) and uses them to notify Apple devices when a pass is updated. However, the platform admin UI only shows credential cards for `apple` and `google` — there is no way to upload or manage APNs credentials through the UI. Operators must use raw API calls.

## Solution

Extend the existing `CredentialsTab` in `admin/src/routes/_platform/tenants.$tenantId.tsx` to include `apple-apns` as a third credential card, and extend the admin API endpoint to accept `apple-apns` uploads.

## Design

### Backend: Admin API Credential Route

The admin API endpoint at `src/routes/admin-api/credentials.ts` currently rejects any platform that is not `apple` or `google` (returns 400 `UNKNOWN_PLATFORM`). Add an `apple-apns` branch that:

1. Reads `keyId` and `teamId` from the multipart form fields
2. Validates both are 10-character strings
3. Calls `uploadApnsCredential` from `credential.service.ts` (which already exists and handles encryption + storage)

This mirrors the existing v1 endpoint at `POST /v1/tenants/:tenantId/credentials/apple-apns` but makes it accessible via the admin API path used by the admin UI.

### Frontend: Credential Type

The `Credential` interface in `tenants.$tenantId.tsx` must be widened:

```typescript
platform: 'apple' | 'google' | 'apple-apns';
```

The `metadata` type already uses `Record<string, unknown>`, so `keyId` and `teamId` are accessible without additional type changes.

### Frontend: Display Name Mapping

The current code uses CSS `capitalize` on the raw platform string, which renders `apple-apns` as "Apple-apns". Replace with a label lookup:

```typescript
const PLATFORM_LABELS: Record<string, string> = {
  apple: 'Apple',
  google: 'Google',
  'apple-apns': 'Apple APNs',
};
```

### Frontend: Credential Card Row

Extend the platform array from `['apple', 'google']` to `['apple', 'google', 'apple-apns']`.

For `apple-apns`:

- **Label:** "Apple APNs" (via lookup)
- **Status badge:** Same as existing cards (Active / Pending / Inactive)
- **Metadata display:** When a credential exists, show Key ID and Team ID as small text (from `cred.metadata.keyId` / `cred.metadata.teamId`)
- **No expiry display:** APNs `.p8` keys do not expire, so no "days remaining" is shown

### Frontend: Upload Dialog Routing

The current code uses a binary `if/else` (`platform === 'apple' ? <AppleDialog> : <GoogleDialog>`). Restructure to a three-way conditional or component lookup so `apple-apns` gets its own dialog instead of falling into the Google branch.

The APNs upload dialog contains:

- **File input:** Accepts `.p8` files
- **Key ID input:** Text field, placeholder "10-character Key ID"
- **Team ID input:** Text field, placeholder "10-character Team ID"
- **Upload button:** Disabled until file is selected AND both Key ID and Team ID are 10 characters
- **Dialog title:** "Upload APNs Push Key"

### Frontend: Upload Function

The existing `uploadCredential` helper builds a `FormData` and posts to `/admin/api/tenants/:tenantId/credentials`. Add an optional `extraFields` parameter (`Record<string, string>`) that appends additional form fields. For APNs uploads, this carries `keyId` and `teamId`.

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
| `src/routes/admin-api/credentials.ts` | Add `apple-apns` branch to POST handler |
| `admin/src/routes/_platform/tenants.$tenantId.tsx` | Add APNs card, upload dialog, state, mutation; widen Credential type; add label map; restructure dialog routing |
| `docs/wallet-provider-setup.md` | Add note about admin UI upload option |

## Testing

- Manual: Upload a `.p8` file with Key ID and Team ID via the new dialog, verify it appears as "Pending", activate it, verify status changes to "Active"
- Verify existing Apple and Google upload flows are unaffected
- Verify 10-character client-side validation on Key ID and Team ID fields
