# CLAUDE.md

## Project
Multi-tenant Fastify API + React admin SPA for generating Apple Wallet (.pkpass) and Google Wallet passes for student IDs.

## Stack
- **Server:** TypeScript, Fastify, Drizzle ORM, PostgreSQL, pg-boss (job queue), node-cron
- **Admin SPA:** React, TanStack Router, TanStack Query, Tailwind CSS, shadcn/ui
- **Build:** tsup (server), Vite (admin)
- **Test:** Vitest

## Commands
- `npm run dev` — start API server with hot-reload
- `npm run dev -w admin` — start admin SPA dev server
- `npm run build:all` — build server + admin for production
- `npm run build:server` — build server only
- `npm run build:admin` — build admin only
- `npm test` — run all tests
- `npm run db:migrate` — run Drizzle migrations
- `npm run db:generate` — generate migration from schema changes

## Conventions
- Fastify plugins use `fastify-plugin` wrapper with explicit `dependencies`
- Cron jobs live in `src/plugins/` as Fastify plugins using `node-cron`
- API routes live in `src/routes/` grouped by namespace (v1, admin-api, apple-wallet, google-wallet)
- Tests are co-located: `foo.ts` → `foo.test.ts`
- Admin routes use TanStack Router file-based routing in `admin/src/routes/`
- Commit messages are in English
