import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import fp from 'fastify-plugin';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { sql } from 'drizzle-orm';
import * as schema from '../db/schema.js';

export type Database = ReturnType<typeof drizzle<typeof schema>>;

declare module 'fastify' {
  interface FastifyInstance {
    db: Database;
    sql: postgres.Sql;
  }
}

async function database(fastify: FastifyInstance): Promise<void> {
  const databaseUrl = fastify.config.DATABASE_URL;

  const client = postgres(databaseUrl, {
    max: 10,
    idle_timeout: 30,
    connect_timeout: 10,
  });

  const db = drizzle(client, { schema });

  // Run pending migrations on startup (idempotent — skips already-applied ones)
  const migrationsDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '..', 'db', 'migrations',
  );
  await migrate(db, { migrationsFolder: migrationsDir });
  fastify.log.info('Database migrations applied');

  fastify.decorate('db', db);
  fastify.decorate('sql', client);

  fastify.addHook('onClose', async () => {
    await client.end();
    fastify.log.info('Database connection pool closed');
  });

  fastify.log.info('Database plugin registered');
}

export const databasePlugin = fp(database, {
  name: 'database',
  dependencies: ['@fastify/env'],
});

/**
 * Execute a database operation within a tenant-scoped transaction.
 * Sets app.tenant_id via set_config for the duration of the transaction,
 * which activates RLS policies on api_keys and tenant_credentials tables.
 *
 * @param db - Drizzle database instance
 * @param tenantId - UUID of the tenant to scope the query to
 * @param callback - Async function receiving the transaction instance
 */
export async function withTenant<T>(
  db: Database,
  tenantId: string,
  callback: (tx: Parameters<Parameters<Database['transaction']>[0]>[0]) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    // Set tenant context for this transaction only (TRUE = is_local)
    await tx.execute(
      sql`SELECT set_config('app.tenant_id', ${tenantId}, TRUE)`,
    );
    return callback(tx);
  });
}
