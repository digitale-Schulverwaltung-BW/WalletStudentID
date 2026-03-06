import { describe, it, expect } from 'vitest';
import {
  AppError,
  ValidationError,
  AuthenticationError,
  ForbiddenError,
  NotFoundError,
  ConflictError,
} from './errors.js';

// ---------------------------------------------------------------------------
// Gap 2: AppError hierarchy (API-02, API-03)
// ---------------------------------------------------------------------------

describe('AppError hierarchy', () => {
  describe('AppError base class', () => {
    it('creates an error with the specified code, message, and statusCode', () => {
      const err = new AppError('SOME_CODE', 'Something went wrong', 500);
      expect(err.code).toBe('SOME_CODE');
      expect(err.message).toBe('Something went wrong');
      expect(err.statusCode).toBe(500);
    });

    it('is an instance of Error', () => {
      const err = new AppError('CODE', 'message', 400);
      expect(err instanceof Error).toBe(true);
    });

    it('carries optional field-level details', () => {
      const details = [{ field: 'body.name', code: 'REQUIRED', message: 'Required' }];
      const err = new AppError('VALIDATION_ERROR', 'Bad request', 400, details);
      expect(err.details).toEqual(details);
    });

    it('has undefined details when none are provided', () => {
      const err = new AppError('CODE', 'msg', 400);
      expect(err.details).toBeUndefined();
    });
  });

  describe('ValidationError (400)', () => {
    it('has statusCode 400', () => {
      const err = new ValidationError('INVALID_INPUT', 'Input is invalid');
      expect(err.statusCode).toBe(400);
    });

    it('is an instance of AppError', () => {
      expect(new ValidationError('X', 'y') instanceof AppError).toBe(true);
    });
  });

  describe('AuthenticationError (401)', () => {
    it('has statusCode 401', () => {
      const err = new AuthenticationError('UNAUTHORIZED', 'Not authorized');
      expect(err.statusCode).toBe(401);
    });

    it('is an instance of AppError', () => {
      expect(new AuthenticationError('X', 'y') instanceof AppError).toBe(true);
    });
  });

  describe('ForbiddenError (403)', () => {
    it('has statusCode 403', () => {
      const err = new ForbiddenError('TENANT_INACTIVE', 'Tenant is inactive');
      expect(err.statusCode).toBe(403);
    });
  });

  describe('NotFoundError (404)', () => {
    it('has statusCode 404', () => {
      const err = new NotFoundError('TENANT_NOT_FOUND', 'Tenant not found');
      expect(err.statusCode).toBe(404);
    });
  });

  describe('ConflictError (409)', () => {
    it('has statusCode 409', () => {
      const err = new ConflictError('SLUG_TAKEN', 'Slug already taken');
      expect(err.statusCode).toBe(409);
    });
  });

  describe('instanceof checks work across subclass boundaries', () => {
    it('ValidationError is instanceof AppError', () => {
      expect(new ValidationError('C', 'M') instanceof AppError).toBe(true);
    });

    it('NotFoundError is instanceof AppError', () => {
      expect(new NotFoundError('C', 'M') instanceof AppError).toBe(true);
    });

    it('ConflictError is instanceof AppError', () => {
      expect(new ConflictError('C', 'M') instanceof AppError).toBe(true);
    });
  });
});
