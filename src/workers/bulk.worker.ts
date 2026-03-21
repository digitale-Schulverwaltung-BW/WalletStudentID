import pLimit from 'p-limit';
import { sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { createPass, updatePass, voidPass } from '../services/pass.service.js';
import {
  updateJobItem,
  finalizeJob,
  extractItemError,
  isRetryable,
} from '../services/bulk.service.js';
import type { Database } from '../plugins/database.js';

// ---------------------------------------------------------------------------
// Shared result types used by processBulkCreate
// ---------------------------------------------------------------------------

interface SucceededItemResult {
  externalId: string;
  status: 'succeeded';
  passId: string;
  appleDownloadUrl: string | null;
  googleSaveUrl: string | null;
}

interface FailedItemResult {
  externalId: string;
  status: 'failed';
  error: {
    code: string;
    message: string;
    retryable: boolean;
  };
}

export type ItemResult = SucceededItemResult | FailedItemResult;

// ---------------------------------------------------------------------------
// BulkJobPayload — shape of data sent to pg-boss queue
// ---------------------------------------------------------------------------

interface BulkCreatePayload {
  jobId: string;
  tenantId: string;
  themeId?: string;
  items: Array<{
    external_id?: string;
    student?: Record<string, unknown>;
    // Flat student fields (convenience / test scaffold compatibility)
    first_name?: string;
    last_name?: string;
    student_shortcode?: string;
    short_id?: string;
    birthdate?: string;
    valid_from?: string;
    valid_until?: string;
    school_name?: string;
    school_url?: string;
    verification_url?: string;
    [key: string]: unknown;
  }>;
}

// ---------------------------------------------------------------------------
// processBulkCreate — pure fan-out function (testable without pg-boss)
//
// Fans out createPass calls for each item with p-limit(5) concurrency.
// Returns ItemResult[] for all items (succeeded or failed).
// Does NOT write to DB — the pg-boss worker handler manages DB lifecycle.
// ---------------------------------------------------------------------------

export async function processBulkCreate(
  // db is accepted for signature compatibility with future use; not used directly here
  _db: unknown,
  payload: Pick<BulkCreatePayload, 'jobId' | 'tenantId' | 'items'> & { themeId?: string },
  fastify?: FastifyInstance,
): Promise<ItemResult[]> {
  const { tenantId, themeId, items } = payload;
  const limit = pLimit(5);

  const results: ItemResult[] = new Array(items.length);

  await Promise.all(
    items.map((item, index) =>
      limit(async () => {
        try {
          const studentData = item.student ?? {
            first_name:        item['first_name'] ?? '',
            last_name:         item['last_name'] ?? '',
            student_shortcode: item['student_shortcode'] ?? '',
            short_id:          item['short_id'] ?? '',
            birthdate:         item['birthdate'] ?? '',
            valid_from:        item['valid_from'] ?? '',
            valid_until:       item['valid_until'] ?? '',
            school_name:       item['school_name'] ?? '',
            school_url:        item['school_url'] ?? '',
            verification_url:  item['verification_url'] ?? '',
          };

          const db = fastify?.db;
          const config = fastify?.config;

          const result = await createPass(
            db as FastifyInstance['db'],
            config as FastifyInstance['config'],
            {
              themeId: themeId ?? '',
              externalId: item.external_id ?? '',
              student: studentData as Parameters<typeof createPass>[2]['student'],
            },
            tenantId,
          );

          results[index] = {
            externalId: item.external_id ?? '',
            status: 'succeeded',
            passId: result.id,
            appleDownloadUrl: result.apple_pass_url,
            googleSaveUrl: result.google_save_url,
          };
        } catch (err) {
          results[index] = {
            externalId: item.external_id ?? '',
            status: 'failed',
            error: {
              ...extractItemError(err),
              retryable: isRetryable(err),
            },
          };
        }
      }),
    ),
  );

  return results;
}

// ---------------------------------------------------------------------------
// registerBulkWorkers — registers all bulk pg-boss workers on the fastify instance
// Call this inside an onReady hook (after boss.start()) in app.ts.
// ---------------------------------------------------------------------------

export async function registerBulkWorkers(fastify: FastifyInstance): Promise<void> {
  const db = fastify.db as Database;

  // pg-boss v12 requires queues to exist before workers can subscribe.
  await fastify.queue.createQueue('bulk-pass-create');
  await fastify.queue.createQueue('bulk-pass-update');
  await fastify.queue.createQueue('bulk-pass-delete');

  // -------------------------------------------------------------------------
  // bulk-pass-create — fan out createPass per item
  // -------------------------------------------------------------------------
  await fastify.queue.work('bulk-pass-create', async (job) => {
    const payload = (job[0] as { data: BulkCreatePayload }).data;
    const { jobId } = payload;

    await (db as unknown as { execute: (q: unknown) => Promise<unknown> }).execute(
      sql`UPDATE bulk_jobs SET status = 'processing', updated_at = NOW() WHERE id = ${jobId}`,
    );

    const itemResults = await processBulkCreate(db, payload, fastify);

    // Write each item result to DB
    for (let index = 0; index < itemResults.length; index++) {
      const ir = itemResults[index];
      if (!ir) continue;

      if (ir.status === 'succeeded') {
        await updateJobItem(db, jobId, index, {
          index,
          external_id: ir.externalId,
          status: 'succeeded',
          passId: ir.passId,
          appleDownloadUrl: ir.appleDownloadUrl,
          googleSaveUrl: ir.googleSaveUrl,
        });
      } else {
        await updateJobItem(db, jobId, index, {
          index,
          external_id: ir.externalId,
          status: 'failed',
          error: { code: ir.error.code, message: ir.error.message },
          retryable: ir.error.retryable,
        });
      }
    }

    await finalizeJob(db, jobId);
  });

  // -------------------------------------------------------------------------
  // bulk-pass-update — fan out updatePass per item
  // -------------------------------------------------------------------------
  await fastify.queue.work('bulk-pass-update', async (job) => {
    const { jobId, tenantId, items } = (job[0] as { data: { jobId: string; tenantId: string; items: Array<{ id: string; student: Record<string, unknown> }> } }).data;

    await (db as unknown as { execute: (q: unknown) => Promise<unknown> }).execute(
      sql`UPDATE bulk_jobs SET status = 'processing', updated_at = NOW() WHERE id = ${jobId}`,
    );

    const limit = pLimit(5);

    await Promise.all(
      items.map((item, index) =>
        limit(async () => {
          try {
            const result = await updatePass(
              db as FastifyInstance['db'],
              item.id,
              tenantId,
              fastify.config,
              item.student as Parameters<typeof updatePass>[4],
            );

            await updateJobItem(db, jobId, index, {
              index,
              status: 'succeeded',
              passId: result.id,
            });
          } catch (err) {
            await updateJobItem(db, jobId, index, {
              index,
              status: 'failed',
              error: extractItemError(err),
              retryable: isRetryable(err),
            });
          }
        }),
      ),
    );

    await finalizeJob(db, jobId);
  });

  // -------------------------------------------------------------------------
  // bulk-pass-delete — fan out voidPass per external_id
  // -------------------------------------------------------------------------
  await fastify.queue.work('bulk-pass-delete', async (job) => {
    const { jobId, tenantId, ids } = (job[0] as { data: { jobId: string; tenantId: string; ids: string[] } }).data;

    await (db as unknown as { execute: (q: unknown) => Promise<unknown> }).execute(
      sql`UPDATE bulk_jobs SET status = 'processing', updated_at = NOW() WHERE id = ${jobId}`,
    );

    const limit = pLimit(5);

    await Promise.all(
      ids.map((id, index) =>
        limit(async () => {
          try {
            await voidPass(db as FastifyInstance['db'], id, tenantId, fastify.config);

            await updateJobItem(db, jobId, index, {
              index,
              status: 'succeeded',
              passId: id,
            });
          } catch (err) {
            await updateJobItem(db, jobId, index, {
              index,
              status: 'failed',
              error: extractItemError(err),
              retryable: isRetryable(err),
            });
          }
        }),
      ),
    );

    await finalizeJob(db, jobId);
  });
}
