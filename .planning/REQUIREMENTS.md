# Requirements: WalletStudentID

**Defined:** 2026-03-13
**Core Value:** When a school management system creates a pass, the student receives working download links for both Apple and Google wallets.

## v1.5 Requirements

Requirements for the Admin Web UI milestone. Each maps to roadmap phases (phases 8+).

### Infrastructure

- [x] **INFRA-01**: Admin React SPA is built with Vite 6 in a separate `admin/` workspace and served from Fastify at `/admin` via `@fastify/static`
- [x] **INFRA-02**: `GET /v1/nonexistent` continues to return JSON 404 after static serving is registered (SPA fallback does not leak into API namespace)
- [x] **INFRA-03**: Admin SPA loads correctly in a production build without CSP violations (`@fastify/helmet` compatibility)
- [x] **INFRA-04**: Admin build is included in the Docker image via a multi-stage build step

### Authentication

- [x] **AUTH-01**: Platform admin can log in with `PLATFORM_ADMIN_KEY` and receive a role-scoped session JWT
- [x] **AUTH-02**: Tenant admin can log in with a tenant API key and receive a role-scoped session JWT
- [x] **AUTH-03**: Raw API key is exchanged for a session JWT at login — the raw key is never stored in browser memory or storage
- [x] **AUTH-04**: Unauthenticated requests to `/admin/api/` return 401
- [x] **AUTH-05**: Session role (platform admin vs tenant admin) gates which screens are accessible after login

### Platform Admin — Tenants

- [x] **PLAT-01**: Platform admin can view a list of all tenants with active pass count and cert health status
- [x] **PLAT-02**: Platform admin can create a new tenant (name, slug)
- [x] **PLAT-03**: Platform admin can edit a tenant's name
- [x] **PLAT-04**: Platform admin can delete a tenant (with confirmation)

### Platform Admin — Credentials

- [x] **CRED-01**: Platform admin can upload an Apple p12 certificate (with passphrase) for any tenant
- [x] **CRED-02**: Platform admin can upload a Google service account JSON for any tenant
- [x] **CRED-03**: Platform admin can activate or deactivate a credential for any tenant
- [x] **CRED-04**: Platform admin can view days-remaining until Apple certificate expiry across all tenants

### Platform Admin — API Keys

- [x] **KEYS-01**: Platform admin can view API keys for any tenant
- [x] **KEYS-02**: Platform admin can create a new API key for any tenant (full value shown once after creation)
- [x] **KEYS-03**: Platform admin can revoke an API key for any tenant

### Platform Admin — Bulk Jobs

- [x] **JOBS-01**: Platform admin can view recent bulk jobs across all tenants with status and per-item result counts
- [x] **JOBS-02**: Active bulk jobs auto-refresh (polling) without manual page reload

### Tenant Admin — Passes

- [x] **PASS-01**: Tenant admin can view a paginated, searchable list of their passes
- [x] **PASS-02**: Tenant admin can filter passes by status (created, downloaded, installed, expired, voided)
- [x] **PASS-03**: Tenant admin can sort the pass list by name, status, created_at, valid_until
- [x] **PASS-04**: Pass list page/sort/filter/search state is URL-synced (shareable links)
- [x] **PASS-05**: Tenant admin can view a pass detail page (student fields, status, created_at, updated_at)
- [x] **PASS-06**: Tenant admin can delete a pass (with confirmation)
- [x] **PASS-07**: Tenant admin can reissue download links for a pass (regenerate HMAC/JWT URLs, copy-to-clipboard)

## Future Requirements

### v2.0 — Theme Editor

- **THEME-01**: Admin can create and edit theme JSON config with a visual editor
- **THEME-02**: Theme editor shows live preview for both Apple and Google pass formats
- **THEME-03**: Admin can manage image URLs and field positions via UI (no JSON editing)

## Out of Scope

| Feature | Reason |
|---------|--------|
| CSV export of pass list | Nice-to-have; defer to v2+ |
| Bulk select + bulk delete from pass list | UI complexity; existing bulk API covers SIS use case |
| Tenant impersonation / login-as-tenant | Security surface area; not required operationally |
| Dark mode | No UX requirement identified; shadcn/ui supports it trivially if needed later |
| Real-time WebSocket job updates | Polling via TanStack Query refetchInterval is sufficient |
| Edit student pass data from admin UI | SIS owns student data; admin UI is read/manage only |
| Theme editor | Deferred to v2.0 |

## Traceability

Which phases cover which requirements. Updated during roadmap creation.

| Requirement | Phase | Status |
|-------------|-------|--------|
| INFRA-01 | Phase 8 | Complete |
| INFRA-02 | Phase 8 | Complete |
| INFRA-03 | Phase 8 | Complete |
| INFRA-04 | Phase 8 | Complete |
| AUTH-01 | Phase 9 | Complete |
| AUTH-02 | Phase 9 | Complete |
| AUTH-03 | Phase 9 | Complete |
| AUTH-04 | Phase 9 | Complete |
| AUTH-05 | Phase 9 | Complete |
| PLAT-01 | Phase 10 | Complete |
| PLAT-02 | Phase 10 | Complete |
| PLAT-03 | Phase 10 | Complete |
| PLAT-04 | Phase 10 | Complete |
| CRED-01 | Phase 10 | Complete |
| CRED-02 | Phase 10 | Complete |
| CRED-03 | Phase 10 | Complete |
| CRED-04 | Phase 10 | Complete |
| KEYS-01 | Phase 10 | Complete |
| KEYS-02 | Phase 10 | Complete |
| KEYS-03 | Phase 10 | Complete |
| JOBS-01 | Phase 10 | Complete |
| JOBS-02 | Phase 10 | Complete |
| PASS-01 | Phase 11 | Complete |
| PASS-02 | Phase 11 | Complete |
| PASS-03 | Phase 11 | Complete |
| PASS-04 | Phase 11 | Complete |
| PASS-05 | Phase 11 | Complete |
| PASS-06 | Phase 11 | Complete |
| PASS-07 | Phase 11 | Complete |

**Coverage:**
- v1.5 requirements: 25 total
- Mapped to phases: 25
- Unmapped: 0 ✓

---
*Requirements defined: 2026-03-13*
*Last updated: 2026-03-13 — traceability confirmed after roadmap creation*
