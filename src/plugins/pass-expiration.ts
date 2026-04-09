import fp from 'fastify-plugin';
import cron from 'node-cron';
import type { FastifyInstance } from 'fastify';
import { sql } from 'drizzle-orm';

async function passExpiration(fastify: FastifyInstance): Promise<void> {
  const task = cron.schedule('0 1 * * *', async () => {
    try {
      const expired = await fastify.db.transaction(async (tx) => {
        await tx.execute(sql`SELECT set_config('app.tenant_id', '', TRUE)`);
        const rows = await tx.execute(sql`
          UPDATE passes
          SET status = 'expired', updated_at = NOW()
          WHERE status = 'active'
            AND (student_data->>'valid_until')::timestamptz <= NOW()
          RETURNING id, google_object_id
        `);
        return rows as Array<{ id: string; google_object_id: string | null }>;
      });

      fastify.log.info({ count: expired.length }, 'pass-expiration complete');

      const googleItems = expired
        .filter((row) => row.google_object_id != null)
        .map((row) => ({ passId: row.id, googleObjectId: row.google_object_id! }));

      if (googleItems.length > 0) {
        await fastify.queue.send('expire-google-passes', { items: googleItems });
      }
    } catch (err) {
      fastify.log.error(err, 'pass-expiration failed');
    }
  });

  fastify.addHook('onClose', async () => {
    task.stop();
  });
}

export const passExpirationPlugin = fp(passExpiration, {
  name: 'pass-expiration',
  dependencies: ['database', 'queue'],
});
