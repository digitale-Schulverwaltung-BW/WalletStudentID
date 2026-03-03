# Technology Stack

**Project:** WalletStudentID
**Researched:** 2026-03-03
**Overall Confidence:** MEDIUM (web verification tools unavailable; recommendations based on training data through early 2025 -- versions should be verified before `npm init`)

## Recommended Stack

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
| Fastify | ~5.x | HTTP framework | Faster than Express, built-in schema validation (Ajv), first-class TypeScript, plugin architecture maps cleanly to multi-tenant middleware. Excellent for APIs that never serve HTML. | HIGH |

**Why not Express:** Express 5 has been in beta for years. Fastify is the modern Node.js API framework -- faster, better TypeScript support, built-in validation, structured plugin system. Express is legacy for new projects in 2025/2026.

**Why not NestJS:** Too much abstraction for this project. NestJS shines for large teams and complex domain models. WalletStudentID is a focused API -- Fastify's plugin system provides enough structure without the decorator/module ceremony.

**Why not Hono:** Hono is excellent for edge/serverless. This project needs long-running processes (Apple push notifications) and Docker deployment -- Fastify is the better fit for traditional server deployments.

### Apple Wallet (.pkpass Generation)

| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| passkit-generator | ~3.x | .pkpass creation and signing | The dominant Node.js library for Apple Wallet passes. Handles the full .pkpass spec: JSON manifest, SHA hashing, PKCS#7 signing, ZIP bundling. Supports all pass types including generic (needed for student IDs). Actively maintained. | HIGH |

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

**Why not a wrapper library:** There is no well-maintained Google Wallet specific npm wrapper. The official Google samples use direct REST calls with googleapis auth. This is the intended approach.

### Database

| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| PostgreSQL | 16+ | Primary database | Row-level security for multi-tenancy. JSONB for flexible pass field storage and theme data. Excellent TypeScript ORM support. Battle-tested for credential storage. The standard choice for multi-tenant SaaS. | HIGH |
| Drizzle ORM | ~0.36+ | Database ORM | Type-safe SQL with zero runtime overhead. Schema defined in TypeScript. Excellent migration system. Lighter than Prisma (no query engine binary), more type-safe than Knex. Maps well to explicit SQL which matters for RLS policies. | MEDIUM |

**Why PostgreSQL over alternatives:**
- **Over MySQL:** PostgreSQL RLS (Row-Level Security) is purpose-built for multi-tenancy. Set `current_setting('app.tenant_id')` and the database enforces tenant isolation at the query level. MySQL has nothing comparable.
- **Over SQLite:** No concurrent write support needed for a multi-tenant API. SQLite is single-writer.
- **Over MongoDB:** Pass data has a known schema with relational links (tenant -> passes, tenant -> credentials). Relational model is the correct fit. JSONB columns handle the flexible/theme-specific fields.

**Why Drizzle over alternatives:**
- **Over Prisma:** Prisma requires a binary query engine (~15MB), has cold start issues in Docker, and its migration system is opinionated. Drizzle generates SQL you can read and debug. For a project that needs RLS policies, seeing the actual SQL matters.
- **Over Knex:** Knex has weaker TypeScript inference. Drizzle provides compile-time type checking of queries against schema.
- **Over TypeORM:** TypeORM is legacy in 2025. Decorator-based, poor TypeScript inference, known performance issues.

**Version confidence note:** Drizzle moves fast. The ~0.36 version is from my training data. Verify the latest stable version before starting.

### File Storage & Signing

| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| Node.js crypto (built-in) | N/A | Certificate operations | Used by passkit-generator internally. Also needed for signing Google Wallet JWTs. | HIGH |
| node:fs / node:buffer | N/A | .pkpass file handling | Pass generation produces in-memory buffers. No need for external file storage for v1.0 -- serve directly from memory with time-limited signed URLs. | HIGH |

### Authentication & Security

| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| @fastify/rate-limit | ~10.x | Rate limiting | Prevent abuse of pass generation endpoint (each call does crypto operations). Per-tenant rate limits. | MEDIUM |
| @fastify/helmet | ~12.x | Security headers | Standard HTTP security headers. Low effort, high value. | MEDIUM |
| nanoid | ~5.x | API key / link token generation | Cryptographically secure, URL-safe, configurable length. Better than uuid for tokens that appear in URLs (shorter, no hyphens). | HIGH |
| argon2 | ~0.40+ | API key hashing | Store hashed API keys in database, not plaintext. Argon2id is the current best practice for hashing secrets. | MEDIUM |

**Time-limited download links approach:**
- Generate a signed token (HMAC-SHA256) containing pass ID + expiry timestamp
- Verify on download request -- no database lookup needed for validation
- Token generation uses Node.js built-in crypto.createHmac -- no external library needed

### Configuration & Validation

| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| @fastify/env | ~5.x | Environment variable management | Type-safe env var loading with JSON Schema validation. Fails fast on missing config. | MEDIUM |
| Ajv (via Fastify) | Built-in | Request/response validation | Fastify uses Ajv internally for JSON Schema validation. Define schemas once, get request validation + OpenAPI docs. | HIGH |
| @fastify/swagger | ~9.x | API documentation | Auto-generates OpenAPI spec from Fastify route schemas. Zero extra maintenance for docs. | MEDIUM |
| @fastify/swagger-ui | ~5.x | API docs UI | Serves Swagger UI for the OpenAPI spec. Useful for SIS integrators. | MEDIUM |

### Testing

| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| Vitest | ~2.x | Test runner | Fast, native TypeScript/ESM support, Jest-compatible API. The standard for new TypeScript projects. | HIGH |
| Testcontainers | ~10.x | Integration tests | Spin up real PostgreSQL in Docker for integration tests. Tests run against actual database, not mocks. Critical for testing RLS policies. | MEDIUM |
| @fastify/inject | Built-in | HTTP testing | Fastify's built-in light testing -- inject requests without starting a server. Fast, no port conflicts. | HIGH |

### Build & Development

| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| tsx | ~4.x | Development runner | Run TypeScript directly in development. Fast, no config. | HIGH |
| tsup | ~8.x | Production build | Bundle TypeScript to JavaScript for production. ESBuild under the hood -- fast builds. | MEDIUM |
| ESLint | ~9.x | Linting | Flat config (eslint.config.ts). Use @typescript-eslint for TypeScript rules. | MEDIUM |
| Biome | ~1.9+ | Alternative: lint + format | Faster than ESLint + Prettier combined. Single tool. Growing adoption. Consider as alternative to ESLint. | LOW |

### Docker & Deployment

| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| Docker | Multi-stage build | Container | Node 22 Alpine base. Multi-stage: build TypeScript in build stage, copy dist to slim runtime stage. | HIGH |
| Docker Compose | ~2.x | Local development | PostgreSQL + API server. Matches production topology locally. | HIGH |
| node:22-alpine | LTS | Base image | Smallest Node.js image. Alpine-based for minimal attack surface. | HIGH |

### Logging & Observability

| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| Pino | Built into Fastify | Structured logging | Fastify uses Pino natively. JSON structured logs. Add tenant_id to every log line for multi-tenant debugging. | HIGH |
| pino-pretty | ~13.x | Dev log formatting | Human-readable logs in development. | MEDIUM |

## Full Stack Diagram

```
Client (SIS) --> [API Key Auth] --> Fastify API Server
                                        |
                    +-------------------+-----------------+
                    |                   |                 |
            Apple Wallet         Google Wallet       Database
          (passkit-generator)    (REST API +        (PostgreSQL
           .pkpass signing)       google-auth)       + Drizzle)
                    |                   |                 |
              .pkpass buffer      JWT save link     Pass records
                    |                   |           Tenant config
              Download link       Add-to-Wallet     Credentials
              (signed token)         link           Theme data
```

## Alternatives Considered

| Category | Recommended | Alternative | Why Not |
|----------|-------------|-------------|---------|
| Runtime | Node.js 22 | Python 3.12 | Wallet pass library ecosystem is Node-centric. Python libs are less mature. |
| Runtime | Node.js 22 | Go | No established wallet pass libraries. Would need to implement .pkpass from scratch. |
| Framework | Fastify 5 | Express 5 | Express 5 still not stable. Fastify is faster, better typed, built-in validation. |
| Framework | Fastify 5 | NestJS | Over-engineered for a focused API. Too much abstraction for this scope. |
| Framework | Fastify 5 | Hono | Hono optimized for edge/serverless. This needs traditional server for push notifications. |
| ORM | Drizzle | Prisma | Prisma binary engine adds container bloat. Drizzle generates transparent SQL for RLS. |
| ORM | Drizzle | Knex | Weaker TypeScript inference. Drizzle provides compile-time query type checking. |
| Database | PostgreSQL | MySQL | No Row-Level Security. RLS is key enabler for multi-tenant isolation. |
| Database | PostgreSQL | MongoDB | Data is relational (tenant -> passes -> credentials). MongoDB adds unnecessary complexity. |
| Apple Wallet | passkit-generator | DIY signing | .pkpass signing is complex (PKCS#7, manifest hashing, ZIP structure). Library handles edge cases. |
| Testing | Vitest | Jest | Vitest has native ESM/TypeScript support. Jest requires transform config. |
| Build | tsup | esbuild direct | tsup provides sensible defaults over raw esbuild. Less config. |

## Installation

```bash
# Initialize project
npm init -y

# Core
npm install fastify @fastify/rate-limit @fastify/helmet @fastify/env @fastify/swagger @fastify/swagger-ui

# Apple Wallet
npm install passkit-generator

# Google Wallet
npm install google-auth-library

# Database
npm install drizzle-orm postgres

# Utilities
npm install nanoid argon2

# Dev dependencies
npm install -D typescript tsx tsup vitest @types/node
npm install -D drizzle-kit
npm install -D eslint @typescript-eslint/eslint-plugin @typescript-eslint/parser
npm install -D pino-pretty
npm install -D @testcontainers/postgresql
```

## Key Version Verification Needed

The following versions are from training data (cutoff ~early 2025) and MUST be verified before project initialization:

| Package | Stated Version | Verify At |
|---------|---------------|-----------|
| passkit-generator | ~3.x | npmjs.com/package/passkit-generator |
| drizzle-orm | ~0.36+ | npmjs.com/package/drizzle-orm |
| fastify | ~5.x | npmjs.com/package/fastify |
| google-auth-library | ~9.x | npmjs.com/package/google-auth-library |
| nanoid | ~5.x | npmjs.com/package/nanoid |
| vitest | ~2.x | npmjs.com/package/vitest |

## Sources

- Training data knowledge of Node.js wallet pass ecosystem (MEDIUM confidence -- could not verify against live sources)
- Apple Wallet Programming Guide: developer.apple.com/library/archive/documentation/UserExperience/Conceptual/PassKit_PG/
- Google Wallet API docs: developers.google.com/wallet
- passkit-generator GitHub: github.com/alexandercerutti/passkit-generator
- Fastify documentation: fastify.dev
- Drizzle ORM documentation: orm.drizzle.team
- PostgreSQL Row-Level Security: postgresql.org/docs/current/ddl-rowsecurity.html

**NOTE:** All URLs are from training data. WebSearch, WebFetch, and Bash tools were unavailable during this research session. Versions and URLs should be verified before implementation begins.
