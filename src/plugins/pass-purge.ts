import fp from 'fastify-plugin';
import cron from 'node-cron';
import type { FastifyInstance } from 'fastify';
import { sql } from 'drizzle-orm';

async function passPurge(fastify: FastifyInstance): Promise<void> {
  const task = cron.schedule('0 2 * * *', async () => {
    const days = fastify.config.PASS_PURGE_DAYS;

    if (days === 0) {
      fastify.log.info('pass-purge disabled (PASS_PURGE_DAYS=0)');
      return;
    }

    try {
      const result = await fastify.db.transaction(async (tx) => {
        await tx.execute(sql`SELECT set_config('app.tenant_id', '', TRUE)`);
        return tx.execute(sql`
          DELETE FROM passes
          WHERE status IN ('expired', 'voided')
            AND updated_at <= NOW() - MAKE_INTERVAL(days => ${days})
        `);
      });

      const count = Array.isArray(result) ? result.length : 0;
      fastify.log.info({ count }, 'pass-purge complete');
    } catch (err) {
      fastify.log.error(err, 'pass-purge failed');
    }
  });

  fastify.log.info(
    `pass-purge cron registered (daily at 02:00, TTL ${fastify.config.PASS_PURGE_DAYS}d)`,
  );

  fastify.addHook('onClose', async () => {
    task.stop();
  });
}

export const passPurgePlugin = fp(passPurge, {
  name: 'pass-purge',
  dependencies: ['database', '@fastify/env'],
});
