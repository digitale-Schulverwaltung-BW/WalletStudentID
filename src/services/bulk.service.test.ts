import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../plugins/database.js', () => ({
  withTenant: vi.fn(),
}));

vi.mock('drizzle-orm', () => ({
  sql: vi.fn((...args: unknown[]) => args),
}));

vi.mock('../db/schema.js', () => ({
  bulkJobs: { id: 'id', tenantId: 'tenantId' },
}));

import { withTenant } from '../plugins/database.js';
import {
  createBulkJob,
  insertBulkJob,
  updateJobItem,
  finalizeJob,
  extractItemError,
  isRetryable,
} from './bulk.service.js';
import { AppError } from '../lib/errors.js';

beforeEach(() => vi.clearAllMocks());

// ---------------------------------------------------------------------------
// createBulkJob
// ---------------------------------------------------------------------------

describe('createBulkJob', () => {
  it('calls withTenant and inserts a job row', async () => {
    const withTenantMock = withTenant as ReturnType<typeof vi.fn>;
    withTenantMock.mockImplementation(async (_db: unknown, _tenantId: unknown, fn: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        insert: vi.fn().mockReturnValue({
          values: vi.fn().mockResolvedValue([]),
        }),
      };
      return fn(tx);
    });

    await expect(
      createBulkJob({} as never, 'job-1', 'tenant-1', 'create', 3, [{}, {}, {}]),
    ).resolves.toBeUndefined();

    expect(withTenantMock).toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// insertBulkJob
// ---------------------------------------------------------------------------

describe('insertBulkJob', () => {
  it('returns a UUID job ID', async () => {
    const withTenantMock = withTenant as ReturnType<typeof vi.fn>;
    withTenantMock.mockImplementation(async (_db: unknown, _tenantId: unknown, fn: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        insert: vi.fn().mockReturnValue({
          values: vi.fn().mockResolvedValue([]),
        }),
      };
      return fn(tx);
    });

    const jobId = await insertBulkJob({} as never, 'tenant-1', 'create', 2, [{}, {}]);
    expect(jobId).toMatch(/^[0-9a-f-]{36}$/);
  });
});

// ---------------------------------------------------------------------------
// updateJobItem
// ---------------------------------------------------------------------------

describe('updateJobItem', () => {
  it('executes SQL update', async () => {
    const executeMock = vi.fn().mockResolvedValue(undefined);
    const db = { execute: executeMock } as never;

    await updateJobItem(db, 'job-1', 0, {
      index: 0,
      status: 'succeeded',
      passId: 'pass-1',
      appleDownloadUrl: 'https://example.com/pass',
      googleSaveUrl: null,
    });

    expect(executeMock).toHaveBeenCalled();
  });

  it('handles failed items', async () => {
    const executeMock = vi.fn().mockResolvedValue(undefined);
    const db = { execute: executeMock } as never;

    await updateJobItem(db, 'job-1', 1, {
      index: 1,
      status: 'failed',
      error: { code: 'TEST', message: 'test error' },
      retryable: false,
    });

    expect(executeMock).toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// finalizeJob
// ---------------------------------------------------------------------------

describe('finalizeJob', () => {
  it('marks job as completed', async () => {
    const executeMock = vi.fn().mockResolvedValue(undefined);
    const db = { execute: executeMock } as never;

    await finalizeJob(db, 'job-1');

    expect(executeMock).toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// extractItemError
// ---------------------------------------------------------------------------

describe('extractItemError', () => {
  it('extracts code and message from AppError', () => {
    const err = new AppError('TEST_CODE', 'Test message', 400);
    const result = extractItemError(err);
    expect(result).toEqual({ code: 'TEST_CODE', message: 'Test message' });
  });

  it('returns INTERNAL_ERROR for regular errors', () => {
    const result = extractItemError(new Error('something broke'));
    expect(result.code).toBe('INTERNAL_ERROR');
  });

  it('strips multiline error messages', () => {
    const result = extractItemError(new Error('first line\nSQL details here'));
    expect(result.message).toBe('first line');
  });

  it('handles non-Error values', () => {
    const result = extractItemError('string error');
    expect(result).toEqual({ code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' });
  });

  it('unwraps cause from DrizzleQueryError-style errors', () => {
    const cause = new Error('duplicate key');
    const err = Object.assign(new Error('Failed query'), { cause });
    const result = extractItemError(err);
    expect(result.message).toBe('duplicate key');
  });
});

// ---------------------------------------------------------------------------
// isRetryable
// ---------------------------------------------------------------------------

describe('isRetryable', () => {
  it('returns true for retryable AppError codes', () => {
    expect(isRetryable(new AppError('APPLE_SIGNING_TIMEOUT', 'timeout', 500))).toBe(true);
    expect(isRetryable(new AppError('APPLE_SIGNING_FAILED', 'failed', 500))).toBe(true);
    expect(isRetryable(new AppError('GOOGLE_WALLET_ERROR', 'error', 500))).toBe(true);
  });

  it('returns false for non-retryable AppError codes', () => {
    expect(isRetryable(new AppError('PASS_NOT_FOUND', 'not found', 404))).toBe(false);
  });

  it('returns false for non-AppError values', () => {
    expect(isRetryable(new Error('generic'))).toBe(false);
    expect(isRetryable('string')).toBe(false);
  });
});
