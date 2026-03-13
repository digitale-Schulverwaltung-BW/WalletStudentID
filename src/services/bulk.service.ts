import { sql } from 'drizzle-orm';
import { bulkJobs } from '../db/schema.js';
import type { BulkJobOperation } from '../db/schema.js';
import { withTenant } from '../plugins/database.js';
import type { Database } from '../plugins/database.js';
import { AppError } from '../lib/errors.js';

// ---------------------------------------------------------------------------
// Item result types
// ---------------------------------------------------------------------------

export interface SucceededCreateItem {
  index: number;
  external_id?: string;
  status: 'succeeded';
  passId: string;
  appleDownloadUrl: string | null;
  googleSaveUrl: string | null;
}

export interface SucceededUpdateItem {
  index: number;
  status: 'succeeded';
  passId: string;
}

export interface FailedItem {
  index: number;
  external_id?: string;
  status: 'failed';
  error: { code: string; message: string };
  retryable: boolean;
}

export type AnySucceededItem = SucceededCreateItem | SucceededUpdateItem;

// ---------------------------------------------------------------------------
// createBulkJob — create a bulk_jobs row with the provided job UUID
// ---------------------------------------------------------------------------

export async function createBulkJob(
  db: Database,
  jobId: string,
  tenantId: string,
  operation: BulkJobOperation,
  itemCount: number,
  initialItems: unknown[],
): Promise<void> {
  const pendingItems = initialItems.map((_, i) => ({ index: i, status: 'pending' }));

  await withTenant(db, tenantId, async (tx) => {
    await tx.insert(bulkJobs).values({
      id: jobId,
      tenantId,
      operation,
      status: 'queued',
      items: pendingItems,
      total: itemCount,
      succeeded: 0,
      failed: 0,
      pending: itemCount,
    });
  });
}

// ---------------------------------------------------------------------------
// insertBulkJob — alias for createBulkJob (backwards compatibility)
// ---------------------------------------------------------------------------

export async function insertBulkJob(
  db: Database,
  tenantId: string,
  operation: BulkJobOperation,
  itemCount: number,
  initialItems: unknown[],
): Promise<string> {
  const { randomUUID } = await import('node:crypto');
  const jobId = randomUUID();
  await createBulkJob(db, jobId, tenantId, operation, itemCount, initialItems);
  return jobId;
}

// ---------------------------------------------------------------------------
// updateJobItem — atomically update one item in the JSONB array
// ---------------------------------------------------------------------------

export async function updateJobItem(
  db: Database,
  jobId: string,
  index: number,
  result: SucceededCreateItem | SucceededUpdateItem | FailedItem,
): Promise<void> {
  const isSuccess = result.status === 'succeeded';

  await db.execute(sql`
    UPDATE bulk_jobs
    SET
      items = jsonb_set(items, ${`{${index}}`}, ${JSON.stringify(result)}::jsonb),
      ${isSuccess ? sql`succeeded = succeeded + 1,` : sql`failed = failed + 1,`}
      pending = pending - 1,
      updated_at = NOW()
    WHERE id = ${jobId}
  `);
}

// ---------------------------------------------------------------------------
// finalizeJob — mark a job as completed
// ---------------------------------------------------------------------------

export async function finalizeJob(
  db: Database,
  jobId: string,
): Promise<void> {
  await db.execute(sql`
    UPDATE bulk_jobs
    SET status = 'completed', updated_at = NOW()
    WHERE id = ${jobId}
  `);
}

// ---------------------------------------------------------------------------
// extractItemError — normalize any thrown value to { code, message }
// ---------------------------------------------------------------------------

export function extractItemError(err: unknown): { code: string; message: string } {
  if (err instanceof AppError) {
    return { code: err.code, message: err.message };
  }
  // Sanitize DB/internal errors — don't leak SQL, params, or stack traces
  if (err instanceof Error) {
    // DrizzleQueryError wraps a postgres error — prefer the cause message
    const cause = (err as Error & { cause?: unknown }).cause;
    if (cause instanceof Error) {
      return { code: 'INTERNAL_ERROR', message: cause.message };
    }
    // Strip everything after the first newline (SQL dump follows)
    return { code: 'INTERNAL_ERROR', message: err.message.split('\n')[0] };
  }
  return { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' };
}

// ---------------------------------------------------------------------------
// isRetryable — true for transient infrastructure errors only
// ---------------------------------------------------------------------------

const RETRYABLE_CODES = new Set([
  'APPLE_SIGNING_TIMEOUT',
  'APPLE_SIGNING_FAILED',
  'GOOGLE_WALLET_ERROR',
]);

export function isRetryable(err: unknown): boolean {
  if (err instanceof AppError) {
    return RETRYABLE_CODES.has(err.code);
  }
  return false;
}
