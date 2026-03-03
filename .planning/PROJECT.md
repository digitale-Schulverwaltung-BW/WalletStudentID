# WalletStudentID

## What This Is

A multi-tenant backend API server that generates Apple Wallet (.pkpass) and Google Wallet student ID passes. School management systems call the CRUD API with student data and a theme reference; the system produces both wallet pass types and returns time-limited download links. Each school (tenant) has its own API keys, signing credentials, and themes.

## Core Value

When a school management system creates a pass, the student receives working download links for both Apple and Google wallets — this is the single flow that must work end-to-end.

## Requirements

### Validated

(None yet — ship to validate)

### Active

- [ ] Multi-tenant CRUD API for wallet student passes (create, read, update, delete)
- [ ] API key authentication per school/tenant
- [ ] Apple Wallet pass generation (.pkpass) with proper signing
- [ ] Google Wallet pass generation via Google Wallet API
- [ ] Time-limited download links returned on create
- [ ] Theme system via JSON files — field mapping, image placement, fonts, colors
- [ ] Multiple themes per school (student passes, teacher passes, different school types)
- [ ] Per-school Apple certificates and Google service account credentials (with option to centralize later)
- [ ] Callback endpoint for Apple device registration and update push notifications
- [ ] Callback endpoint for Google Wallet update notifications
- [ ] Pass update flow — personal data changes, yearly validity extension
- [ ] Pass deletion — removes pass from database, invalidates wallet pass
- [ ] Internal database storing active passes with all submitted field values
- [ ] Pass fields: first name, last name, validity (timestamp + human-readable MM/YYYY), external verification URL (QR code), school name, school URL, two configurable image URLs, student shortcode, birthdate

### Out of Scope

- Admin web UI for pass database — deferred to v1.5
- Theme editor with live preview — deferred to v2.0
- Location beacon functionality — explicitly not needed
- QR code verification endpoint — system embeds external URL only
- OAuth/JWT authentication — API keys sufficient for service-to-service
- Mobile app — wallet passes are the mobile interface

## Context

- API is called by existing school management systems (SIS), not by humans directly
- Each school may have multiple themes for different pass types (students, teachers, different school branches)
- Apple Wallet requires signing passes with Apple Developer certificates and implements a callback protocol for device registration and pass updates
- Google Wallet uses a service account and the Google Wallet API with its own callback mechanism
- Credentials start per-school but architecture should allow centralizing to per-city or platform-wide later
- Download links are time-limited (not permanent)
- The theme JSON defines which wallet pass fields hold which data, image placement, and visual styling
- No preference on backend language/framework — let research determine based on wallet SDK ecosystem support

## Constraints

- **Apple Wallet**: Requires Apple Developer account with Pass Type ID certificate per issuer
- **Google Wallet**: Requires Google Cloud service account with Google Wallet API access per issuer
- **Deployment**: Docker containers, flexible hosting (self-hosted or cloud)
- **Multi-tenancy**: Strict tenant isolation — each school's data, credentials, and themes must be separate
- **Scope**: v1.0 only — core API and pass generation, no admin UI

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Per-school credentials (Apple/Google) | Uncertain if licensing allows centralized accounts; per-school is safest starting point | — Pending |
| API key auth | Service-to-service calls from SIS; simple and sufficient | — Pending |
| Theme as JSON file | v1.0 simplicity; themes are predefined files, not dynamically created | — Pending |
| Time-limited download links | Security — passes contain personal data, links shouldn't live forever | — Pending |
| No tech stack preference | Research should determine best fit based on wallet SDK support | — Pending |

---
*Last updated: 2026-03-03 after initialization*
