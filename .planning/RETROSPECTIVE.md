# Retrospective: WalletStudentID

---

## Milestone: v1.0 MVP

**Shipped:** 2026-03-07
**Phases:** 5 | **Plans:** 19
**Timeline:** 2026-03-03 → 2026-03-06 (4 days)
**Sessions:** 3 active days (Mar 3: 48 commits, Mar 4: 12 commits, Mar 6: 45 commits)

### What Was Built

- Multi-tenant Fastify/TypeScript API with PostgreSQL RLS and AES-256-GCM credential encryption
- Abstract dual-platform theme system: JSON canonical positions (header, primary, secondary, auxiliary, back) translate to both Apple pass.json and Google PassObject without platform bias
- Apple .pkpass generation with PKCS#7 signing, SHA manifest, passkit-generator + node-forge p12 extraction
- Google Wallet pass generation via direct REST fetch calls with RS256 JWT save links
- Full Apple PassKit Web Service (5 endpoints) + APNs push notifications with per-tenant Provider lifecycle
- Pass PATCH/DELETE lifecycle with Google PATCH propagation and APNs fire-and-forget
- Google Wallet ECv2SigningOnly callback endpoint for lifecycle events

### What Worked

- **TDD wave structure**: Wave 0 test scaffolds before implementation caught interface mismatches early (Phase 5)
- **Drizzle ORM + Fastify**: Type-safe schema-to-routes flow; validation via built-in Ajv kept code clean
- **Direct fetch() for Google Wallet**: After discovering googleapis client doesn't attach Authorization headers in ESM context, switching to direct fetch() simplified the code and eliminated the mystery
- **PKPass constructor pattern**: All props in constructor third arg — avoiding the `pass.props` clone trap up front
- **Promise.allSettled for dual-platform**: Clean partial-failure pattern; one platform failing doesn't block the other

### What Was Inefficient

- **googleapis client investigation**: Spent time diagnosing why `google.walletobjects({ auth: jwtClient })` didn't attach headers in ESM — worked in standalone Node.js but not in tsx. Root cause still unclear (likely googleapis-common's `createAPIRequest` ESM interop). Should have moved to direct fetch sooner.
- **REQUIREMENTS.md checkbox sync**: Phase 4's ACALL requirements weren't checked off after completion — a state tracking gap. The verification report confirmed 17/17 passing but the requirements file wasn't updated.
- **passkit-generator props trap**: The `pass.props` getter returning a clone was a non-obvious bug. Documented now in MEMORY.md.

### Patterns Established

- All wallet credentials encrypted at rest with AES-256-GCM; decrypted only in-process at signing time
- APNs Provider instances are per-tenant, lazy-initialized, cached for reuse
- Google Class IDs: `{issuer_id}.{tenant_id}.{theme_id}` — permanent, never deleted
- Google Object IDs: `{issuer_id}.{tenant_id}_{pass_uuid}` — never derived from student data
- Apple callback URL at `/apple-wallet/v1/` (no API version prefix) — stable, baked into every .pkpass
- icon.png is mandatory for Apple Wallet — always fall back to logo_url if icon_url absent

### Key Lessons

- Check googleapis client behavior early in ESM projects — if auth isn't attaching, go direct fetch immediately
- `pass.props` in passkit-generator is a getter returning a clone — pass ALL props in the PKPass constructor
- Apple Wallet silently rejects passes without icon.png — always verify with `unzip -l` before testing on device
- ECv2SigningOnly JWT verification for Google callbacks requires fetching Google's public key bundle — cache it
- State tracking (requirement checkboxes) needs to happen at plan completion time, not deferred

### Cost Observations

- Model mix: sonnet throughout (no opus/haiku switching)
- Sessions: 3 active coding days
- Notable: 105 total commits across 4 days; 258/258 tests green at ship

---

## Cross-Milestone Trends

| Metric | v1.0 |
|--------|------|
| Timeline | 4 days |
| Phases | 5 |
| Plans | 19 |
| Tests at ship | 258/258 |
| Notable bugs | googleapis ESM auth, passkit-generator props clone, icon.png required |
