## Endpoints

Interactive API docs (Scalar UI) are available at:

```
http://localhost:3000/docs
```

### Health

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/health` | none | Liveness check with DB latency |

### Admin SPA

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/admin` | none | Admin web UI (serves SPA) |

---

## Platform admin routes

All routes require `Authorization: Bearer <PLATFORM_ADMIN_KEY>`.

### Tenant management

| Method | Path | Description |
|--------|------|-------------|
| POST | `/v1/tenants` | Create tenant |
| GET | `/v1/tenants` | List tenants (optional status filter) |
| GET | `/v1/tenants/:tenantId` | Get tenant |
| PATCH | `/v1/tenants/:tenantId` | Update tenant |

### Credential management

| Method | Path | Description |
|--------|------|-------------|
| POST | `/v1/tenants/:tenantId/credentials/apple` | Upload Apple .p12 certificate (multipart) |
| POST | `/v1/tenants/:tenantId/credentials/google` | Upload Google service account JSON |
| POST | `/v1/tenants/:tenantId/credentials/apple-apns` | Upload Apple APNs .p8 push key (multipart) |
| GET | `/v1/tenants/:tenantId/credentials` | List credentials |
| POST | `/v1/tenants/:tenantId/credentials/:credentialId/activate` | Activate a credential |

### API key management

| Method | Path | Description |
|--------|------|-------------|
| POST | `/v1/tenants/:tenantId/api-keys` | Create API key |
| GET | `/v1/tenants/:tenantId/api-keys` | List API keys |
| DELETE | `/v1/tenants/:tenantId/api-keys/:keyId` | Revoke API key |

### Device logs

| Method | Path | Description |
|--------|------|-------------|
| GET | `/admin/device-logs` | Query device logs (filters: passSerial, tenantId, pagination) |

---

## Tenant routes

All routes require `Authorization: Bearer <tenant-api-key>`.

### Themes

| Method | Path | Description |
|--------|------|-------------|
| POST | `/v1/themes/validate` | Validate theme config (dry-run, no persistence) |
| POST | `/v1/themes` | Create theme |
| GET | `/v1/themes` | List themes |
| GET | `/v1/themes/:themeId` | Get theme |
| PATCH | `/v1/themes/:themeId` | Update theme |
| DELETE | `/v1/themes/:themeId` | Archive theme |
| POST | `/v1/themes/:themeId/default` | Set as tenant default |

#### Theme config notable fields

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `card_title` | string | `"Student ID"` | Pass title — Google Wallet `cardTitle` and Apple `description` prefix |
| `apple_pass_style` | `"generic"` \| `"storeCard"` | `"generic"` | Apple Wallet pass style |
| `apple_logo_text` | `{ field, label? }` | — | Field shown next to the logo in Apple pass header |

### Passes

| Method | Path | Description |
|--------|------|-------------|
| POST | `/v1/passes` | Create pass (returns Apple + Google URLs) |
| GET | `/v1/passes/:id` | Get pass with refreshed download links |
| GET | `/v1/passes/by-external-id/:externalId` | Look up pass by external_id |
| PATCH | `/v1/passes/:id` | Update student data, push to both platforms |
| DELETE | `/v1/passes/:id` | Void pass |

### Pass download

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/v1/passes/:id/apple.pkpass?token=…` | HMAC token | Download .pkpass file |

### Bulk operations

Bulk endpoints return `202 Accepted` with `{ jobId, statusUrl }`.

| Method | Path | Description |
|--------|------|-------------|
| POST | `/v1/passes/bulk` | Bulk create passes |
| PATCH | `/v1/passes/bulk` | Bulk update passes |
| DELETE | `/v1/passes/bulk` | Bulk void passes |
| GET | `/v1/jobs/:jobId` | Poll bulk job status |

### Credential status

| Method | Path | Description |
|--------|------|-------------|
| GET | `/v1/credentials/status` | Check active Apple cert expiry |

---

## Admin API

All routes require a JWT session token obtained via login.

### Authentication

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/admin/api/auth/login` | none | Obtain JWT session (accepts admin key or tenant API key) |

### Tenants (platform admin)

| Method | Path | Description |
|--------|------|-------------|
| GET | `/admin/api/tenants` | List tenants with pass counts and cert health |
| POST | `/admin/api/tenants` | Create tenant |
| PATCH | `/admin/api/tenants/:tenantId` | Update tenant name |
| DELETE | `/admin/api/tenants/:tenantId` | Delete tenant |

### Credentials (platform admin)

| Method | Path | Description |
|--------|------|-------------|
| GET | `/admin/api/tenants/:tenantId/credentials` | List credentials (no encrypted fields) |
| POST | `/admin/api/tenants/:tenantId/credentials` | Upload credential (multipart) |
| PATCH | `/admin/api/tenants/:tenantId/credentials/:credentialId` | Activate/deactivate credential |

### API keys (platform admin)

| Method | Path | Description |
|--------|------|-------------|
| GET | `/admin/api/tenants/:tenantId/api-keys` | List API keys (masked) |
| POST | `/admin/api/tenants/:tenantId/api-keys` | Create API key (returns rawKey once) |
| DELETE | `/admin/api/tenants/:tenantId/api-keys/:keyId` | Revoke API key |

### Bulk jobs (platform admin)

| Method | Path | Description |
|--------|------|-------------|
| GET | `/admin/api/jobs` | List recent bulk jobs (last 50) |

### Passes (tenant admin)

| Method | Path | Description |
|--------|------|-------------|
| GET | `/admin/api/passes` | Paginated pass list with search, filtering, sorting |
| GET | `/admin/api/passes/:id` | Single pass detail |
| PATCH | `/admin/api/passes/:id` | Update student fields, push to platforms |
| DELETE | `/admin/api/passes/:id` | Void pass |
| POST | `/admin/api/passes/:id/reissue-links` | Regenerate download/save URLs |

### Themes (tenant admin)

| Method | Path | Description |
|--------|------|-------------|
| GET | `/admin/api/themes` | List active themes |
| GET | `/admin/api/themes/:themeId` | Get theme with preview |
| POST | `/admin/api/themes` | Create theme |
| PATCH | `/admin/api/themes/:themeId` | Update theme config |
| DELETE | `/admin/api/themes/:themeId` | Archive theme |
| POST | `/admin/api/themes/:themeId/default` | Set as tenant default |

---

## Wallet callbacks

These endpoints are called by Apple/Google servers, not by API consumers.

### Apple Wallet

| Method | Path |
|--------|------|
| POST | `/apple-wallet/v1/devices/:deviceLibraryId/registrations/:passTypeId/:serialNumber` |
| DELETE | `/apple-wallet/v1/devices/:deviceLibraryId/registrations/:passTypeId/:serialNumber` |
| GET | `/apple-wallet/v1/devices/:deviceLibraryId/registrations/:passTypeId` |
| GET | `/apple-wallet/v1/passes/:passTypeId/:serialNumber` |
| POST | `/apple-wallet/v1/log` |

### Google Wallet

| Method | Path |
|--------|------|
| POST | `/google-wallet/v1/callbacks` |
