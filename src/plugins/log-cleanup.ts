import fp from 'fastify-plugin';
import cron from 'node-cron';
import type { FastifyInstance } from 'fastify';
import { lt } from 'drizzle-orm';
import { deviceLogs } from '../db/schema.js';

async function logCleanup(fastify: FastifyInstance): Promise<void> {
  // Run daily at 3:00 AM — delete device_logs older than 30 days
  const task = cron.schedule('0 3 * * *', async () => {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    try {
      await fastify.db
        .delete(deviceLogs)
        .where(lt(deviceLogs.createdAt, thirtyDaysAgo));
      fastify.log.info('device_logs cleanup complete');
    } catch (err) {
      fastify.log.error(err, 'device_logs cleanup failed');
    }
  });

  // Stop cron on server shutdown to prevent hanging processes
  fastify.addHook('onClose', async () => {
    task.stop();
  });
}

export const logCleanupPlugin = fp(logCleanup, {
  name: 'log-cleanup',
  dependencies: ['database'],
});
