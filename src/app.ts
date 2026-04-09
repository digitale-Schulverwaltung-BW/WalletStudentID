import Fastify from 'fastify';
import swagger from '@fastify/swagger';
import scalarApiReference from '@scalar/fastify-api-reference';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { registerConfig, walletRoutePrefix } from './config.js';
import { errorHandlerPlugin } from './plugins/error-handler.js';
import { databasePlugin } from './plugins/database.js';
import { adminAuthPlugin } from './plugins/admin-auth.js';
import { tenantRoutesPlugin } from './routes/v1/tenants.js';
import { credentialRoutesPlugin } from './routes/v1/credentials.js';
import { apiKeyRoutesPlugin } from './routes/v1/api-keys.js';
import { themeRoutesPlugin } from './routes/v1/themes.js';
import { passRoutesPlugin } from './routes/v1/passes.js';
import passDownloadRoutesPlugin from './routes/v1/passes-download.js';
import { deviceRegistrationRoutesPlugin } from './routes/apple-wallet/v1/device-registration.js';
import { changedPassesRoutesPlugin } from './routes/apple-wallet/v1/changed-passes.js';
import { latestPassRoutesPlugin } from './routes/apple-wallet/v1/latest-pass.js';
import { deviceLogRoutesPlugin } from './routes/apple-wallet/v1/device-log.js';
import { adminDeviceLogsRoutesPlugin } from './routes/admin/device-logs.js';
import { googleCallbackRoutesPlugin } from './routes/google-wallet/v1/callbacks.js';
import { logCleanupPlugin } from './plugins/log-cleanup.js';
import { bulkCleanupPlugin } from './plugins/bulk-cleanup.js';
import { certCheckPlugin } from './plugins/cert-check.js';
import { passExpirationPlugin } from './plugins/pass-expiration.js';
import { passPurgePlugin } from './plugins/pass-purge.js';
import { queuePlugin } from './plugins/queue.js';
import { healthPlugin } from './routes/health.js';
import { bulkRoutesPlugin } from './routes/v1/bulk.js';
import { credentialStatusPlugin } from './routes/v1/credential-status.js';
import { adminSpaPlugin } from './routes/admin-spa.js';
import { adminSessionPlugin } from './plugins/admin-session.js';
import { adminApiAuthRoutes } from './routes/admin-api/auth.js';
import { adminApiTenantsRoutes } from './routes/admin-api/tenants.js';
import { adminApiCredentialsRoutes } from './routes/admin-api/credentials.js';
import { adminApiApiKeysRoutes } from './routes/admin-api/api-keys.js';
import { adminApiJobsRoutes } from './routes/admin-api/jobs.js';
import { adminApiPassesRoutes } from './routes/admin-api/passes.js';
import { adminApiThemesRoutes } from './routes/admin-api/themes.js';
import { registerBulkWorkers } from './workers/bulk.worker.js';
import { registerExpireGoogleWorker } from './workers/expire-google.worker.js';
import { responseSchemasPlugin } from './schemas/index.js';

export async function buildApp() {
  // We need to read config before creating the logger, so we do a two-pass:
  // first create a temporary app to load env, then create the real app.
  // Alternative: read NODE_ENV and LOG_LEVEL directly from process.env for logger setup.
  const nodeEnv = process.env['NODE_ENV'] ?? 'development';
  const logLevel = process.env['LOG_LEVEL'] ?? 'info';

  const fastify = Fastify({
    logger: {
      level: logLevel,
      ...(nodeEnv === 'development'
        ? {
            transport: {
              target: 'pino-pretty',
              options: {
                colorize: true,
                translateTime: 'HH:MM:ss Z',
                ignore: 'pid,hostname',
              },
            },
          }
        : {}),
    },
    ajv: {
      customOptions: {
        allErrors: true,
        removeAdditional: true,
        coerceTypes: false,
      },
    },
  });

  // Register config first (makes fastify.config available)
  await registerConfig(fastify);

  // Register error handler (must be before routes)
  await fastify.register(errorHandlerPlugin);

  // Register OpenAPI spec generation (must be before routes)
  await fastify.register(swagger, {
    openapi: {
      info: {
        title: 'WalletStudentID API',
        description: 'Multi-tenant Apple & Google Wallet student ID pass generation',
        version: '1.0.0',
      },
      components: {
        securitySchemes: {
          tenantApiKey: {
            type: 'http',
            scheme: 'bearer',
            description: 'Tenant API key — obtain via POST /v1/tenants/:id/api-keys',
          },
          platformAdminKey: {
            type: 'http',
            scheme: 'bearer',
            description: 'Platform admin key — set via PLATFORM_ADMIN_KEY env variable',
          },
        },
      },
    },
  });

  // Register Scalar API reference UI at /docs
  // Scalar auto-detects the OpenAPI spec from @fastify/swagger
  await fastify.register(scalarApiReference, {
    routePrefix: '/docs',
    configuration: {
      pageTitle: 'WalletStudentID API',
    },
  });

  // Register shared response schemas (must be after swagger, before routes)
  await fastify.register(responseSchemasPlugin);

  // Register security headers
  await fastify.register(helmet);

  // Scalar UI renders an inline <script> tag which helmet's default CSP blocks.
  // Strip the CSP header for /docs routes — the API routes keep full protection.
  // Admin SPA needs to load external images (theme previews) — relax img-src to https:.
  fastify.addHook('onSend', async (request, reply) => {
    if (request.url.startsWith('/docs')) {
      reply.raw.removeHeader('content-security-policy');
    } else if (request.url.startsWith('/admin')) {
      const csp = reply.raw.getHeader('content-security-policy');
      if (typeof csp === 'string') {
        reply.raw.setHeader(
          'content-security-policy',
          csp.replace(/img-src\s+'self'/, "img-src 'self' https:"),
        );
      }
    }
  });

  // Register rate limiting
  await fastify.register(rateLimit, {
    max: 100,
    timeWindow: '1 minute',
    keyGenerator: (request) => {
      // Use tenant ID if available, fall back to IP
      const tenant = (request as unknown as { tenant?: { id: string } }).tenant;
      return tenant?.id ?? request.ip;
    },
    addHeaders: {
      'x-ratelimit-limit': true,
      'x-ratelimit-remaining': true,
      'x-ratelimit-reset': true,
      'retry-after': true,
    },
  });

  // Register database plugin
  await fastify.register(databasePlugin);

  // Register pg-boss queue plugin (depends on database + config)
  await fastify.register(queuePlugin);

  // Register platform admin auth (protects /v1/ routes)
  await fastify.register(adminAuthPlugin);

  // Register health check (no auth required)
  await fastify.register(healthPlugin);

  // Register tenant routes under /v1 prefix
  await fastify.register(tenantRoutesPlugin, { prefix: '/v1' });

  // Register credential routes under /v1 prefix
  await fastify.register(credentialRoutesPlugin, { prefix: '/v1' });

  // Register API key management routes under /v1 prefix
  await fastify.register(apiKeyRoutesPlugin, { prefix: '/v1' });

  // Register theme routes under /v1/themes prefix (tenant API key auth)
  await fastify.register(themeRoutesPlugin, { prefix: '/v1/themes' });

  // Register pass download routes (HMAC token auth, no tenant API key needed)
  // Must be registered BEFORE passRoutes to avoid route conflicts
  await fastify.register(passDownloadRoutesPlugin);

  // Register pass routes (tenant API key auth, declares full paths /v1/passes and /v1/passes/:id)
  await fastify.register(passRoutesPlugin);

  // Apple Wallet callback routes — prefix derived from WALLET_BASE_URL pathname
  // (empty string when WALLET_BASE_URL='https://host/', '/wallet' when 'https://host/wallet/')
  const walletPrefix = walletRoutePrefix(fastify.config);
  await fastify.register(deviceRegistrationRoutesPlugin, { prefix: walletPrefix });
  await fastify.register(changedPassesRoutesPlugin,      { prefix: walletPrefix });
  await fastify.register(latestPassRoutesPlugin,         { prefix: walletPrefix });
  await fastify.register(deviceLogRoutesPlugin,          { prefix: walletPrefix });

  // Google Wallet callback route — same prefix as Apple wallet routes
  await fastify.register(googleCallbackRoutesPlugin,     { prefix: walletPrefix });

  // Admin device logs viewer (has its own admin key auth hook)
  await fastify.register(adminDeviceLogsRoutesPlugin);

  // Log cleanup cron (30-day retention for device_logs)
  await fastify.register(logCleanupPlugin);

  // Bulk job cleanup cron (24-hour retention for bulk_jobs)
  await fastify.register(bulkCleanupPlugin);

  // Certificate expiration alerting cron (daily at 05:00)
  await fastify.register(certCheckPlugin);

  // Pass expiration cron (mark overdue active passes as expired, daily at 01:00)
  await fastify.register(passExpirationPlugin);

  // Pass purge cron (hard-delete old expired/voided passes, daily at 02:00)
  await fastify.register(passPurgePlugin);

  // Register bulk routes (POST/PATCH/DELETE /v1/passes/bulk + GET /v1/jobs/:jobId)
  await fastify.register(bulkRoutesPlugin);

  // Register credential expiry status route (tenant API key auth)
  await fastify.register(credentialStatusPlugin);

  // Register admin session plugin (JWT auth for /admin/api/ namespace)
  await fastify.register(adminSessionPlugin, { prefix: '/admin/api' });

  // Register admin API auth routes (POST /admin/api/auth/login — public login endpoint)
  await fastify.register(adminApiAuthRoutes, { prefix: '/admin/api' });

  // Register admin API tenant routes (GET/POST/PATCH/DELETE /admin/api/tenants — platform admin only)
  await fastify.register(adminApiTenantsRoutes, { prefix: '/admin/api' });

  // Register admin API credential routes (POST/PATCH /admin/api/tenants/:tenantId/credentials)
  await fastify.register(adminApiCredentialsRoutes, { prefix: '/admin/api' });

  // Register admin API key routes (GET/POST/DELETE /admin/api/tenants/:tenantId/api-keys)
  await fastify.register(adminApiApiKeysRoutes, { prefix: '/admin/api' });

  // Register admin API jobs routes (GET /admin/api/jobs — platform admin only)
  await fastify.register(adminApiJobsRoutes, { prefix: '/admin/api' });

  // Register admin passes routes (tenant admin pass management)
  await fastify.register(adminApiPassesRoutes, { prefix: '/admin/api' });

  // Register admin themes routes (tenant admin theme management)
  await fastify.register(adminApiThemesRoutes, { prefix: '/admin/api' });

  // Register admin SPA last — after all /v1/* routes and callbacks.
  // The plugin is a no-op if dist/admin/index.html doesn't exist (dev mode).
  await fastify.register(adminSpaPlugin);

  // Register bulk workers once the server is ready (pg-boss must be started)
  fastify.addHook('onReady', async () => {
    await registerBulkWorkers(fastify);
    await registerExpireGoogleWorker(fastify);
  });

  return fastify;
}
