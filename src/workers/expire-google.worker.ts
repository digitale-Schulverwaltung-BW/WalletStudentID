import pLimit from 'p-limit';
import { eq, and } from 'drizzle-orm';
import { JWT } from 'google-auth-library';
import type { FastifyInstance } from 'fastify';
import { walletPatch } from '../lib/signers/google.signer.js';
import { passes, tenantCredentials } from '../db/schema.js';
import { decryptFromDb } from '../lib/encryption.js';

interface ExpireGoogleItem {
  passId: string;
  googleObjectId: string;
}

interface ExpireGooglePayload {
  items: ExpireGoogleItem[];
}

type DB = FastifyInstance['db'];
type Logger = { info: (obj: unknown, msg?: string) => void; error: (obj: unknown, msg?: string) => void };

export async function processExpireGoogle(
  db: DB,
  items: ExpireGoogleItem[],
  log: Logger,
): Promise<void> {
  const limit = pLimit(5);
  const tokenCache = new Map<string, string>();

  await Promise.allSettled(
    items.map((item) =>
      limit(async () => {
        try {
          const passRows = await db
            .select({ tenantId: passes.tenantId })
            .from(passes)
            .where(eq(passes.id, item.passId))
            .limit(1);

          if (passRows.length === 0) return;
          const tenantId = passRows[0].tenantId;

          let accessToken = tokenCache.get(tenantId);
          if (!accessToken) {
            const credRows = await db
              .select()
              .from(tenantCredentials)
              .where(
                and(
                  eq(tenantCredentials.tenantId, tenantId),
                  eq(tenantCredentials.platform, 'google'),
                  eq(tenantCredentials.status, 'active'),
                ),
              )
              .limit(1);

            if (credRows.length === 0) return;

            const decrypted = decryptFromDb(credRows[0]).toString('utf8');
            const sa = JSON.parse(decrypted) as { client_email: string; private_key: string };
            const jwtClient = new JWT({
              email: sa.client_email,
              key: sa.private_key,
              scopes: ['https://www.googleapis.com/auth/wallet_object.issuer'],
            });
            await jwtClient.authorize();
            accessToken = jwtClient.credentials.access_token!;
            tokenCache.set(tenantId, accessToken);
          }

          await walletPatch(
            `/genericObject/${encodeURIComponent(item.googleObjectId)}`,
            accessToken,
            { state: 'EXPIRED' },
          );
        } catch (err) {
          log.error(err, `expire-google: failed to patch ${item.googleObjectId}`);
        }
      }),
    ),
  );
}

export async function registerExpireGoogleWorker(fastify: FastifyInstance): Promise<void> {
  await fastify.queue.createQueue('expire-google-passes');

  await fastify.queue.work('expire-google-passes', async (job) => {
    const payload = (job[0] as { data: ExpireGooglePayload }).data;
    fastify.log.info({ count: payload.items.length }, 'expire-google-passes: processing batch');
    await processExpireGoogle(fastify.db, payload.items, fastify.log);
    fastify.log.info('expire-google-passes: batch complete');
  });
}
