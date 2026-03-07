# Technology Stack

**Project:** WalletStudentID
**Researched:** 2026-03-07 (v1.1 additions); original 2026-03-03 (v1.0)
**Overall Confidence:** HIGH (web-verified 2026-03-07)

---

## v1.1 Stack Additions (Bulk Operations + Cert Alerting)

This section covers the NEW libraries required for v1.1. Existing validated v1.0 stack is below.

### New Libraries for v1.1

| Library | Version | Purpose | Why | Confidence |
|---------|---------|---------|-----|------------|
| pg-boss | ^10.x | Async job queue for bulk pass operations | PostgreSQL-native queue using SKIP LOCKED for exactly-once delivery. No Redis needed. Built-in TypeScript types. v10 requires Node.js >=20 (v12 requires >=22.12 — see version note). | MEDIUM (version pinning needs verification) |
| nodemailer | ^8.0 | Email notifications for cert expiration alerts | Industry standard Node.js mailer. Supports any SMTP. Works in ESM. No Fastify plugin needed — use directly. v8 is the current major. | HIGH (verified: 8.0.1 on npm) |
| @types/nodemailer | ^7.0 | TypeScript types for nodemailer | Community-maintained DefinitelyTyped package. Current: 7.0.11. | HIGH (verified: 7.0.11 on npm) |

**What NOT to add:**

| Library | Why Excluded |
|---------|-------------|
| Redis / BullMQ | Adds infra dependency (Redis server) for a load that PostgreSQL handles adequately. Bulk pass operations are low-frequency (hundreds per batch, not thousands/second). pg-boss eliminates this. |
| @fastify/schedule | Project already has node-cron 4.2.1. @fastify/schedule (toad-scheduler) provides no advantage over direct node-cron usage for once-daily cert checks. |
| node-cron (new install) | Already present in package.json at ^4.2.1 with @types/node-cron ^3.0.11. No change needed. |
| node-forge (new install) | Already present in package.json at ^1.3.3. Use `forge.pki.certificateFromPem().validity.notAfter` for cert expiry extraction. No new library needed. |

### How the v1.1 Libraries Integrate with Existing Stack

**Bulk pass operations (pg-boss):**
- pg-boss manages its own schema in a separate `pgboss` PostgreSQL schema within the same database.
- Connect pg-boss using the same PostgreSQL connection string as Drizzle — no second database needed.
- pg-boss uses the `pg` client internally (same driver underlying Drizzle's `postgres` package).
- Worker processes fetch jobs from pg-boss queue, call the existing `pass.service.ts` for each pass in the batch.
- Fastify route handler enqueues the batch job and returns a `202 Accepted` with a job ID immediately.
- Clients poll `GET /v1/jobs/:jobId` for status (pg-boss provides job state: created, active, completed, failed).

**Certificate expiration alerting (node-cron + node-forge + nodemailer):**
- node-cron 4.2.1 schedules a daily check (already installed).
- The checker queries the `credentials` table for all tenants, decrypts Apple p12 with existing AES-256-GCM logic, then uses `node-forge` `forge.pki.certificateFromPem()` to read `cert.validity.notAfter`.
- Days until expiry = `Math.floor((notAfter.getTime() - Date.now()) / 86_400_000)`.
- At 60, 30, and 7 day thresholds, send email via nodemailer to the tenant's `contact_email`.
- Alert state stored in a new `cert_alerts` database table (tracks last alert sent per threshold to avoid duplicates).

### Version Note: pg-boss Node.js Requirement

pg-boss v12 (current latest at 12.14.0) requires Node.js >=22.12.0. pg-boss v10 requires Node.js >=20. The project targets Node 22 (per STACK.md v1.0), but the exact patch version of Node 22 used in the Docker image matters:

- If Docker base image is `node:22-alpine` (which pulls 22.x.x latest), verify it is >=22.12.0 before using pg-boss v12.
- If uncertain, pin to pg-boss ^10.x — it is fully capable for this use case and stable.
- pg-boss v10 API is essentially the same as v12 for queue/worker/fetch patterns.

**Recommendation:** Start with pg-boss ^10.x. Upgrade to ^12 once the Node 22.12+ base image is confirmed in the Dockerfile.

### Installation (v1.1 additions only)

```bash
# Job queue (no Redis required)
npm install pg-boss@^10

# Email notifications
npm install nodemailer
npm install -D @types/nodemailer
```

### Configuration Requirements (v1.1)

New environment variables needed:

```
# Email (for cert expiration alerts)
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_USER=alerts@example.com
SMTP_PASS=...
SMTP_FROM="WalletStudentID Alerts <alerts@example.com>"

# Job queue (reuses existing DATABASE_URL — no new var needed)
# pg-boss auto-creates its schema on first start
```

---

## v1.0 Stack (Validated)

### Runtime & Language

| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| Node.js | 22 LTS | Runtime | Best wallet pass library ecosystem (passkit-generator is Node-native). Async I/O ideal for an API that does file signing and HTTP calls to Google. TypeScript support excellent. | HIGH |
| TypeScript | ~5.5+ | Language | Type safety critical for multi-tenant credential handling and complex pass schema mapping. Prevents class of bugs around pass field mapping. | HIGH |

**Why not Python:** Python wallet pass libraries (wallet-py3, edutap.wallet_*) are less mature, fewer downloads, and smaller community. Django/Flask add overhead for what is fundamentally a stateless API.

**Why not Go:** Go has no established wallet pass library. You would need to implement .pkpass ZIP signing from scratch (doable but unnecessary work). The ecosystem just is not there.

**Why not Rust:** Same problem as Go but worse -- zero wallet pass ecosystem. Overkill for an API that is I/O bound, not CPU bound.

### Core Framework

| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| Fastify | 5.7.x | HTTP framework | Faster than Express, built-in schema validation (Ajv), first-class TypeScript, plugin architecture maps cleanly to multi-tenant middleware. Excellent for APIs that never serve HTML. | HIGH (verified: 5.7.4 on npm) |

**Why not Express:** Express 5 has been in beta for years. Fastify is the modern Node.js API framework -- faster, better TypeScript support, built-in validation, structured plugin system. Express is legacy for new projects in 2025/2026.

**Why not NestJS:** Too much abstraction for this project. NestJS shines for large teams and complex domain models. WalletStudentID is a focused API -- Fastify's plugin system provides enough structure without the decorator/module ceremony.

**Why not Hono:** Hono is excellent for edge/serverless. This project needs long-running processes (Apple push notifications) and Docker deployment -- Fastify is the better fit for traditional server deployments.

### Apple Wallet (.pkpass Generation)

| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| passkit-generator | 3.5.x | .pkpass creation and signing | The dominant Node.js library for Apple Wallet passes. Handles the full .pkpass spec: JSON manifest, SHA hashing, PKCS#7 signing, ZIP bundling. Supports all pass types including generic (needed for student IDs). Actively maintained. API: `new PKPass(buffers, certificates, props)` with `.getAsBuffer()` export. | HIGH (verified: 3.5.7 on npm) |

**Critical notes on passkit-generator:**
- Handles the complex .pkpass signing flow: creates manifest.json with SHA-1 hashes, signs with your Pass Type ID certificate using PKCS#7/CMS, bundles into .pkpass ZIP
- Supports pass personalization (NFC, relevant for future)
- Requires node-forge or openssl bindings internally for certificate operations
- Pass model templates can be defined as directories or in-memory -- supports the theme system naturally
- Supports Web Service API (device registration, pass updates) which maps to the callback endpoint requirement

**Why not do-it-yourself:** The .pkpass format involves precise ZIP structure, SHA-1 manifest hashing, DER-encoded PKCS#7 signatures using Apple's WWDR intermediate cert. Getting this wrong produces passes that silently fail to install. Use the battle-tested library.

**Why not @nicklason/apple-wallet:** Less maintained, fewer features, smaller community.

### Google Wallet

| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| googleapis (google-auth-library + custom HTTP) | ~140.x+ | Google Wallet API integration | Google Wallet does not have a dedicated npm package for pass operations. You use their REST API directly. The google-auth-library handles service account JWT auth. The actual pass creation is HTTP calls to the Google Wallet API. | MEDIUM |

**Google Wallet approach:**
- Google Wallet uses a fundamentally different model than Apple: you create a Pass Class (template) and Pass Objects (instances) via REST API calls
- Authentication: Service account JSON key -> JWT -> access token via google-auth-library
- Pass creation: POST to `https://walletobjects.googleapis.com/walletobjects/v1/genericObject`
- Save links: Generate JWT-signed "Add to Google Wallet" links using the service account key
- No .pkpass-like file generation -- it is all API-driven
- Pass updates: PATCH/PUT to the same REST API
- Callbacks: Google sends callback events to your configured endpoint
- **CRITICAL (verified 2026-03-03):** Student IDs contain PII (name, birthdate). Google requires the "Generic Private Pass" type for PII-containing passes. This requires **pre-approval from Google** via the Google Pay & Wallet Console. The implementation model may differ from standard generic passes (JWT-distributed). Design for this from the start.
- Class IDs: `ISSUER_ID.CLASS_ID`, Object IDs: `ISSUER_ID.OBJECT_ID` -- objects CANNOT be deleted once created, only de-linked from users
- Class updates propagate automatically to all linked Objects

**Why not a wrapper library:** There is no well-maintained Google Wallet specific npm wrapper. The official Google samples use direct REST calls with googleapis auth. This is the intended approach.

**RESOLVED ISSUE (from MEMORY.md):** `google.walletobjects()` does not attach the Authorization header in ESM context. Workaround: `JWT.authorize()` -> `credentials.access_token` -> direct `fetch()` calls.

### Database

| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| PostgreSQL | 17 (docker-compose) | Primary database | Row-level security for multi-tenancy. JSONB for flexible pass field storage and theme data. Excellent TypeScript ORM support. Battle-tested for credential storage. The standard choice for multi-tenant SaaS. | HIGH |
| Drizzle ORM | 0.45.x | Database ORM | Type-safe SQL with zero runtime overhead. Schema defined in TypeScript. Excellent migration system. Lighter than Prisma (no query engine binary), more type-safe than Knex. Maps well to explicit SQL which matters for RLS policies. | HIGH (verified: 0.45.1 on npm) |

### Authentication & Security

| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| @node-rs/argon2 | ^2.0 | API key hashing | Argon2id for storing hashed API keys. Native bindings via @node-rs for performance. | HIGH |
| @fastify/rate-limit | ~10.x | Rate limiting | Prevent abuse of pass generation endpoint. Per-tenant rate limits. | HIGH |
| @fastify/helmet | ~13.x | Security headers | Standard HTTP security headers. Low effort, high value. | HIGH |
| nanoid | ~5.x | API key / link token generation | Cryptographically secure, URL-safe, configurable length. | HIGH |

### Supporting Libraries (v1.0)

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| node-forge | ^1.3.3 | P12/PKCS#12 parsing for Apple certs | Extracting private key + certificate from tenant's p12 upload. Also used for cert expiry parsing in v1.1. |
| @parse/node-apn | ^7.1.0 | Apple Push Notification Service | Sending pass update pushes to registered Apple devices. |
| jsonwebtoken | ^9.0.3 | JWT signing for Google Wallet save links | Generating "Add to Google Wallet" JWT links. |
| node-cron | ^4.2.1 | Scheduled task execution | Daily certificate expiration checks (v1.1). Already installed. |
| @fastify/multipart | ^9.4.0 | File upload handling | Receiving p12 certificate uploads from tenants. |
| @fastify/env | ^5.0.3 | Environment variable management | Type-safe env var loading with JSON Schema validation. |
| @fastify/swagger | ^9.7.0 | API documentation | Auto-generates OpenAPI spec from Fastify route schemas. |
| @scalar/fastify-api-reference | ^1.48.0 | API docs UI | Modern API reference UI over the OpenAPI spec. |

### Testing

| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| Vitest | ^4.0 | Test runner | Fast, native TypeScript/ESM support, Jest-compatible API. | HIGH (verified: 4.0.18 on npm) |

### Build & Development

| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| tsx | ~4.x | Development runner | Run TypeScript directly in development. | HIGH |
| tsup | ~8.x | Production build | Bundle TypeScript to JavaScript for production. ESBuild under the hood. | HIGH |

---

## Full Stack Diagram (v1.1)

```
Client (SIS) --> [API Key Auth] --> Fastify API Server
                                        |
              +-------------------------+------------------------+
              |                         |                        |
        Sync (single)             Async (bulk)            Scheduled
              |                         |                        |
        pass.service.ts          pg-boss Queue            node-cron
        (Apple + Google)          (PostgreSQL)        (daily cert check)
              |                         |                        |
        immediate response       Worker processes          node-forge
        (202 Accepted)          pass.service.ts per    (parse cert expiry)
                                 item in batch               |
                                                       nodemailer
                                                    (SMTP alert email)
```

---

## Alternatives Considered (v1.1 specific)

| Category | Recommended | Alternative | Why Not |
|----------|-------------|-------------|---------|
| Job queue | pg-boss | BullMQ + Redis | Redis adds infra dependency not justified by load. pg-boss runs on existing PostgreSQL. |
| Job queue | pg-boss | Hand-rolled SKIP LOCKED | pg-boss handles retries, dead letter queues, job state tracking, concurrency. 60 lines of custom SQL cannot match that. |
| Scheduling | node-cron (existing) | @fastify/schedule | Already have node-cron. @fastify/schedule wraps toad-scheduler — different API, same capability. No migration benefit. |
| Cert parsing | node-forge (existing) | x509 npm package | node-forge already installed and used in apple.signer.ts. Reuse what's there. |
| Notifications | nodemailer | SendGrid SDK / Mailgun SDK | Vendor lock-in. nodemailer + SMTP transport works with any provider (including self-hosted). |
| Notifications | nodemailer | Fastify nodemailer plugin | Plugin wrappers (fastify-nodemailer etc.) are community packages with Fastify 5 compatibility uncertainty. Direct nodemailer usage is simpler and reliable. |

---

## Installation Summary (v1.1 net-new)

```bash
# Job queue
npm install pg-boss@^10

# Email
npm install nodemailer
npm install -D @types/nodemailer
```

---

## Version Verification (2026-03-07)

| Package | Verified Version | Status |
|---------|-----------------|--------|
| pg-boss | 12.14.0 (latest), 10.x (recommended for Node >=20) | VERIFIED via npm search |
| nodemailer | 8.0.1 | VERIFIED via npm search |
| @types/nodemailer | 7.0.11 | VERIFIED via npm search |
| node-cron | 4.2.1 | VERIFIED in package.json (already installed) |
| node-forge | 1.3.3 | VERIFIED in package.json (already installed) |
| fastify | 5.7.4 | VERIFIED in package.json |
| drizzle-orm | 0.45.1 | VERIFIED in package.json |
| vitest | 4.0.18 | VERIFIED in package.json |

---

## Sources

- pg-boss npm search results confirming v12.14.0, Node >=22.12.0 requirement, and SKIP LOCKED design (2026-03-07)
- pg-boss v10 release notes: Node >=20 requirement (2026-03-07)
- nodemailer npm: v8.0.1, last published ~1 month ago (2026-03-07)
- @types/nodemailer npm: v7.0.11, last published 10 days ago (2026-03-07)
- node-forge API: `forge.pki.certificateFromPem().validity.notAfter` for expiry (Tabnine/Snyk code examples, confirmed against node-forge docs)
- BullMQ docs: bullmq.io — ruled out due to Redis requirement
- package.json: confirmed existing node-cron ^4.2.1 and node-forge ^1.3.3 (already installed)
- [pg-boss GitHub](https://github.com/timgit/pg-boss)
- [BullMQ docs](https://docs.bullmq.io/)
- [nodemailer](https://nodemailer.com/)
- [Better Stack: Node.js schedulers comparison](https://betterstack.com/community/guides/scaling-nodejs/best-nodejs-schedulers/)
- [pg-boss vs Redis queue discussion](https://github.com/timgit/pg-boss/issues/94)
