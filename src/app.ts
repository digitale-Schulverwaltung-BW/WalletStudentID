import Fastify from 'fastify';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { registerConfig } from './config.js';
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
import { healthPlugin } from './routes/health.js';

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

  // Register security headers
  await fastify.register(helmet);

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

  // Apple Wallet callback routes (no prefix — full paths declared in each route)
  // These are excluded from adminAuthPlugin (paths don't start with /v1/)
  await fastify.register(deviceRegistrationRoutesPlugin);
  await fastify.register(changedPassesRoutesPlugin);
  await fastify.register(latestPassRoutesPlugin);
  await fastify.register(deviceLogRoutesPlugin);

  // Google Wallet callback route (no prefix — full path /google-wallet/v1/callbacks defined in route)
  // Excluded from adminAuthPlugin (path starts with /google-wallet/, not /v1/)
  await fastify.register(googleCallbackRoutesPlugin);

  // Admin device logs viewer (has its own admin key auth hook)
  await fastify.register(adminDeviceLogsRoutesPlugin);

  // Log cleanup cron (30-day retention for device_logs)
  await fastify.register(logCleanupPlugin);

  return fastify;
}
