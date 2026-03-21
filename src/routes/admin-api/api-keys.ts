import type { FastifyInstance } from 'fastify';
import {
  listApiKeys,
  createApiKey,
  revokeApiKey,
} from '../../services/api-key.service.js';

async function adminApiApiKeysPlugin(fastify: FastifyInstance): Promise<void> {
  // Platform admin only
  fastify.addHook('onRequest', async (request, reply) => {
    if (request.adminSession?.role !== 'platform_admin') {
      return reply.code(403).send({ error: { code: 'FORBIDDEN', message: 'Platform admin required' } });
    }
  });

  // ---------------------------------------------------------------------------
  // GET /tenants/:tenantId/api-keys
  // Returns masked key list (keyPrefix + keyLast4, never rawKey)
  // ---------------------------------------------------------------------------
  fastify.get<{ Params: { tenantId: string } }>(
    '/tenants/:tenantId/api-keys',
    {
      schema: {
        response: {
          200: {
            type: 'object',
            properties: {
              keys: { type: 'array', items: { $ref: 'ApiKeyResponse#' } },
            },
            required: ['keys'],
          },
          403: { $ref: 'ErrorResponse#' },
        },
      },
    },
    async (request, reply) => {
      const { tenantId } = request.params;
      const keys = await listApiKeys(fastify.db, tenantId);
      return reply.code(200).send({ keys });
    },
  );

  // ---------------------------------------------------------------------------
  // POST /tenants/:tenantId/api-keys
  // Creates a new API key. rawKey is returned once only — caller must relay it.
  // ---------------------------------------------------------------------------
  fastify.post<{
    Params: { tenantId: string };
    Body: { name?: string } | undefined;
  }>(
    '/tenants/:tenantId/api-keys',
    {
      schema: {
        response: {
          201: { $ref: 'AdminApiKeyCreatedResponse#' },
          403: { $ref: 'ErrorResponse#' },
        },
      },
    },
    async (request, reply) => {
      const { tenantId } = request.params;
      const name = (request.body as { name?: string } | undefined)?.name ?? 'API Key';
      const result = await createApiKey(fastify.db, tenantId, name);
      return reply.code(201).send({
        key: {
          id: result.id,
          rawKey: result.rawKey,
          keyPrefix: result.keyPrefix,
          keyLast4: result.keyLast4,
        },
      });
    },
  );

  // ---------------------------------------------------------------------------
  // DELETE /tenants/:tenantId/api-keys/:keyId
  // Revokes the specified API key.
  // ---------------------------------------------------------------------------
  fastify.delete<{ Params: { tenantId: string; keyId: string } }>(
    '/tenants/:tenantId/api-keys/:keyId',
    {
      schema: {
        response: {
          204: { type: 'null', description: 'No content' },
          403: { $ref: 'ErrorResponse#' },
          404: { $ref: 'ErrorResponse#' },
        },
      },
    },
    async (request, reply) => {
      const { tenantId, keyId } = request.params;
      await revokeApiKey(fastify.db, tenantId, keyId);
      return reply.code(204).send();
    },
  );
}

export const adminApiApiKeysRoutes = adminApiApiKeysPlugin;
