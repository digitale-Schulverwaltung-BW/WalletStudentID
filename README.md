# WalletStudentID

Multi-tenant service for generating Apple Wallet (.pkpass) and Google Wallet passes for student IDs.

---

## Quickstart

### Prerequisites

- Node.js 24+
- PostgreSQL 17 (or `docker compose up -d` to start one)
- A `.env` file — copy `.env.example` and fill in the values

```bash
cp .env.example .env
```

### Development

```bash
# Start PostgreSQL
docker compose up -d

# Install dependencies
npm ci

# Run database migrations
npm run db:migrate

# Start the server (hot-reload)
npm run dev
```

The API is available at `http://localhost:3000`.

The admin SPA runs separately in dev — open a second terminal:

```bash
npm run dev -w admin
```

The admin SPA is available at `http://localhost:5173` (Vite dev server).

---

### Production

#### Build

```bash
npm run build:all   # compiles server (tsup) + admin SPA (vite)
```

Output:
- `dist/server.js` — Fastify server
- `dist/admin/` — compiled React SPA, served at `/admin`

#### Run

```bash
NODE_ENV=production node dist/server.js
```

#### Docker

```bash
# Build the image (3-stage: deps → build → prod)
docker build -t walletstudentid .

# Run
docker run --env-file .env -p 3000:3000 walletstudentid
```

---

## Endpoints

Interactive API docs (Scalar UI) are available at:

```
http://localhost:3000/docs
```

### Health

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/health` | none | Liveness check |

### Admin SPA

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/admin` | none | Admin web UI |

### Tenant management — platform admin

All routes require `Authorization: Bearer <PLATFORM_ADMIN_KEY>`.

| Method | Path | Description |
|--------|------|-------------|
| POST | `/v1/tenants` | Create tenant |
| GET | `/v1/tenants` | List tenants |
| GET | `/v1/tenants/:tenantId` | Get tenant |
| PATCH | `/v1/tenants/:tenantId` | Update tenant |

### Credential management — platform admin

| Method | Path | Description |
|--------|------|-------------|
| POST | `/v1/tenants/:tenantId/credentials/apple` | Upload Apple p12 certificate |
| POST | `/v1/tenants/:tenantId/credentials/google` | Upload Google service account JSON |
| GET | `/v1/tenants/:tenantId/credentials` | List credentials |
| POST | `/v1/tenants/:tenantId/credentials/:credentialId/activate` | Activate a credential |
| POST | `/v1/tenants/:tenantId/credentials/apple-apns` | Upload APN certificate |

### API key management — platform admin

| Method | Path | Description |
|--------|------|-------------|
| POST | `/v1/tenants/:tenantId/api-keys` | Create API key |
| GET | `/v1/tenants/:tenantId/api-keys` | List API keys |
| DELETE | `/v1/tenants/:tenantId/api-keys/:keyId` | Revoke API key |

### Themes — tenant

All routes require `Authorization: Bearer <tenant-api-key>`.

| Method | Path | Description |
|--------|------|-------------|
| POST | `/v1/themes` | Create theme |
| POST | `/v1/themes` (dry-run) | Validate theme config (no persistence) |
| GET | `/v1/themes` | List themes |
| GET | `/v1/themes/:themeId` | Get theme |
| PATCH | `/v1/themes/:themeId` | Update theme |
| DELETE | `/v1/themes/:themeId` | Archive theme |
| POST | `/v1/themes/:themeId/default` | Set as tenant default |

### Passes — tenant

| Method | Path | Description |
|--------|------|-------------|
| POST | `/v1/passes` | Create pass (returns Apple + Google URLs) |
| GET | `/v1/passes/:id` | Get pass with refreshed download links |
| PATCH | `/v1/passes/:id` | Update student data, push to both platforms |
| DELETE | `/v1/passes/:id` | Void pass |
| GET | `/v1/passes/:id/apple.pkpass?token=…` | Download .pkpass file (HMAC token auth) |

### Bulk operations — tenant

Bulk endpoints return `202 Accepted` with a `{ jobId, statusUrl }` immediately.

| Method | Path | Description |
|--------|------|-------------|
| POST | `/v1/passes/bulk` | Bulk create passes |
| PATCH | `/v1/passes/bulk` | Bulk update passes |
| DELETE | `/v1/passes/bulk` | Bulk void passes |
| GET | `/v1/jobs/:jobId` | Poll bulk job status |

### Credential status — tenant

| Method | Path | Description |
|--------|------|-------------|
| GET | `/v1/credentials/status` | Check active Apple cert expiry |

### Apple Wallet callbacks — Apple servers only

| Method | Path |
|--------|------|
| POST | `/apple-wallet/v1/devices/:deviceLibraryId/registrations/:passTypeId/:serialNumber` |
| DELETE | `/apple-wallet/v1/devices/:deviceLibraryId/registrations/:passTypeId/:serialNumber` |
| GET | `/apple-wallet/v1/devices/:deviceLibraryId/registrations/:passTypeId` |
| GET | `/apple-wallet/v1/passes/:passTypeId/:serialNumber` |
| POST | `/apple-wallet/v1/log` |

### Google Wallet callbacks — Google servers only

| Method | Path |
|--------|------|
| POST | `/google-wallet/v1/callbacks` |
