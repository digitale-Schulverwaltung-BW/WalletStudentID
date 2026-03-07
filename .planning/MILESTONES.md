# Milestones

## v1.0 MVP (Shipped: 2026-03-07)

**Phases completed:** 5 phases, 19 plans
**Timeline:** 2026-03-03 → 2026-03-06 (4 days)
**Code:** ~11,800 lines TypeScript | 145 files | 258 tests green

**Key accomplishments:**
- Multi-tenant Fastify API with PostgreSQL RLS, AES-256-GCM credential encryption, Argon2 API key auth
- Abstract dual-platform theme system: JSON field mapping translates to both Apple pass.json and Google PassObject
- Apple .pkpass generation with PKCS#7 signing (passkit-generator + node-forge p12 extraction)
- Google Wallet pass generation via direct REST API with JWT save links (bypassing googleapis client — ESM/CJS interop workaround)
- Full Apple PassKit Web Service: 5 endpoints + APNs push notifications via @parse/node-apn
- Pass lifecycle: PATCH/DELETE with Google Wallet PATCH propagation and APNs fire-and-forget update push
- Google Wallet ECv2SigningOnly callback endpoint for lifecycle events (save/delete)

**Known gaps:** ACALL-01–05, ACALL-08 checkboxes not ticked in REQUIREMENTS.md (all implemented; Phase 4 verified 17/17)

**Archive:** .planning/milestones/v1.0-ROADMAP.md | .planning/milestones/v1.0-REQUIREMENTS.md

---

