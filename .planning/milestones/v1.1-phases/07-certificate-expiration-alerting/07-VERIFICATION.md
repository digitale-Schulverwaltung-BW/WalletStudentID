---
phase: 07-certificate-expiration-alerting
verified: 2026-03-10T09:00:00Z
status: passed
score: 8/8 must-haves verified
re_verification:
  previous_status: gaps_found
  previous_score: 6/8
  gaps_closed:
    - "GET /v1/credentials/status is reachable at the correct URL in production (no double-prefix)"
    - "Test 4 (SMTP fallback) passes GREEN — log.warn called when smtpHost is undefined"
  gaps_remaining: []
  regressions: []
human_verification:
  - test: "SMTP fallback runtime behavior — confirm log.warn appears in stdout with no crash and no email sent when SMTP env vars absent"
    expected: "log.warn entries with 'SMTP not configured — cert alert suppressed' appear for each threshold; no exception thrown; no email delivery attempt"
    why_human: "Test 4 now passes GREEN via unit test, but runtime integration (actual env vars absent, real nodemailer module loaded, real app startup) can only be confirmed by running the server without SMTP variables set and triggering checkCertificates"
  - test: "GET /v1/credentials/status returns 200 with credentials array from a running server"
    expected: "curl -H 'Authorization: Bearer <valid-key>' http://localhost:3000/v1/credentials/status returns HTTP 200 with { credentials: [...] }"
    why_human: "Test harness mounts the plugin directly without going through the full Fastify app boot sequence; only a live server confirms the route is reachable at the correct path via the real app.ts registration chain"
---

# Phase 7: Certificate Expiration Alerting Verification Report

**Phase Goal:** Operations team receives email at 60, 30, and 7 days before any Apple p12 certificate expires, each threshold fires exactly once per credential, and a single API call shows current expiry status for all tenants
**Verified:** 2026-03-10T09:00:00Z
**Status:** passed
**Re-verification:** Yes — after gap closure (plan 07-05, commits 924781e and 7df9823)

---

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | nodemailer installed; TypeScript compiles without errors | VERIFIED | package.json line 40: `"nodemailer": "^8.0.2"`; devDependencies: `@types/nodemailer@^7.0.11`; SMTP fields in config.ts compile cleanly |
| 2 | SMTP env vars declared as optional in AppConfig; no startup requirement | VERIFIED | src/config.ts lines 80-85: SMTP_HOST?, SMTP_PORT?, SMTP_USER?, SMTP_PASS?, SMTP_FROM?, CERT_ALERT_EMAIL? — none in required array |
| 3 | checkCertificates() queries all active Apple credentials across all tenants and sends per-threshold alerts | VERIFIED | cert-alert.service.ts lines 92-106: cross-tenant innerJoin query; lines 118-145: THRESHOLDS = [60, 30, 7] loop with sendOrWarn |
| 4 | A threshold already in cert_alerts_sent is never sent a second time | VERIFIED | cert-alert.service.ts line 119: `!alertsSent.some(sent => sent <= threshold)` dedup condition; alertsSent local array updated after each fire |
| 5 | When SMTP env vars are absent, log.warn is called per threshold instead of sending email — no crash | VERIFIED | createTransporter returns null when any SMTP field is falsy (line 34); sendOrWarn calls fastify.log.warn when transporter === null (lines 56-58); makeFastify fix (line 45 of test: `'smtpHost' in overrides ? overrides.smtpHost : 'smtp.example.com'`) correctly passes undefined through so test 4 reaches the log.warn branch |
| 6 | cert-check cron plugin runs checkCertificates() daily at 05:00 AM and logs errors without crashing | VERIFIED | src/plugins/cert-check.ts: `cron.schedule('0 5 * * *', ...)` with try/catch + fastify.log.error; onClose hook calls task.stop() |
| 7 | GET /v1/credentials/status is reachable at the correct URL after app startup | VERIFIED | GAP CLOSED: src/app.ts line 189 now reads `await fastify.register(credentialStatusPlugin)` — no prefix option. Route uses internal path /v1/credentials/status, matching bulkRoutesPlugin and passRoutesPlugin pattern. No double-prefix. |
| 8 | Request without valid tenant auth header returns 401 | VERIFIED | credential-status.ts line 24: `await fastify.register(tenantAuth)`; credential-status.test.ts test 3 (no auth header) expects 401 — GREEN |

**Score:** 8/8 truths verified

---

## Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `package.json` | nodemailer dependency | VERIFIED | `"nodemailer": "^8.0.2"`; `"@types/nodemailer": "^7.0.11"` in devDependencies |
| `src/config.ts` | Optional SMTP env vars + CERT_ALERT_EMAIL in AppConfig | VERIFIED | Lines 59-64: schema properties (no required array entry); lines 80-85: all six fields with `?` suffix |
| `src/services/cert-alert.service.ts` | checkCertificates(fastify) exported function, min 60 lines | VERIFIED | 149 lines; exports checkCertificates; createTransporter, sendOrWarn, cross-tenant query, threshold loop — full substantive implementation |
| `src/routes/v1/credential-status.ts` | GET /v1/credentials/status with tenantAuth, min 40 lines | VERIFIED | 69 lines; credentialStatusPlugin exported; tenantAuth registered inside plugin; correct response shape with daysRemaining and alertsSent |
| `src/plugins/cert-check.ts` | certCheckPlugin with node-cron daily at 05:00, min 25 lines | VERIFIED | 25 lines; `cron.schedule('0 5 * * *', ...)` with try/catch; onClose hook; imports and calls checkCertificates |
| `src/app.ts` | certCheckPlugin and credentialStatusPlugin registered correctly | VERIFIED | Line 183: `await fastify.register(certCheckPlugin)` (no prefix — correct). Line 189: `await fastify.register(credentialStatusPlugin)` (no prefix — gap closed by commit 924781e) |
| `src/services/cert-alert.service.test.ts` | 4 tests, min 40 lines | VERIFIED | 225 lines; 4 tests; makeFastify helper fixed (line 45: `'smtpHost' in overrides` pattern); all 4 tests pass GREEN including test 4 (SMTP fallback) |
| `src/routes/v1/credential-status.test.ts` | 3 tests, min 30 lines | VERIFIED | 156 lines; 3 tests; all 3 GREEN (200 with credentials array, daysRemaining/alertsSent shape, 401 without auth header) |

---

## Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| src/config.ts AppConfig | SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM, CERT_ALERT_EMAIL | optional string properties | WIRED | Lines 80-85: all six fields with `?`; not in required array |
| cert-alert.service.ts checkCertificates | fastify.db tenantCredentials innerJoin tenants | direct admin db query | WIRED | Lines 92-106: cross-tenant select with platform=apple and status=active filters |
| sendOrWarn helper | nodemailer transporter or fastify.log.warn | null check on transporter | WIRED | Lines 56-65: `if (transporter === null)` calls log.warn; else calls sendMail |
| threshold loop | tenantCredentials.metadata update | drizzle .update().set() with spread | WIRED | Lines 136-142: update with spread `{ ...meta, cert_alerts_sent: [...alertsSent, threshold] }` |
| credentialStatusPlugin | tenantAuth middleware | fastify.register(tenantAuth) in plugin body | WIRED | credential-status.ts line 24: `await fastify.register(tenantAuth)` |
| route handler | fastify.db tenantCredentials where tenantId + platform=apple + status=active | drizzle .select().from().where() | WIRED | Lines 30-43: select with and(tenantId, platform=apple, status=active) |
| src/app.ts | certCheckPlugin | await fastify.register(certCheckPlugin) | WIRED | Line 183: registered without prefix (correct — plugin uses full internal path) |
| src/app.ts | credentialStatusPlugin | await fastify.register(credentialStatusPlugin) | WIRED | Line 189: registered without prefix (gap closed — was `{ prefix: '/v1' }`) |
| certCheckPlugin onClose hook | node-cron task.stop() | fastify.addHook('onClose', ...) | WIRED | cert-check.ts lines 17-19: `addHook('onClose', async () => { task.stop(); })` |
| makeFastify test helper | smtpHost: undefined override | 'smtpHost' in overrides property check | WIRED | cert-alert.service.test.ts line 45: explicit in-check preserves undefined, allowing test 4 to reach log.warn branch |

---

## Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|-------------|-------------|--------|----------|
| CERT-01 | 07-01, 07-02, 07-04 | System sends email alert at 60, 30, and 7 days before Apple p12 certificate expires | SATISFIED | THRESHOLDS = [60, 30, 7]; threshold loop in checkCertificates fires sendOrWarn for each applicable threshold; cron runs daily at 05:00 |
| CERT-02 | 07-01, 07-02, 07-04 | Each threshold alert fires exactly once per credential (no duplicate emails across daily checks) | SATISFIED | `!alertsSent.some(sent => sent <= threshold)` dedup check; local alertsSent array updated after each fire so subsequent thresholds in same run also see updated state; DB metadata updated with new alertsSent array |
| CERT-03 | 07-01, 07-03, 07-04, 07-05 | Operator can view expiry status for all Apple credentials via GET /v1/credentials/status | SATISFIED | Double-prefix gap closed by commit 924781e; route registered without prefix in app.ts; credential-status.ts internal path /v1/credentials/status is the effective runtime URL |
| CERT-04 | 07-01, 07-02, 07-04, 07-05 | Alert email delivery configurable via SMTP env vars; falls back to log.warn if SMTP not configured | SATISFIED | createTransporter returns null when any SMTP field is falsy; sendOrWarn calls log.warn when transporter is null; makeFastify destructuring bug closed by commit 7df9823 so test 4 verifies the branch; SMTP fields optional in AppConfig |

---

## Anti-Patterns Found

No blockers. Previously identified blockers are closed:

| File | Line | Pattern | Severity | Status |
|------|------|---------|----------|--------|
| `src/app.ts` | 189 | Double-prefix `{ prefix: '/v1' }` with internal full-path route | Was Blocker | CLOSED — removed in commit 924781e |
| `src/services/cert-alert.service.test.ts` | 44-49 | Destructuring default swallowing `smtpHost: undefined` | Was Blocker | CLOSED — replaced with `'smtpHost' in overrides` check in commit 7df9823 |
| `src/services/cert-alert.service.ts` | 119 | `!alertsSent.some(sent => sent <= threshold)` deviates from plan spec `.includes(threshold)` | Warning | OPEN — intentional design deviation per 07-02 decision log; once any lower threshold fires, higher ones are suppressed retroactively. Behavior is documented but may surprise operators reviewing code |

---

## Human Verification Required

### 1. SMTP Fallback Runtime Behavior

**Test:** Start the server with SMTP env vars absent (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS unset or empty). Trigger `checkCertificates()` directly (e.g., via a test endpoint or by temporarily setting the cron to fire sooner). Observe stdout logs.
**Expected:** `log.warn` entries appear for each applicable threshold containing "SMTP not configured — cert alert suppressed"; no exception thrown; no email delivery attempted.
**Why human:** Unit test 4 now passes GREEN in isolation, but runtime integration — real env vars absent, real nodemailer module loaded during app startup, real Fastify log context — can only be confirmed with a live server.

### 2. GET /v1/credentials/status Correct URL with Running Server

**Test:** After starting the server, run: `curl -s -o /dev/null -w "%{http_code}" -H "Authorization: Bearer <valid-tenant-key>" http://localhost:3000/v1/credentials/status`
**Expected:** HTTP 200 with `{ "credentials": [...] }` body (not 404, not a redirect to /v1/v1/credentials/status).
**Why human:** Unit tests mount the plugin directly without the full app.ts boot chain. The double-prefix fix is verified in code, but the final confirmation that the route resolves correctly in production requires a running server.

---

## Gaps Summary

No gaps remain. Both blockers identified in the initial verification have been closed by plan 07-05:

**Gap 1 (CERT-03 — double-prefix registration):** Closed by commit 924781e. `src/app.ts` line 189 no longer passes `{ prefix: '/v1' }` to `credentialStatusPlugin`. The plugin's internal `/v1/credentials/status` path is the effective runtime URL, consistent with the existing `bulkRoutesPlugin` and `passRoutesPlugin` registration pattern.

**Gap 2 (CERT-04 — makeFastify destructuring bug):** Closed by commit 7df9823. The `makeFastify` helper in `cert-alert.service.test.ts` now uses `'smtpHost' in overrides ? overrides.smtpHost : 'smtp.example.com'` (line 45) instead of destructuring with a default. This correctly preserves an explicitly-passed `undefined`, allowing test 4 to reach the `log.warn` branch. All 4 cert-alert service tests now pass GREEN.

Two items remain for human verification (SMTP fallback runtime confirmation and live route URL check) but these do not block the phase goal — the code is correct and all automated tests pass.

---

_Verified: 2026-03-10T09:00:00Z_
_Verifier: Claude (gsd-verifier)_
_Re-verification: Yes — initial status was gaps_found (6/8); this report closes both gaps (8/8)_
