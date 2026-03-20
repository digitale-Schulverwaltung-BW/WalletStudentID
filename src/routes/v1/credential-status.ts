import type { FastifyInstance } from 'fastify';
import { eq, and } from 'drizzle-orm';
import { tenantCredentials } from '../../db/schema.js';
import { tenantAuth } from '../../plugins/tenant-auth.js';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface AppleCredentialMeta {
  passTypeId: string;
  expiresAt: string | Date;
  cert_alerts_sent?: number[];
  [key: string]: unknown;
}

// ---------------------------------------------------------------------------
// Route plugin
// ---------------------------------------------------------------------------

async function credentialStatus(fastify: FastifyInstance): Promise<void> {
  // Register tenantAuth so all routes in this plugin scope require a valid tenant API key
  await fastify.register(tenantAuth);

  fastify.get('/v1/credentials/status', {
    schema: {
      tags: ['Credentials'],
      security: [{ tenantApiKey: [] }],
      response: {
        200: {
          type: 'object',
          properties: {
            credentials: { type: 'array', items: { $ref: 'CredentialStatusResponse#' } },
          },
          required: ['credentials'],
        },
        401: { $ref: 'ErrorResponse#' },
      },
    },
  }, async (request, reply) => {
    const tenantId = request.tenantId as string;

    // Query active Apple credentials for this tenant only
    const rows = await fastify.db
      .select({
        id: tenantCredentials.id,
        status: tenantCredentials.status,
        metadata: tenantCredentials.metadata,
      })
      .from(tenantCredentials)
      .where(
        and(
          eq(tenantCredentials.tenantId, tenantId),
          eq(tenantCredentials.platform, 'apple'),
          eq(tenantCredentials.status, 'active'),
        ),
      );

    const now = Date.now();

    const credentials = rows.map((row) => {
      const meta = row.metadata as AppleCredentialMeta;
      const expiresAt = new Date(meta.expiresAt as string);
      const daysRemaining = Math.ceil((expiresAt.getTime() - now) / (1000 * 60 * 60 * 24));

      return {
        id: row.id,
        passTypeId: meta.passTypeId,
        status: row.status,
        expiresAt: expiresAt.toISOString(),
        daysRemaining,
        alertsSent: meta.cert_alerts_sent ?? [],
      };
    });

    return reply.send({ credentials });
  });
}

export const credentialStatusPlugin = credentialStatus;
