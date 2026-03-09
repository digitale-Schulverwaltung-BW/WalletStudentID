import fp from 'fastify-plugin';
import cron from 'node-cron';
import type { FastifyInstance } from 'fastify';
import { checkCertificates } from '../services/cert-alert.service.js';

async function certCheck(fastify: FastifyInstance): Promise<void> {
  // Daily at 05:00 AM — offset from log-cleanup (03:00) and bulk-cleanup (04:00)
  // Single-instance constraint: cron runs on every app instance; pg-boss advisory lock deferred to v1.2
  const task = cron.schedule('0 5 * * *', async () => {
    try {
      await checkCertificates(fastify);
    } catch (err) {
      fastify.log.error(err, 'cert-check cron failed');
    }
  });

  fastify.addHook('onClose', async () => {
    task.stop();
  });
}

export const certCheckPlugin = fp(certCheck, {
  name: 'cert-check',
  dependencies: ['database'],
});
