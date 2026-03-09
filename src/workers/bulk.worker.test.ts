import { describe, it, expect, vi, beforeEach } from 'vitest';

// ---------------------------------------------------------------------------
// Module mocks — hoisted before any imports
// ---------------------------------------------------------------------------

vi.mock('../services/pass.service.js', () => ({
  createPass: vi.fn(),
  updatePass: vi.fn(),
  voidPass: vi.fn(),
}));

vi.mock('../plugins/database.js', () => ({
  withTenant: vi.fn((db, tenantId, callback) => callback(db)),
}));

// ---------------------------------------------------------------------------
// Types for test assertions
// ---------------------------------------------------------------------------

interface ItemResult {
  externalId: string;
  status: 'succeeded' | 'failed';
  error?: {
    code: string;
    message: string;
    retryable: boolean;
  };
}

interface BulkJobPayload {
  jobId: string;
  tenantId: string;
  items: Array<{
    external_id: string;
    [key: string]: unknown;
  }>;
}

// ---------------------------------------------------------------------------
// Worker module import (mocked — will fail until Plan 03 implements the worker)
// ---------------------------------------------------------------------------

let processBulkCreate: ((db: unknown, payload: BulkJobPayload) => Promise<ItemResult[]>) | undefined;

beforeEach(async () => {
  vi.clearAllMocks();
  try {
    const mod = await import('./bulk.worker.js');
    processBulkCreate = mod.processBulkCreate as typeof processBulkCreate;
  } catch {
    // Worker module doesn't exist yet — tests will fail with "not a function" which is expected RED
    processBulkCreate = undefined;
  }
});

// ---------------------------------------------------------------------------
// Tests — BULK-03: worker fan-out behavior
// ---------------------------------------------------------------------------

describe('processBulkCreate — BULK-03: fan-out worker', () => {
  const TENANT_ID = 'test-tenant-id';
  const JOB_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

  const ITEMS = [
    {
      external_id: 'student-001',
      first_name: 'Alice',
      last_name: 'Smith',
      student_shortcode: 'asmith',
      birthdate: '2000-01-01',
      valid_from: '2024-01-01T00:00:00Z',
      valid_until: '2025-01-01T00:00:00Z',
      school_name: 'Test School',
      school_url: 'https://school.example.com',
      verification_url: 'https://verify.example.com',
    },
    {
      external_id: 'student-002',
      first_name: 'Bob',
      last_name: 'Jones',
      student_shortcode: 'bjones',
      birthdate: '2001-02-02',
      valid_from: '2024-01-01T00:00:00Z',
      valid_until: '2025-01-01T00:00:00Z',
      school_name: 'Test School',
      school_url: 'https://school.example.com',
      verification_url: 'https://verify.example.com',
    },
    {
      external_id: 'student-003',
      first_name: 'Carol',
      last_name: 'Williams',
      student_shortcode: 'cwilliams',
      birthdate: '2002-03-03',
      valid_from: '2024-01-01T00:00:00Z',
      valid_until: '2025-01-01T00:00:00Z',
      school_name: 'Test School',
      school_url: 'https://school.example.com',
      verification_url: 'https://verify.example.com',
    },
  ];

  it('processes all items when one item fails — partial failure does not halt fan-out', async () => {
    const { createPass } = await import('../services/pass.service.js');
    const createPassMock = vi.mocked(createPass);

    // Item at index 1 throws — items 0 and 2 should still complete
    createPassMock
      .mockResolvedValueOnce({ id: 'pass-001' } as never)  // student-001: success
      .mockRejectedValueOnce(new Error('Sign timeout'))     // student-002: fails
      .mockResolvedValueOnce({ id: 'pass-003' } as never);  // student-003: success

    expect(processBulkCreate).toBeDefined();
    const results = await processBulkCreate!(
      {} as never,
      { jobId: JOB_ID, tenantId: TENANT_ID, items: ITEMS },
    );

    expect(results).toHaveLength(3);
    expect(results[0]?.status).toBe('succeeded');
    expect(results[1]?.status).toBe('failed');
    expect(results[2]?.status).toBe('succeeded');
  });

  it('failed item contains { code, message } error and retryable boolean', async () => {
    const { createPass } = await import('../services/pass.service.js');
    const createPassMock = vi.mocked(createPass);

    // Simulate a transient error (retryable: true) for one item
    const transientError = Object.assign(new Error('Apple signing service unavailable'), {
      code: 'APPLE_SIGN_TIMEOUT',
      isTransient: true,
    });

    createPassMock
      .mockResolvedValueOnce({ id: 'pass-001' } as never)
      .mockRejectedValueOnce(transientError)
      .mockResolvedValueOnce({ id: 'pass-003' } as never);

    expect(processBulkCreate).toBeDefined();
    const results = await processBulkCreate!(
      {} as never,
      { jobId: JOB_ID, tenantId: TENANT_ID, items: ITEMS },
    );

    const failedItem = results.find((r) => r.status === 'failed');
    expect(failedItem).toBeDefined();
    expect(failedItem!.error).toBeDefined();
    expect(failedItem!.error!.code).toBeDefined();
    expect(failedItem!.error!.message).toBeDefined();
    expect(typeof failedItem!.error!.retryable).toBe('boolean');
  });
});
