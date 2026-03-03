import type { FastifyInstance } from 'fastify';
import fp from 'fastify-plugin';
import multipart from '@fastify/multipart';
import {
  uploadAppleCredential,
  uploadGoogleCredential,
  getCredentialStatus,
  activatePendingCredential,
} from '../../services/credential.service.js';

// File size limit: 10 MB (p12 certificates are typically <100 KB)
const FILE_SIZE_LIMIT = 10 * 1024 * 1024;

async function credentialRoutes(fastify: FastifyInstance): Promise<void> {
  // Register multipart support for this plugin scope
  await fastify.register(multipart, {
    limits: {
      fileSize: FILE_SIZE_LIMIT,
      files: 1,
    },
  });

  // ---------------------------------------------------------------------------
  // POST /v1/tenants/:tenantId/credentials/apple
  // Upload Apple .p12 credential via multipart form data
  // ---------------------------------------------------------------------------
  fastify.post<{
    Params: { tenantId: string };
  }>(
    '/tenants/:tenantId/credentials/apple',
    {
      schema: {
        params: {
          type: 'object',
          required: ['tenantId'],
          properties: {
            tenantId: { type: 'string', format: 'uuid' },
          },
        },
      },
    },
    async (request, reply) => {
      const { tenantId } = request.params;

      // Parse multipart form -- file field and passphrase text field
      let p12Buffer: Buffer | null = null;
      let passphrase: string | null = null;

      const parts = request.parts();

      for await (const part of parts) {
        if (part.type === 'file' && part.fieldname === 'file') {
          const chunks: Buffer[] = [];
          for await (const chunk of part.file) {
            chunks.push(chunk);
          }
          p12Buffer = Buffer.concat(chunks);
        } else if (part.type === 'field' && part.fieldname === 'passphrase') {
          passphrase = part.value as string;
        }
      }

      if (!p12Buffer || p12Buffer.length === 0) {
        return reply.code(400).send({
          error: {
            code: 'MISSING_FILE',
            message: 'A .p12 certificate file is required (multipart field: "file")',
          },
        });
      }

      if (!passphrase) {
        return reply.code(400).send({
          error: {
            code: 'MISSING_PASSPHRASE',
            message: 'The .p12 passphrase is required (multipart field: "passphrase")',
          },
        });
      }

      const credential = await uploadAppleCredential(
        fastify.db,
        tenantId,
        p12Buffer,
        passphrase,
      );

      return reply.code(201).send(credential);
    },
  );

  // ---------------------------------------------------------------------------
  // POST /v1/tenants/:tenantId/credentials/google
  // Upload Google service account JSON
  // ---------------------------------------------------------------------------
  fastify.post<{
    Params: { tenantId: string };
    Body: { credentials: Record<string, unknown> };
  }>(
    '/tenants/:tenantId/credentials/google',
    {
      schema: {
        params: {
          type: 'object',
          required: ['tenantId'],
          properties: {
            tenantId: { type: 'string', format: 'uuid' },
          },
        },
        body: {
          type: 'object',
          required: ['credentials'],
          additionalProperties: false,
          properties: {
            credentials: {
              type: 'object',
              description: 'Google service account JSON object',
            },
          },
        },
      },
    },
    async (request, reply) => {
      const { tenantId } = request.params;
      const { credentials } = request.body;

      const credential = await uploadGoogleCredential(
        fastify.db,
        tenantId,
        JSON.stringify(credentials),
      );

      return reply.code(201).send(credential);
    },
  );

  // ---------------------------------------------------------------------------
  // GET /v1/tenants/:tenantId/credentials
  // List credential status for all platforms (metadata only)
  // ---------------------------------------------------------------------------
  fastify.get<{
    Params: { tenantId: string };
  }>(
    '/tenants/:tenantId/credentials',
    {
      schema: {
        params: {
          type: 'object',
          required: ['tenantId'],
          properties: {
            tenantId: { type: 'string', format: 'uuid' },
          },
        },
      },
    },
    async (request, reply) => {
      const { tenantId } = request.params;
      const status = await getCredentialStatus(fastify.db, tenantId);
      return reply.code(200).send(status);
    },
  );

  // ---------------------------------------------------------------------------
  // POST /v1/tenants/:tenantId/credentials/:credentialId/activate
  // Activate a pending credential (promotes current active to previous)
  // ---------------------------------------------------------------------------
  fastify.post<{
    Params: { tenantId: string; credentialId: string };
  }>(
    '/tenants/:tenantId/credentials/:credentialId/activate',
    {
      schema: {
        params: {
          type: 'object',
          required: ['tenantId', 'credentialId'],
          properties: {
            tenantId: { type: 'string', format: 'uuid' },
            credentialId: { type: 'string', format: 'uuid' },
          },
        },
      },
    },
    async (request, reply) => {
      const { tenantId, credentialId } = request.params;

      const credential = await activatePendingCredential(
        fastify.db,
        tenantId,
        credentialId,
      );

      return reply.code(200).send(credential);
    },
  );
}

export const credentialRoutesPlugin = fp(credentialRoutes, {
  name: 'credential-routes',
  dependencies: ['database'],
});
