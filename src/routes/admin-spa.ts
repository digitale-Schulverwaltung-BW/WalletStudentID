import fp from 'fastify-plugin';
import fastifyStatic from '@fastify/static';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';

/**
 * adminSpaPlugin — serves the compiled React SPA from dist/admin/ at /admin.
 *
 * Path resolution: when bundled by tsup into dist/server.js, `new URL('.', import.meta.url)`
 * resolves to the dist/ directory, so adminDistPath = dist/admin/.
 *
 * Production-only: if dist/admin/index.html does not exist (dev mode), registration is
 * skipped entirely so the server starts without the admin SPA.
 *
 * Namespace isolation: @fastify/static is registered with wildcard: false to prevent
 * any auto-catch-all route. Explicit GET /admin and GET /admin/* routes handle the SPA
 * fallback, leaving all /v1/* and other namespaces untouched.
 */
async function adminSpa(fastify: FastifyInstance): Promise<void> {
  // Resolve path to dist/admin regardless of whether this code runs from src/ (tests)
  // or dist/ (production). When tsup bundles src/routes/admin-spa.ts into dist/server.js,
  // import.meta.url resolves to dist/server.js so __pluginDir = dist/.
  // When tests run source directly via Vitest, import.meta.url = src/routes/admin-spa.ts
  // so __pluginDir = src/routes/ and we must go up two levels.
  const __pluginDir = fileURLToPath(new URL('.', import.meta.url));
  const adminDistPath = __pluginDir.includes(`${join('src', 'routes')}`)
    ? join(__pluginDir, '..', '..', 'dist', 'admin')
    : join(__pluginDir, 'admin');

  if (!existsSync(join(adminDistPath, 'index.html'))) {
    fastify.log.info(
      'dist/admin/index.html not found — skipping admin SPA registration (dev mode or build not run)',
    );
    return;
  }

  // Register @fastify/static to serve files under /admin/ prefix.
  // wildcard: false — NO auto catch-all route; explicit routes below handle SPA fallback.
  // decorateReply: true — adds reply.sendFile() used by explicit routes.
  await fastify.register(fastifyStatic, {
    root: adminDistPath,
    prefix: '/admin/',
    serve: true,
    wildcard: false,
    decorateReply: true,
  });

  // Redirect root to admin login
  fastify.get('/', (_req, reply) => reply.redirect('/admin/login'));

  // Explicit SPA routes — return index.html for all client-side routes.
  // GET /admin (no trailing slash) — direct navigation
  fastify.get('/admin', (_req, reply) => reply.sendFile('index.html'));
  // GET /admin/* — SPA deep-route fallback (e.g. /admin/dashboard, /admin/settings)
  fastify.get('/admin/*', (_req, reply) => reply.sendFile('index.html'));
}

export const adminSpaPlugin = fp(adminSpa, { name: 'admin-spa' });
