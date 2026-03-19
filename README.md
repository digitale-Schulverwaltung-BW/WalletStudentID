# WalletStudentID

Multi-tenant service for generating Apple Wallet (.pkpass) and Google Wallet passes for student IDs.

## Prerequisites

- Node.js 24+
- PostgreSQL 17
- A `.env` file (see [Configuration](#configuration))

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

## API

See [docs/API.md](docs/API.md) for the full endpoint reference, or visit `/docs` on a running instance for interactive API docs (Scalar UI).
