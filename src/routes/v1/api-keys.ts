import type { FastifyInstance } from 'fastify';
import { createApiKey, listApiKeys, revokeApiKey } from '../../services/api-key.service.js';
import { getTenant } from '../../services/tenant.service.js';

async function apiKeyRoutes(fastify: FastifyInstance): Promise<void> {
  // POST /v1/tenants/:tenantId/api-keys -- Create API key
  fastify.post(
    '/tenants/:tenantId/api-keys',
    {
      schema: {
        tags: ['API Keys'],
        security: [{ platformAdminKey: [] }],
        response: {
          201: { $ref: 'V1ApiKeyCreatedResponse#' },
          400: { $ref: 'ErrorResponse#' },
          401: { $ref: 'ErrorResponse#' },
          404: { $ref: 'ErrorResponse#' },
        },
        params: {
          type: 'object',
          required: ['tenantId'],
          additionalProperties: false,
          properties: {
            tenantId: { type: 'string', format: 'uuid' },
          },
        },
        body: {
          type: 'object',
          required: ['name'],
          additionalProperties: false,
          properties: {
            name: { type: 'string', minLength: 1, maxLength: 200 },
          },
        },
      },
    },
    async (request, reply) => {
      const { tenantId } = request.params as { tenantId: string };
      const { name } = request.body as { name: string };

      // Verify tenant exists (throws NotFoundError if not)
      await getTenant(fastify.db, tenantId);

      const result = await createApiKey(fastify.db, tenantId, name);

      return reply.code(201).send({
        id: result.id,
        tenantId: result.tenantId,
        name: result.name,
        keyPrefix: result.keyPrefix,
        key: result.rawKey, // shown exactly once -- never retrievable again
        createdAt: result.createdAt,
      });
    },
  );

  // GET /v1/tenants/:tenantId/api-keys -- List API keys
  fastify.get(
    '/tenants/:tenantId/api-keys',
    {
      schema: {
        tags: ['API Keys'],
        security: [{ platformAdminKey: [] }],
        response: {
          200: {
            type: 'object',
            properties: {
              apiKeys: { type: 'array', items: { $ref: 'ApiKeyResponse#' } },
            },
            required: ['apiKeys'],
          },
          401: { $ref: 'ErrorResponse#' },
        },
        params: {
          type: 'object',
          required: ['tenantId'],
          additionalProperties: false,
          properties: {
            tenantId: { type: 'string', format: 'uuid' },
          },
        },
      },
    },
    async (request, reply) => {
      const { tenantId } = request.params as { tenantId: string };

      const keys = await listApiKeys(fastify.db, tenantId);

      return reply.code(200).send({ apiKeys: keys });
    },
  );

  // DELETE /v1/tenants/:tenantId/api-keys/:keyId -- Revoke API key
  fastify.delete(
    '/tenants/:tenantId/api-keys/:keyId',
    {
      schema: {
        tags: ['API Keys'],
        security: [{ platformAdminKey: [] }],
        response: {
          200: { $ref: 'RevokedApiKeyResponse#' },
          401: { $ref: 'ErrorResponse#' },
          404: { $ref: 'ErrorResponse#' },
        },
        params: {
          type: 'object',
          required: ['tenantId', 'keyId'],
          additionalProperties: false,
          properties: {
            tenantId: { type: 'string', format: 'uuid' },
            keyId: { type: 'string', format: 'uuid' },
          },
        },
      },
    },
    async (request, reply) => {
      const { tenantId, keyId } = request.params as {
        tenantId: string;
        keyId: string;
      };

      const revoked = await revokeApiKey(fastify.db, tenantId, keyId);

      return reply.code(200).send(revoked);
    },
  );
}

export const apiKeyRoutesPlugin = apiKeyRoutes;
