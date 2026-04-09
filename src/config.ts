import type { FastifyInstance } from 'fastify';
import fastifyEnv from '@fastify/env';

const schema = {
  type: 'object',
  required: [
    'DATABASE_URL',
    'CREDENTIAL_ENCRYPTION_KEY',
    'PLATFORM_ADMIN_KEY',
    'DOWNLOAD_URL',
    'STATUS_URL',
    'LINK_SIGNING_SECRET',
    'GOOGLE_WALLET_ISSUER_ID',
    'WALLET_BASE_URL',
    'JWT_ADMIN_SECRET',
  ],
  properties: {
    DATABASE_URL: {
      type: 'string',
    },
    CREDENTIAL_ENCRYPTION_KEY: {
      type: 'string',
      minLength: 64,
      maxLength: 64,
    },
    PLATFORM_ADMIN_KEY: {
      type: 'string',
      minLength: 1,
    },
    DOWNLOAD_URL: {
      type: 'string',
    },
    STATUS_URL: {
      type: 'string',
    },
    LINK_SIGNING_SECRET: {
      type: 'string',
      minLength: 32,
    },
    GOOGLE_WALLET_ISSUER_ID: {
      type: 'string',
    },
    WALLET_BASE_URL: {
      type: 'string',
    },
    BULK_MAX_ITEMS: {
      type: 'number',
      default: 500,
    },
    PASS_PURGE_DAYS: {
      type: 'number',
      default: 90,
    },
    PORT: {
      type: 'number',
      default: 3000,
    },
    NODE_ENV: {
      type: 'string',
      enum: ['development', 'production', 'test'],
      default: 'development',
    },
    LOG_LEVEL: {
      type: 'string',
      enum: ['fatal', 'error', 'warn', 'info', 'debug', 'trace'],
      default: 'info',
    },
    SMTP_HOST: { type: 'string' },
    SMTP_PORT: { type: 'string' },
    SMTP_USER: { type: 'string' },
    SMTP_PASS: { type: 'string' },
    SMTP_FROM: { type: 'string' },
    CERT_ALERT_EMAIL: { type: 'string' },
    JWT_ADMIN_SECRET: { type: 'string', minLength: 32 },
    VERIFICATION_ID_FIELD: {
      type: 'string',
      enum: ['external_id', 'student_shortcode'],
      default: 'external_id',
    },
  },
};

export interface AppConfig {
  DATABASE_URL: string;
  CREDENTIAL_ENCRYPTION_KEY: string;
  PLATFORM_ADMIN_KEY: string;
  DOWNLOAD_URL: string;
  STATUS_URL: string;
  LINK_SIGNING_SECRET: string;
  GOOGLE_WALLET_ISSUER_ID: string;
  WALLET_BASE_URL: string;
  BULK_MAX_ITEMS: number;
  PASS_PURGE_DAYS: number;
  PORT: number;
  NODE_ENV: 'development' | 'production' | 'test';
  LOG_LEVEL: string;
  SMTP_HOST?: string;
  SMTP_PORT?: string;
  SMTP_USER?: string;
  SMTP_PASS?: string;
  SMTP_FROM?: string;
  CERT_ALERT_EMAIL?: string;
  JWT_ADMIN_SECRET: string;
  VERIFICATION_ID_FIELD: 'external_id' | 'student_shortcode';
}

declare module 'fastify' {
  interface FastifyInstance {
    config: AppConfig;
  }
}

export async function registerConfig(fastify: FastifyInstance): Promise<void> {
  await fastify.register(fastifyEnv, {
    schema,
    dotenv: true,
  });

  // Startup assertion: WALLET_BASE_URL must end with '/' (Apple webServiceURL and Google callbackUrl are derived from it)
  if (!fastify.config.WALLET_BASE_URL.endsWith('/')) {
    throw new Error('WALLET_BASE_URL must end with /');
  }
}

/**
 * Derives the Apple webServiceURL from WALLET_BASE_URL.
 * Apple devices append standard paths (v1/devices/..., v1/passes/..., v1/log) to this URL.
 * Example: WALLET_BASE_URL='https://host/wallet/' → 'https://host/wallet/apple-wallet/'
 */
export function appleWebServiceURL(config: AppConfig): string {
  return `${config.WALLET_BASE_URL}apple-wallet/`;
}

/**
 * Derives the Google Wallet callback URL from WALLET_BASE_URL.
 * Example: WALLET_BASE_URL='https://host/wallet/' → 'https://host/wallet/google-wallet/v1/callbacks'
 */
export function googleCallbackURL(config: AppConfig): string {
  return `${config.WALLET_BASE_URL}google-wallet/v1/callbacks`;
}

/**
 * Extracts the Fastify route prefix for wallet plugins from WALLET_BASE_URL pathname.
 * Example: WALLET_BASE_URL='https://host/wallet/' → '/wallet'
 * Example: WALLET_BASE_URL='https://host/' → '' (no prefix, backwards-compatible)
 */
export function walletRoutePrefix(config: AppConfig): string {
  const pathname = new URL(config.WALLET_BASE_URL).pathname;
  return pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
}
