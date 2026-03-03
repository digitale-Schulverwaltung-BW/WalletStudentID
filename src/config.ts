import type { FastifyInstance } from 'fastify';
import fastifyEnv from '@fastify/env';

const schema = {
  type: 'object',
  required: [
    'DATABASE_URL',
    'CREDENTIAL_ENCRYPTION_KEY',
    'PLATFORM_ADMIN_KEY',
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
  },
};

export interface AppConfig {
  DATABASE_URL: string;
  CREDENTIAL_ENCRYPTION_KEY: string;
  PLATFORM_ADMIN_KEY: string;
  PORT: number;
  NODE_ENV: 'development' | 'production' | 'test';
  LOG_LEVEL: string;
}

declare module 'fastify' {
  interface FastifyInstance {
    config: AppConfig;
  }
}

export async function registerConfig(fastify: FastifyInstance): Promise<void> {
  await fastify.register(fastifyEnv, {
    schema,
    dotenv: false,
  });
}
