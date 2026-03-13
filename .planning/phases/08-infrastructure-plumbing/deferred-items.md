# Deferred Items — Phase 08 Infrastructure Plumbing

## Pre-existing Bug: WWDR cert path inconsistency in dist/server.js

**Discovered during:** 08-02 Task 2 (Dockerfile creation)
**Severity:** Medium (affects production runtime cert loading)

### Description

`dist/server.js` contains three different `readFileSync` calls for `wwdr-g4.pem` with different
relative path depths:

```
readFileSync(join(__dirname, "../assets/wwdr-g4.pem"))     // from src/routes/v1/
readFileSync(join(__dirname, "../../assets/wwdr-g4.pem"))  // from src/routes/apple-wallet/v1/
readFileSync(join(__dirname, "../../../../assets/wwdr-g4.pem"))  // from deeper path
```

When tsup bundles all source into `dist/server.js`, every `__dirname` resolves to `dist/`.
This means:
- `../assets/` → `/app/assets/` (correct if we COPY src/assets/ ./assets/ in Dockerfile)
- `../../assets/` → `/assets/` (wrong — outside /app)
- `../../../../assets/` → four levels up (wrong)

### Workaround Applied

Dockerfile copies `src/assets/` to `./assets/` which satisfies the `../` path from `dist/`.
The `../../` and deeper paths will still fail at runtime for Apple Wallet pass generation from
those code paths.

### Root Cause

Each source module (passes-download.ts, latest-pass.ts, device-registration.ts, etc.) computes
`__dirname` relative to its own source location. When tsup bundles into a single file, all
`import.meta.url` references point to `dist/server.js`, invalidating the relative paths.

### Suggested Fix (out of scope for this phase)

1. Move WWDR cert loading into a single shared utility that computes the path from the project
   root (e.g., using `process.cwd()`) rather than `__dirname`.
2. Or use tsup's `loader` option to embed the cert as a Data URL at bundle time.
3. Or pass the cert content via environment variable.

### Impact

Apple pass generation and Apple Wallet callbacks (latest-pass, device-registration) may fail
in production Docker if they hit the `../../` or `../../../../` code paths. The `../` path
(passes-download.ts) will work with the Dockerfile workaround.
