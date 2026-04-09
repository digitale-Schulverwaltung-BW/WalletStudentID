# WalletStudentID

Multi-tenant service for generating Apple Wallet (.pkpass) and Google Wallet passes for student IDs.

## Prerequisites

direct install | Docker deployment
---------------|------------------
Node.js 24+  | Docker
PostgreSQL 17 | 
A `.env` file (see [Configuration](#configuration)) | A `.env`, too. 

## Configuration

Copy the example and fill in the values:

```bash
cp .env.example .env
```

See `.env.example` for all available variables and generation commands for secrets.

## Development

Development runs two processes: the Fastify API server (with hot-reload) and the admin SPA (Vite dev server).

```bash
# Start a local PostgreSQL (if you don't have one running)
docker compose up postgres -d

# Install dependencies
npm ci

# Run database migrations
npm run db:migrate

# Start the API server (hot-reload)
npm run dev

# In a second terminal — start the admin SPA
npm run dev -w admin
```

- API: `http://localhost:3000`
- Admin SPA: `http://localhost:5173` (proxies API requests to `:3000`)
- API docs (Scalar): `http://localhost:3000/docs`

## Production

### Option A: Docker Compose (recommended)

The easiest way to run in production. Starts both the app and PostgreSQL:

```bash
docker compose up -d
```

This builds the app image from the `Dockerfile`, starts PostgreSQL, waits for it to be healthy, and launches the server. The app reads its config from `.env` — make sure it exists before starting.

> **Note:** `docker-compose.yml` overrides `DATABASE_URL` to use the internal `postgres` hostname. Your `.env` value for `DATABASE_URL` is only used in development.

The app is available at `http://localhost:3000` (API + admin SPA).

### Option B: Docker (standalone)

If you bring your own database:

```bash
# Build the image (3-stage: deps → build → prod)
docker build -t walletstudentid .

# Run — point DATABASE_URL to your existing PostgreSQL
docker run --env-file .env -p 3000:3000 walletstudentid
```

### Option C: Node.js

```bash
npm ci
npm run build:all    # compiles server (tsup) + admin SPA (vite)

NODE_ENV=production node dist/server.js
```

Output: `dist/server.js` (Fastify server) and `dist/admin/` (React SPA, served at `/admin`).

## Network / reverse proxy

The service listens on a single port (default `3000`) but not all paths should be exposed to the internet.

### Must be public (internet-facing)

These paths are called by Apple and Google servers to deliver pass updates and receive callbacks:

| Path prefix | Used by | Configured via |
|-------------|---------|----------------|
| `/apple-wallet/` | Apple Wallet device registration & pass updates | `WALLET_BASE_URL` |
| `/google-wallet/` | Google Wallet save/delete callbacks | `WALLET_BASE_URL` |
| `/v1/passes/:id/apple.pkpass` | Apple pass download (link in email/QR) | `BASE_URL` |

`WALLET_BASE_URL` must be the public root URL ending with `/` (e.g. `https://wallet.example.com/`).
The Apple and Google callback URLs are derived from it automatically.

`BASE_URL` is used for generating download links sent to students.

### Internal only

These paths should **not** be exposed to the internet — restrict them to your internal network or VPN:

| Path prefix | Purpose |
|-------------|---------|
| `/admin` | Admin SPA (theme editor, pass management) |
| `/admin/api/` | Admin API (JWT-authenticated) |
| `/v1/tenants`, `/v1/tenants/` | Platform admin tenant/credential/key management |
| `/docs` | Interactive API documentation (Scalar) |
| `/health` | Liveness probe |

### Tenant API

The tenant API (`/v1/themes`, `/v1/passes`, `/v1/passes/bulk`, `/v1/jobs`) is authenticated via API keys. Whether to expose it publicly or keep it internal depends on your integration — if external systems need to create passes, it must be reachable from those systems.

### Example: nginx

```nginx
# Public — Apple & Google callbacks + pass downloads
location /apple-wallet/  { proxy_pass http://localhost:3000; }
location /google-wallet/ { proxy_pass http://localhost:3000; }
location /v1/passes/     { proxy_pass http://localhost:3000; }

# Internal only — restrict to VPN / private network
location /admin    { allow 10.0.0.0/8; deny all; proxy_pass http://localhost:3000; }
location /admin/api/ { allow 10.0.0.0/8; deny all; proxy_pass http://localhost:3000; }
location /docs     { allow 10.0.0.0/8; deny all; proxy_pass http://localhost:3000; }
```

## API

See [docs/API.md](docs/API.md) for the full endpoint reference, or visit `/docs` on a running instance for interactive API docs (Scalar UI).

## Scheduled Jobs

The server runs several background cron jobs:

| Job | Schedule | Purpose |
|-----|----------|---------|
| `pass-expiration` | 01:00 daily | Mark active passes as `expired` when `valid_until` elapses; patch Google Wallet state |
| `pass-purge` | 02:00 daily | Hard-delete expired/voided passes older than `PASS_PURGE_DAYS` (default 90, `0` = disabled) |
| `log-cleanup` | 03:00 daily | Delete `device_logs` older than 30 days |
| `bulk-cleanup` | 04:00 daily | Delete `bulk_jobs` older than 24 hours |
| `cert-check` | 05:00 daily | Check certificate expiry, send alert emails |
