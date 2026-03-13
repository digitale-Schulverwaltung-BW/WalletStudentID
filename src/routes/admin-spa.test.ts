import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import Fastify from 'fastify';
import { mkdirSync, writeFileSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { errorHandlerPlugin } from '../plugins/error-handler.js';
// adminSpaPlugin does NOT exist yet — this import causes RED failures (Wave 0)
import { adminSpaPlugin } from './admin-spa.js';

// ---------------------------------------------------------------------------
// Fixture paths
// ---------------------------------------------------------------------------
const FIXTURE_DIR = join(fileURLToPath(new URL('../../dist/admin', import.meta.url)));
const FIXTURE_ASSETS_DIR = join(FIXTURE_DIR, 'assets');
const FIXTURE_INDEX = join(FIXTURE_DIR, 'index.html');
const FIXTURE_JS = join(FIXTURE_ASSETS_DIR, 'index-test.js');

// ---------------------------------------------------------------------------
// App builder (per test suite)
// ---------------------------------------------------------------------------
async function buildSpaApp() {
  const app = Fastify({ logger: false });
  await app.register(errorHandlerPlugin);
  await app.register(adminSpaPlugin);
  await app.ready();
  return app;
}

// ---------------------------------------------------------------------------
// Fixture setup / teardown
// ---------------------------------------------------------------------------
let fixtureCreatedByTest = false;

beforeAll(() => {
  // Only create the fixture if a real build has not already placed index.html there
  if (!existsSync(FIXTURE_INDEX)) {
    mkdirSync(FIXTURE_ASSETS_DIR, { recursive: true });
    writeFileSync(
      FIXTURE_INDEX,
      '<!doctype html><html><head></head><body><div id="root"></div></body></html>',
      'utf8',
    );
    writeFileSync(FIXTURE_JS, 'export default {}', 'utf8');
    fixtureCreatedByTest = true;
  } else {
    // Real build output exists — still ensure assets dir and test js file for INFRA-01d
    mkdirSync(FIXTURE_ASSETS_DIR, { recursive: true });
    if (!existsSync(FIXTURE_JS)) {
      writeFileSync(FIXTURE_JS, 'export default {}', 'utf8');
    }
  }
});

afterAll(() => {
  if (fixtureCreatedByTest) {
    rmSync(FIXTURE_DIR, { recursive: true, force: true });
  } else {
    // Only remove the test-specific JS file we may have added
    if (existsSync(FIXTURE_JS)) {
      rmSync(FIXTURE_JS);
    }
  }
});

// ---------------------------------------------------------------------------
// INFRA-01: SPA serving
// ---------------------------------------------------------------------------
describe('Admin SPA Plugin', () => {
  describe('INFRA-01: SPA serving', () => {
    it('GET /admin returns 200 with content-type text/html', async () => {
      const app = await buildSpaApp();
      const res = await app.inject({ method: 'GET', url: '/admin' });

      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toMatch(/text\/html/);
    });

    it('GET /admin body contains <div id="root">', async () => {
      const app = await buildSpaApp();
      const res = await app.inject({ method: 'GET', url: '/admin' });

      expect(res.body).toContain('<div id="root">');
    });

    it('GET /admin/ (trailing slash) returns 200', async () => {
      const app = await buildSpaApp();
      const res = await app.inject({ method: 'GET', url: '/admin/' });

      expect(res.statusCode).toBe(200);
    });

    it('GET /admin/dashboard returns 200 with index.html (SPA fallback for deep routes)', async () => {
      const app = await buildSpaApp();
      const res = await app.inject({ method: 'GET', url: '/admin/dashboard' });

      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toMatch(/text\/html/);
    });

    it('GET /admin/assets/index-test.js returns 200 with content-type application/javascript', async () => {
      const app = await buildSpaApp();
      const res = await app.inject({ method: 'GET', url: '/admin/assets/index-test.js' });

      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toMatch(/application\/javascript/);
    });
  });

  // -------------------------------------------------------------------------
  // INFRA-02: API namespace isolation — /v1/* must NOT be swallowed by SPA
  // -------------------------------------------------------------------------
  describe('INFRA-02: API namespace isolation', () => {
    it('GET /v1/nonexistent returns 404 with JSON body (no SPA bleed)', async () => {
      const app = await buildSpaApp();
      const res = await app.inject({ method: 'GET', url: '/v1/nonexistent' });

      expect(res.statusCode).toBe(404);
      // Body must be JSON, not HTML
      expect(res.headers['content-type']).toMatch(/application\/json/);
      const body = JSON.parse(res.body) as unknown;
      expect(body).toBeTypeOf('object');
    });
  });

  // -------------------------------------------------------------------------
  // INFRA-03: CSP compatibility — real Vite build output has no inline scripts
  // -------------------------------------------------------------------------
  describe('INFRA-03: CSP compatibility', () => {
    const realBuildIndex = join(
      fileURLToPath(new URL('../../dist/admin', import.meta.url)),
      'index.html',
    );

    // If real build doesn't exist we skip — run `npm run build:admin` first
    const htmlContent = existsSync(realBuildIndex)
      ? readFileSync(realBuildIndex, 'utf8')
      : null;

    it.skipIf(htmlContent === null)(
      'dist/admin/index.html (from npm run build:admin) contains no inline scripts',
      () => {
        // Match <script> tags that are NOT type="module" AND do NOT have a src= attribute
        // These would be inline scripts and violate CSP
        const inlineScripts = htmlContent!.match(
          /<script(?![^>]*type="module")(?![^>]*src=)[^>]*>[\s\S]*?<\/script>/gi,
        );
        expect(inlineScripts, 'Found inline scripts — CSP violation').toBeNull();
      },
    );
  });
});
