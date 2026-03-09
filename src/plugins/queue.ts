import fp from 'fastify-plugin';
import { PgBoss } from 'pg-boss';
import type { FastifyInstance } from 'fastify';

declare module 'fastify' {
  interface FastifyInstance {
    queue: PgBoss;
  }
}

async function queuePluginFn(fastify: FastifyInstance): Promise<void> {
  const boss = new PgBoss({
    connectionString: fastify.config.DATABASE_URL,
    // pg-boss creates its own 'pgboss' schema; app_user must have CREATE ON DATABASE
    // or pg-boss schema must be pre-created. See open question in RESEARCH.md.
  });

  await boss.start();
  fastify.log.info('pg-boss queue started');

  fastify.decorate('queue', boss);

  fastify.addHook('onClose', async () => {
    await boss.stop();
    fastify.log.info('pg-boss queue stopped');
  });
}

export const queuePlugin = fp(queuePluginFn, {
  name: 'queue',
  dependencies: ['database', '@fastify/env'],
});
