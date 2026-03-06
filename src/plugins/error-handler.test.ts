import { describe, it, expect } from 'vitest';
import Fastify from 'fastify';
import { errorHandlerPlugin } from './error-handler.js';
import {
  AppError,
  ValidationError,
  NotFoundError,
  ConflictError,
} from '../lib/errors.js';

// ---------------------------------------------------------------------------
// Gap 2 (continued): Error handler plugin (API-02, API-03)
// We build a minimal Fastify instance with the error-handler plugin and inject
// test routes that throw known error types.
// ---------------------------------------------------------------------------

async function buildTestApp() {
  const app = Fastify({ logger: false });
  await app.register(errorHandlerPlugin);

  // Route that throws an AppError subclass
  app.get('/throw-not-found', async () => {
    throw new NotFoundError('TENANT_NOT_FOUND', 'Tenant not found');
  });

  app.get('/throw-conflict', async () => {
    throw new ConflictError('SLUG_TAKEN', 'Slug already taken');
  });

  app.get('/throw-validation', async () => {
    throw new ValidationError('INVALID_INPUT', 'Input is invalid', [
      { field: 'body.name', code: 'REQUIRED', message: 'name is required' },
    ]);
  });

  app.get('/throw-unknown', async () => {
    throw new Error('Unexpected failure');
  });

  // Route with Ajv schema to trigger Fastify's validation errors
  app.post(
    '/validated',
    {
      schema: {
        body: {
          type: 'object',
          required: ['name'],
          properties: { name: { type: 'string' } },
          additionalProperties: false,
        },
      },
    },
    async () => {
      return { ok: true };
    },
  );

  await app.ready();
  return app;
}

describe('error-handler plugin', () => {
  describe('AppError instances are returned with correct statusCode', () => {
    it('returns 404 with TENANT_NOT_FOUND code for NotFoundError', async () => {
      const app = await buildTestApp();
      const res = await app.inject({ method: 'GET', url: '/throw-not-found' });

      expect(res.statusCode).toBe(404);
      const body = JSON.parse(res.body) as { error: { code: string; message: string } };
      expect(body.error.code).toBe('TENANT_NOT_FOUND');
      expect(body.error.message).toBe('Tenant not found');
    });

    it('returns 409 with SLUG_TAKEN code for ConflictError', async () => {
      const app = await buildTestApp();
      const res = await app.inject({ method: 'GET', url: '/throw-conflict' });

      expect(res.statusCode).toBe(409);
      const body = JSON.parse(res.body) as { error: { code: string } };
      expect(body.error.code).toBe('SLUG_TAKEN');
    });

    it('returns 400 with details array for ValidationError with details', async () => {
      const app = await buildTestApp();
      const res = await app.inject({ method: 'GET', url: '/throw-validation' });

      expect(res.statusCode).toBe(400);
      const body = JSON.parse(res.body) as {
        error: { code: string; details: Array<{ field: string; code: string }> };
      };
      expect(body.error.code).toBe('INVALID_INPUT');
      expect(Array.isArray(body.error.details)).toBe(true);
      expect(body.error.details[0].field).toBe('body.name');
      expect(body.error.details[0].code).toBe('REQUIRED');
    });
  });

  describe('unknown errors produce 500 INTERNAL_ERROR', () => {
    it('returns 500 with INTERNAL_ERROR code for unexpected errors', async () => {
      const app = await buildTestApp();
      const res = await app.inject({ method: 'GET', url: '/throw-unknown' });

      expect(res.statusCode).toBe(500);
      const body = JSON.parse(res.body) as { error: { code: string } };
      expect(body.error.code).toBe('INTERNAL_ERROR');
    });
  });

  describe('Ajv validation errors produce structured field-level details', () => {
    it('returns 400 VALIDATION_ERROR with field-level details when required fields are missing', async () => {
      const app = await buildTestApp();
      const res = await app.inject({
        method: 'POST',
        url: '/validated',
        payload: {},
        headers: { 'content-type': 'application/json' },
      });

      expect(res.statusCode).toBe(400);
      const body = JSON.parse(res.body) as {
        error: { code: string; message: string; details: Array<{ field: string; code: string }> };
      };
      expect(body.error.code).toBe('VALIDATION_ERROR');
      expect(body.error.message).toBe('Request validation failed');
      expect(Array.isArray(body.error.details)).toBe(true);
      // Should have at least one detail for the missing 'name' field
      const nameError = body.error.details.find((d) => d.field.includes('name'));
      expect(nameError).toBeDefined();
    });
  });

  describe('error response shape always includes { error: { code, message } }', () => {
    it('all error responses have the structured shape', async () => {
      const app = await buildTestApp();
      const urls = ['/throw-not-found', '/throw-conflict', '/throw-unknown'];

      for (const url of urls) {
        const res = await app.inject({ method: 'GET', url });
        const body = JSON.parse(res.body) as { error?: { code?: string; message?: string } };
        expect(body.error).toBeDefined();
        expect(typeof body.error?.code).toBe('string');
        expect(typeof body.error?.message).toBe('string');
      }
    });
  });
});
