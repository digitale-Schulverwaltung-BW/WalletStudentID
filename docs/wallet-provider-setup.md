# Wallet Provider Setup Guide

This guide covers everything needed to obtain credentials from Apple and Google, configure the service, and upload credentials for each tenant.

---

## Apple Wallet

### 1. Apple Developer Account

You need an active Apple Developer Program membership at [developer.apple.com](https://developer.apple.com).

### 2. Create a Pass Type ID

1. Go to **Certificates, Identifiers & Profiles** → **Identifiers** → **+**
2. Select **Pass Type IDs** and click Continue
3. Enter a description and an identifier in reverse-domain format, e.g. `pass.com.yourschool.studentid`
4. Click Register

### 3. Generate a Pass Type Certificate (.p12)

1. In **Identifiers**, select the Pass Type ID you just created
2. Click **Create Certificate** under the Apple Wallet section
3. Generate a Certificate Signing Request (CSR) on your Mac:
   ```
   Keychain Access → Certificate Assistant → Request a Certificate from a Certificate Authority
   ```
   Save the `.certSigningRequest` file to disk
4. Upload the CSR and download the resulting `.cer` file
5. Double-click the `.cer` to import it into Keychain Access
6. In Keychain Access, find the certificate (named something like `Pass Type ID: pass.com.yourschool.studentid`), right-click it, and choose **Export**
7. Export as `.p12` format and set a passphrase — keep this passphrase, you'll need it when uploading

### 4. APNs Push Key (for pass update notifications)

This is required if you want Apple Wallet to pull updated passes when student data changes.

1. Go to **Certificates, Identifiers & Profiles** → **Keys** → **+**
2. Enter a key name, enable **Apple Push Notifications service (APNs)**, and click Continue
3. Download the `.p8` file — it can only be downloaded once
4. Note the **Key ID** (10-character string shown on the key detail page)
5. Note your **Team ID** (10-character string in the top-right of the Developer Portal, or under **Membership**)

> **Tip:** You can upload the `.p8` key, Key ID, and Team ID through the platform admin UI
> (tenant detail → Credentials tab) as an alternative to the API. After uploading,
> activate the credential using the "Activate" button.

### 5. WWDR Certificate

The Apple Worldwide Developer Relations (WWDR) G4 intermediate certificate is **already bundled** in `src/assets/wwdr-g4.pem` and is valid until 2030. No action needed.

### 6. Environment Variables

```env
# Public base URL of this service — Apple Wallet will call back to this URL
# Must end with a trailing slash
APPLE_WALLET_WEB_SERVICE_URL=https://api.yourservice.com/
```

### 7. Upload Apple Credentials via API

All credential uploads require the `X-Platform-Admin-Key` header.

**Upload the .p12 signing certificate:**

```http
POST /v1/tenants/{tenantId}/credentials/apple
Content-Type: multipart/form-data

file: <binary .p12 file>
passphrase: <passphrase set during export>
```

The API validates the certificate, extracts the Pass Type ID and Team ID, and stores them encrypted. The response includes `metadata.passTypeId`, `metadata.teamId`, and `metadata.expiresAt`.

**Upload the APNs push key:**

```http
POST /v1/tenants/{tenantId}/credentials/apple-apns
Content-Type: multipart/form-data

file: <binary .p8 file>
keyId: <10-character Key ID from Apple Developer Portal>
teamId: <10-character Team ID from Apple Developer Portal>
```
(you can find your Team ID in the top right corner when you're logged into the dev portal)

**Activate credentials:**

Uploaded credentials start in `pending` status. Activate each one explicitly:

```http
POST /v1/tenants/{tenantId}/credentials/{credentialId}/activate
```

This promotes the credential to `active` and demotes any previous active credential to `previous`.

---

## Google Wallet

### 1. Google Pay & Wallet Console

1. Go to the [Google Pay & Wallet Console](https://pay.google.com/business/console/)
2. Accept the Google Wallet API Terms of Service if prompted
3. Under **Google Wallet API**, click **Use Google Wallet API**
4. Note the **Issuer ID** shown on this page — it is a long numeric string (e.g. `3388000000023079735`). You will need this for `GOOGLE_WALLET_ISSUER_ID`.

### 2. Google Cloud Project and Service Account

1. Go to [Google Cloud Console](https://console.cloud.google.com/) and create or select a project
2. Enable the **Google Wallet API** for the project:
   - Go to **APIs & Services** → **Library**
   - Search for "Google Wallet API" and click **Enable**
3. Create a Service Account:
   - Go to **IAM & Admin** → **Service Accounts** → **Create Service Account**
   - Give it a name (e.g. `wallet-issuer`)
   - Click **Create and Continue**, skip optional role grants, click **Done**
4. Download a JSON key:
   - Click the service account you just created
   - Go to the **Keys** tab → **Add Key** → **Create new key** → **JSON**
   - The `.json` file downloads automatically — store it securely

### 3. Link the Service Account to the Wallet Console

1. Back in the [Google Pay & Wallet Console](https://pay.google.com/business/console/), go to **Users**
2. Click **Invite a user**, paste the service account email (ends in `.iam.gserviceaccount.com`)
3. Assign the **Developer** role and save

### 4. Environment Variable

```env
# Issuer ID from the Google Pay & Wallet Console
GOOGLE_WALLET_ISSUER_ID=3388000000023079735
```

### 5. Upload Google Credentials via API

The Google service account JSON is uploaded as a JSON request body (not multipart):

```http
POST /v1/tenants/{tenantId}/credentials/google
Content-Type: application/json
X-Platform-Admin-Key: <admin key>

{
  "credentials": {
    "type": "service_account",
    "project_id": "...",
    "private_key_id": "...",
    "private_key": "-----BEGIN RSA PRIVATE KEY-----\n...",
    "client_email": "wallet-issuer@your-project.iam.gserviceaccount.com",
    ...
  }
}
```

Paste the full contents of the downloaded `.json` file as the value of `"credentials"`. The API performs a live authentication check against Google before storing the credentials encrypted.

**Activate:**

```http
POST /v1/tenants/{tenantId}/credentials/{credentialId}/activate
```

---

## Checking Credential Status

```http
GET /v1/tenants/{tenantId}/credentials
X-Platform-Admin-Key: <admin key>
```

Returns the current status (`active`, `pending`, or `previous`) and non-sensitive metadata for all platforms.

---

## Credential Rotation

When you upload a new credential for a platform that already has an active one, it is stored as `pending`. The existing active credential continues to be used until you explicitly activate the new one. After confirming the new credential works, `previous`-status credentials older than 7 days are eligible for cleanup.

---

## Summary Checklist

**Apple:**
- [ ] Apple Developer Program membership active
- [ ] Pass Type ID registered (e.g. `pass.com.yourschool.studentid`)
- [ ] `.p12` certificate exported from Keychain with a passphrase
- [ ] `.p8` APNs push key downloaded, Key ID and Team ID noted
- [ ] `APPLE_WALLET_WEB_SERVICE_URL` set in environment (must end with `/`)
- [ ] `.p12` uploaded via `POST /v1/tenants/{tenantId}/credentials/apple` and activated
- [ ] `.p8` uploaded via `POST /v1/tenants/{tenantId}/credentials/apple-apns` and activated

**Google:**
- [ ] Google Pay & Wallet Console accessed, Issuer ID noted
- [ ] Google Cloud project created, Google Wallet API enabled
- [ ] Service account created, JSON key downloaded
- [ ] Service account email linked as Developer in Wallet Console
- [ ] `GOOGLE_WALLET_ISSUER_ID` set in environment
- [ ] Service account JSON uploaded via `POST /v1/tenants/{tenantId}/credentials/google` and activated
