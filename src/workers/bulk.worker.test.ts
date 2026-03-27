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

vi.mock('../services/bulk.service.js', () => ({
  updateJobItem: vi.fn(),
  finalizeJob: vi.fn(),
  extractItemError: vi.fn().mockReturnValue({ code: 'UNKNOWN', message: 'error' }),
  isRetryable: vi.fn().mockReturnValue(false),
}));

vi.mock('drizzle-orm', () => ({
  sql: vi.fn(),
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
let registerBulkWorkers: ((fastify: unknown) => Promise<void>) | undefined;

beforeEach(async () => {
  vi.clearAllMocks();
  try {
    const mod = await import('./bulk.worker.js');
    processBulkCreate = mod.processBulkCreate as typeof processBulkCreate;
    registerBulkWorkers = mod.registerBulkWorkers as typeof registerBulkWorkers;
  } catch {
    // Worker module doesn't exist yet — tests will fail with "not a function" which is expected RED
    processBulkCreate = undefined;
    registerBulkWorkers = undefined;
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

// ---------------------------------------------------------------------------
// Tests — registerBulkWorkers
// ---------------------------------------------------------------------------

describe('registerBulkWorkers', () => {
  const JOB_ID = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  const TENANT_ID = 'tenant-42';

  // Captured worker handlers keyed by queue name
  let workerHandlers: Record<string, (job: unknown) => Promise<void>>;

  // Mock fastify instance
  let mockFastify: {
    db: { execute: ReturnType<typeof vi.fn> };
    config: Record<string, unknown>;
    queue: {
      createQueue: ReturnType<typeof vi.fn>;
      work: ReturnType<typeof vi.fn>;
    };
  };

  beforeEach(async () => {
    workerHandlers = {};

    mockFastify = {
      db: { execute: vi.fn() },
      config: { BASE_URL: 'https://example.com' },
      queue: {
        createQueue: vi.fn(),
        work: vi.fn(async (queueName: string, handler: (job: unknown) => Promise<void>) => {
          workerHandlers[queueName] = handler;
        }),
      },
    };

    // Clear mocks from the imported modules
    const { updateJobItem, finalizeJob, extractItemError, isRetryable } = await import('../services/bulk.service.js');
    vi.mocked(updateJobItem).mockReset();
    vi.mocked(finalizeJob).mockReset();
    vi.mocked(extractItemError).mockReset().mockReturnValue({ code: 'UNKNOWN', message: 'error' });
    vi.mocked(isRetryable).mockReset().mockReturnValue(false);

    const { createPass, updatePass, voidPass } = await import('../services/pass.service.js');
    vi.mocked(createPass).mockReset();
    vi.mocked(updatePass).mockReset();
    vi.mocked(voidPass).mockReset();

    // Register workers — this populates workerHandlers
    expect(registerBulkWorkers).toBeDefined();
    await registerBulkWorkers!(mockFastify);
  });

  it('creates all three queues', () => {
    expect(mockFastify.queue.createQueue).toHaveBeenCalledTimes(3);
    expect(mockFastify.queue.createQueue).toHaveBeenCalledWith('bulk-pass-create');
    expect(mockFastify.queue.createQueue).toHaveBeenCalledWith('bulk-pass-update');
    expect(mockFastify.queue.createQueue).toHaveBeenCalledWith('bulk-pass-delete');
  });

  it('registers workers for all three queues', () => {
    expect(mockFastify.queue.work).toHaveBeenCalledTimes(3);
    expect(workerHandlers['bulk-pass-create']).toBeDefined();
    expect(workerHandlers['bulk-pass-update']).toBeDefined();
    expect(workerHandlers['bulk-pass-delete']).toBeDefined();
  });

  // -------------------------------------------------------------------------
  // bulk-pass-create worker
  // -------------------------------------------------------------------------
  describe('bulk-pass-create worker', () => {
    it('updates job status to processing, processes items, updates each item, and finalizes', async () => {
      const { createPass } = await import('../services/pass.service.js');
      const { updateJobItem, finalizeJob } = await import('../services/bulk.service.js');
      const createPassMock = vi.mocked(createPass);
      const updateJobItemMock = vi.mocked(updateJobItem);
      const finalizeJobMock = vi.mocked(finalizeJob);

      createPassMock
        .mockResolvedValueOnce({ id: 'pass-A', apple_pass_url: 'https://apple/A', google_save_url: 'https://google/A' } as never)
        .mockResolvedValueOnce({ id: 'pass-B', apple_pass_url: null, google_save_url: 'https://google/B' } as never);

      const job = [
        {
          data: {
            jobId: JOB_ID,
            tenantId: TENANT_ID,
            themeId: 'theme-1',
            items: [
              { external_id: 'ext-1', student: { first_name: 'Alice' } },
              { external_id: 'ext-2', student: { first_name: 'Bob' } },
            ],
          },
        },
      ];

      await workerHandlers['bulk-pass-create']!(job);

      // Should update job to processing
      expect(mockFastify.db.execute).toHaveBeenCalled();

      // Should call createPass for each item
      expect(createPassMock).toHaveBeenCalledTimes(2);

      // Should call updateJobItem for each succeeded item
      expect(updateJobItemMock).toHaveBeenCalledTimes(2);
      expect(updateJobItemMock).toHaveBeenCalledWith(
        mockFastify.db,
        JOB_ID,
        0,
        expect.objectContaining({ index: 0, status: 'succeeded', passId: 'pass-A', external_id: 'ext-1' }),
      );
      expect(updateJobItemMock).toHaveBeenCalledWith(
        mockFastify.db,
        JOB_ID,
        1,
        expect.objectContaining({ index: 1, status: 'succeeded', passId: 'pass-B', external_id: 'ext-2' }),
      );

      // Should finalize
      expect(finalizeJobMock).toHaveBeenCalledWith(mockFastify.db, JOB_ID);
    });

    it('handles mixed success/failure items', async () => {
      const { createPass } = await import('../services/pass.service.js');
      const { updateJobItem, finalizeJob, extractItemError, isRetryable } = await import('../services/bulk.service.js');
      const createPassMock = vi.mocked(createPass);
      const updateJobItemMock = vi.mocked(updateJobItem);
      const finalizeJobMock = vi.mocked(finalizeJob);

      vi.mocked(extractItemError).mockReturnValue({ code: 'SIGN_ERROR', message: 'signing failed' });
      vi.mocked(isRetryable).mockReturnValue(true);

      createPassMock
        .mockResolvedValueOnce({ id: 'pass-A', apple_pass_url: 'https://apple/A', google_save_url: null } as never)
        .mockRejectedValueOnce(new Error('signing failed'));

      const job = [
        {
          data: {
            jobId: JOB_ID,
            tenantId: TENANT_ID,
            items: [
              { external_id: 'ext-ok', student: { first_name: 'Good' } },
              { external_id: 'ext-bad', student: { first_name: 'Bad' } },
            ],
          },
        },
      ];

      await workerHandlers['bulk-pass-create']!(job);

      expect(updateJobItemMock).toHaveBeenCalledTimes(2);

      // First item succeeded
      expect(updateJobItemMock).toHaveBeenCalledWith(
        mockFastify.db,
        JOB_ID,
        0,
        expect.objectContaining({ status: 'succeeded', passId: 'pass-A' }),
      );

      // Second item failed
      expect(updateJobItemMock).toHaveBeenCalledWith(
        mockFastify.db,
        JOB_ID,
        1,
        expect.objectContaining({ status: 'failed', external_id: 'ext-bad' }),
      );

      expect(finalizeJobMock).toHaveBeenCalledWith(mockFastify.db, JOB_ID);
    });
  });

  // -------------------------------------------------------------------------
  // bulk-pass-update worker
  // -------------------------------------------------------------------------
  describe('bulk-pass-update worker', () => {
    it('updates each pass and records results', async () => {
      const { updatePass } = await import('../services/pass.service.js');
      const { updateJobItem, finalizeJob } = await import('../services/bulk.service.js');
      const updatePassMock = vi.mocked(updatePass);
      const updateJobItemMock = vi.mocked(updateJobItem);
      const finalizeJobMock = vi.mocked(finalizeJob);

      updatePassMock
        .mockResolvedValueOnce({ id: 'pass-U1' } as never)
        .mockResolvedValueOnce({ id: 'pass-U2' } as never);

      const job = [
        {
          data: {
            jobId: JOB_ID,
            tenantId: TENANT_ID,
            items: [
              { id: 'pass-U1', student: { first_name: 'Updated Alice' } },
              { id: 'pass-U2', student: { first_name: 'Updated Bob' } },
            ],
          },
        },
      ];

      await workerHandlers['bulk-pass-update']!(job);

      // Should update job to processing
      expect(mockFastify.db.execute).toHaveBeenCalled();

      // Should call updatePass for each item
      expect(updatePassMock).toHaveBeenCalledTimes(2);
      expect(updatePassMock).toHaveBeenCalledWith(
        mockFastify.db,
        'pass-U1',
        TENANT_ID,
        mockFastify.config,
        { first_name: 'Updated Alice' },
      );
      expect(updatePassMock).toHaveBeenCalledWith(
        mockFastify.db,
        'pass-U2',
        TENANT_ID,
        mockFastify.config,
        { first_name: 'Updated Bob' },
      );

      // Should record each as succeeded
      expect(updateJobItemMock).toHaveBeenCalledTimes(2);
      expect(updateJobItemMock).toHaveBeenCalledWith(
        mockFastify.db,
        JOB_ID,
        expect.any(Number),
        expect.objectContaining({ status: 'succeeded', passId: 'pass-U1' }),
      );
      expect(updateJobItemMock).toHaveBeenCalledWith(
        mockFastify.db,
        JOB_ID,
        expect.any(Number),
        expect.objectContaining({ status: 'succeeded', passId: 'pass-U2' }),
      );

      expect(finalizeJobMock).toHaveBeenCalledWith(mockFastify.db, JOB_ID);
    });

    it('handles update failure for an item', async () => {
      const { updatePass } = await import('../services/pass.service.js');
      const { updateJobItem, finalizeJob, extractItemError, isRetryable } = await import('../services/bulk.service.js');
      const updatePassMock = vi.mocked(updatePass);
      const updateJobItemMock = vi.mocked(updateJobItem);
      const finalizeJobMock = vi.mocked(finalizeJob);

      vi.mocked(extractItemError).mockReturnValue({ code: 'NOT_FOUND', message: 'pass not found' });
      vi.mocked(isRetryable).mockReturnValue(false);

      updatePassMock
        .mockResolvedValueOnce({ id: 'pass-U1' } as never)
        .mockRejectedValueOnce(new Error('pass not found'));

      const job = [
        {
          data: {
            jobId: JOB_ID,
            tenantId: TENANT_ID,
            items: [
              { id: 'pass-U1', student: { first_name: 'Good' } },
              { id: 'pass-U2', student: { first_name: 'Missing' } },
            ],
          },
        },
      ];

      await workerHandlers['bulk-pass-update']!(job);

      expect(updateJobItemMock).toHaveBeenCalledTimes(2);

      // First item succeeded
      expect(updateJobItemMock).toHaveBeenCalledWith(
        mockFastify.db,
        JOB_ID,
        expect.any(Number),
        expect.objectContaining({ status: 'succeeded', passId: 'pass-U1' }),
      );

      // Second item failed
      expect(updateJobItemMock).toHaveBeenCalledWith(
        mockFastify.db,
        JOB_ID,
        expect.any(Number),
        expect.objectContaining({
          status: 'failed',
          error: { code: 'NOT_FOUND', message: 'pass not found' },
          retryable: false,
        }),
      );

      expect(finalizeJobMock).toHaveBeenCalledWith(mockFastify.db, JOB_ID);
    });
  });

  // -------------------------------------------------------------------------
  // bulk-pass-delete worker
  // -------------------------------------------------------------------------
  describe('bulk-pass-delete worker', () => {
    it('voids each pass and records results', async () => {
      const { voidPass } = await import('../services/pass.service.js');
      const { updateJobItem, finalizeJob } = await import('../services/bulk.service.js');
      const voidPassMock = vi.mocked(voidPass);
      const updateJobItemMock = vi.mocked(updateJobItem);
      const finalizeJobMock = vi.mocked(finalizeJob);

      voidPassMock.mockResolvedValue(undefined as never);

      const job = [
        {
          data: {
            jobId: JOB_ID,
            tenantId: TENANT_ID,
            ids: ['pass-D1', 'pass-D2', 'pass-D3'],
          },
        },
      ];

      await workerHandlers['bulk-pass-delete']!(job);

      // Should update job to processing
      expect(mockFastify.db.execute).toHaveBeenCalled();

      // Should call voidPass for each id
      expect(voidPassMock).toHaveBeenCalledTimes(3);
      expect(voidPassMock).toHaveBeenCalledWith(mockFastify.db, 'pass-D1', TENANT_ID, mockFastify.config);
      expect(voidPassMock).toHaveBeenCalledWith(mockFastify.db, 'pass-D2', TENANT_ID, mockFastify.config);
      expect(voidPassMock).toHaveBeenCalledWith(mockFastify.db, 'pass-D3', TENANT_ID, mockFastify.config);

      // Should record each as succeeded
      expect(updateJobItemMock).toHaveBeenCalledTimes(3);
      expect(updateJobItemMock).toHaveBeenCalledWith(
        mockFastify.db,
        JOB_ID,
        expect.any(Number),
        expect.objectContaining({ status: 'succeeded', passId: 'pass-D1' }),
      );
      expect(updateJobItemMock).toHaveBeenCalledWith(
        mockFastify.db,
        JOB_ID,
        expect.any(Number),
        expect.objectContaining({ status: 'succeeded', passId: 'pass-D2' }),
      );
      expect(updateJobItemMock).toHaveBeenCalledWith(
        mockFastify.db,
        JOB_ID,
        expect.any(Number),
        expect.objectContaining({ status: 'succeeded', passId: 'pass-D3' }),
      );

      expect(finalizeJobMock).toHaveBeenCalledWith(mockFastify.db, JOB_ID);
    });

    it('handles void failure for an item', async () => {
      const { voidPass } = await import('../services/pass.service.js');
      const { updateJobItem, finalizeJob, extractItemError, isRetryable } = await import('../services/bulk.service.js');
      const voidPassMock = vi.mocked(voidPass);
      const updateJobItemMock = vi.mocked(updateJobItem);
      const finalizeJobMock = vi.mocked(finalizeJob);

      vi.mocked(extractItemError).mockReturnValue({ code: 'VOID_ERROR', message: 'cannot void' });
      vi.mocked(isRetryable).mockReturnValue(true);

      voidPassMock
        .mockResolvedValueOnce(undefined as never)   // pass-D1: succeeds
        .mockRejectedValueOnce(new Error('cannot void'))  // pass-D2: fails
        .mockResolvedValueOnce(undefined as never);  // pass-D3: succeeds

      const job = [
        {
          data: {
            jobId: JOB_ID,
            tenantId: TENANT_ID,
            ids: ['pass-D1', 'pass-D2', 'pass-D3'],
          },
        },
      ];

      await workerHandlers['bulk-pass-delete']!(job);

      expect(voidPassMock).toHaveBeenCalledTimes(3);
      expect(updateJobItemMock).toHaveBeenCalledTimes(3);

      // First item succeeded
      expect(updateJobItemMock).toHaveBeenCalledWith(
        mockFastify.db,
        JOB_ID,
        expect.any(Number),
        expect.objectContaining({ status: 'succeeded', passId: 'pass-D1' }),
      );

      // Second item failed
      expect(updateJobItemMock).toHaveBeenCalledWith(
        mockFastify.db,
        JOB_ID,
        expect.any(Number),
        expect.objectContaining({
          status: 'failed',
          error: { code: 'VOID_ERROR', message: 'cannot void' },
          retryable: true,
        }),
      );

      // Third item succeeded
      expect(updateJobItemMock).toHaveBeenCalledWith(
        mockFastify.db,
        JOB_ID,
        expect.any(Number),
        expect.objectContaining({ status: 'succeeded', passId: 'pass-D3' }),
      );

      expect(finalizeJobMock).toHaveBeenCalledWith(mockFastify.db, JOB_ID);
    });
  });
});
