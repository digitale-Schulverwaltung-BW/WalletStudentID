import fp from 'fastify-plugin';
import cron from 'node-cron';
import type { FastifyInstance } from 'fastify';
import { lt, sql } from 'drizzle-orm';
import { bulkJobs } from '../db/schema.js';

async function bulkCleanup(fastify: FastifyInstance): Promise<void> {
  // Run daily at 4:00 AM — delete bulk_jobs older than 24 hours
  const task = cron.schedule('0 4 * * *', async () => {
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
    try {
      // Use a transaction with app.tenant_id cleared so RLS allows cross-tenant deletion
      const result = await fastify.db.transaction(async (tx) => {
        await tx.execute(sql`SELECT set_config('app.tenant_id', '', TRUE)`);
        return tx.delete(bulkJobs).where(lt(bulkJobs.createdAt, cutoff));
      });
      fastify.log.info({ rowsDeleted: result.length ?? 0 }, 'bulk_jobs cleanup complete');
    } catch (err) {
      fastify.log.error(err, 'bulk_jobs cleanup failed');
    }
  });

  fastify.log.info('bulk-cleanup cron registered (daily at 04:00, TTL 24h)');

  // Stop cron on server shutdown to prevent hanging processes
  fastify.addHook('onClose', async () => {
    task.stop();
  });
}

export const bulkCleanupPlugin = fp(bulkCleanup, {
  name: 'bulk-cleanup',
  dependencies: ['database'],
});
