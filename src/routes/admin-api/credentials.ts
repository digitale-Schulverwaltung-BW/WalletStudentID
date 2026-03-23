import type { FastifyInstance } from 'fastify';
import multipart from '@fastify/multipart';
import { eq } from 'drizzle-orm';
import {
  uploadAppleCredential,
  uploadGoogleCredential,
  uploadApnsCredential,
  activatePendingCredential,
  deactivateCredential,
} from '../../services/credential.service.js';
import { tenantCredentials } from '../../db/schema.js';

const FILE_SIZE_LIMIT = 10 * 1024 * 1024; // 10 MB

async function adminApiCredentialsPlugin(fastify: FastifyInstance): Promise<void> {
  // Platform admin only
  fastify.addHook('onRequest', async (request, reply) => {
    if (request.adminSession?.role !== 'platform_admin') {
      return reply.code(403).send({ error: { code: 'FORBIDDEN', message: 'Platform admin required' } });
    }
  });

  // Register multipart for this plugin scope only (not global)
  await fastify.register(multipart, {
    limits: {
      fileSize: FILE_SIZE_LIMIT,
      files: 1,
    },
  });

  // ---------------------------------------------------------------------------
  // GET /tenants/:tenantId/credentials
  // Returns all credentials for a tenant (no encrypted fields).
  // ---------------------------------------------------------------------------
  fastify.get<{ Params: { tenantId: string } }>(
    '/tenants/:tenantId/credentials',
    {
      schema: {
        response: {
          200: {
            type: 'object',
            properties: {
              credentials: { type: 'array', items: { $ref: 'CredentialResponse#' } },
            },
            required: ['credentials'],
          },
          403: { $ref: 'ErrorResponse#' },
        },
      },
    },
    async (request, reply) => {
      const { tenantId } = request.params;
      const rows = await fastify.db
        .select({
          id: tenantCredentials.id,
          platform: tenantCredentials.platform,
          status: tenantCredentials.status,
          metadata: tenantCredentials.metadata,
          createdAt: tenantCredentials.createdAt,
          updatedAt: tenantCredentials.updatedAt,
        })
        .from(tenantCredentials)
        .where(eq(tenantCredentials.tenantId, tenantId));
      return reply.code(200).send({ credentials: rows });
    },
  );

  // ---------------------------------------------------------------------------
  // POST /tenants/:tenantId/credentials
  // Upload a credential via multipart/form-data.
  // Fields: platform ('apple'|'google'|'apple-apns'), file (binary), passphrase (apple only), keyId+teamId (apple-apns only)
  // ---------------------------------------------------------------------------
  fastify.post<{ Params: { tenantId: string } }>(
    '/tenants/:tenantId/credentials',
    {
      schema: {
        response: {
          201: {
            type: 'object',
            properties: {
              credential: { $ref: 'CredentialResponse#' },
            },
            required: ['credential'],
          },
          400: { $ref: 'ErrorResponse#' },
          403: { $ref: 'ErrorResponse#' },
        },
      },
    },
    async (request, reply) => {
      const { tenantId } = request.params;

      let platform: string | null = null;
      let passphrase: string | null = null;
      let keyId: string | null = null;
      let teamId: string | null = null;
      let fileBuffer: Buffer | null = null;

      const parts = request.parts();
      for await (const part of parts) {
        if (part.type === 'file' && part.fieldname === 'file') {
          const chunks: Buffer[] = [];
          for await (const chunk of part.file) chunks.push(chunk);
          fileBuffer = Buffer.concat(chunks);
        } else if (part.type === 'field') {
          if (part.fieldname === 'platform') platform = part.value as string;
          if (part.fieldname === 'passphrase') passphrase = part.value as string;
          if (part.fieldname === 'keyId') keyId = part.value as string;
          if (part.fieldname === 'teamId') teamId = part.value as string;
        }
      }

      if (!platform) {
        return reply.code(400).send({
          error: { code: 'MISSING_PLATFORM', message: 'platform field is required (apple|google|apple-apns)' },
        });
      }

      if (platform !== 'apple' && platform !== 'google' && platform !== 'apple-apns') {
        return reply.code(400).send({
          error: { code: 'UNKNOWN_PLATFORM', message: 'platform must be "apple", "google", or "apple-apns"' },
        });
      }

      if (!fileBuffer || fileBuffer.length === 0) {
        return reply.code(400).send({
          error: { code: 'MISSING_FILE', message: 'file field is required' },
        });
      }

      if (platform === 'apple') {
        if (!passphrase) {
          return reply.code(400).send({
            error: { code: 'MISSING_PASSPHRASE', message: 'passphrase is required for Apple credentials' },
          });
        }
        const credential = await uploadAppleCredential(fastify.db, tenantId, fileBuffer, passphrase);
        return reply.code(201).send({ credential });
      }

      if (platform === 'apple-apns') {
        if (!keyId || keyId.length !== 10) {
          return reply.code(400).send({
            error: { code: 'INVALID_KEY_ID', message: 'keyId must be a 10-character string' },
          });
        }
        if (!teamId || teamId.length !== 10) {
          return reply.code(400).send({
            error: { code: 'INVALID_TEAM_ID', message: 'teamId must be a 10-character string' },
          });
        }
        const credential = await uploadApnsCredential(fastify.db, tenantId, fileBuffer, keyId, teamId);
        return reply.code(201).send({ credential });
      }

      // google
      const credential = await uploadGoogleCredential(fastify.db, tenantId, fileBuffer.toString('utf-8'));
      return reply.code(201).send({ credential });
    },
  );

  // ---------------------------------------------------------------------------
  // PATCH /tenants/:tenantId/credentials/:credentialId
  // Toggle credential status. Body: { action: 'activate' | 'deactivate' }
  // ---------------------------------------------------------------------------
  fastify.patch<{
    Params: { tenantId: string; credentialId: string };
    Body: { action: string };
  }>(
    '/tenants/:tenantId/credentials/:credentialId',
    {
      schema: {
        body: {
          type: 'object',
          required: ['action'],
          properties: {
            action: { type: 'string', enum: ['activate', 'deactivate'] },
          },
          additionalProperties: false,
        },
        response: {
          200: {
            type: 'object',
            properties: {
              credential: { $ref: 'CredentialResponse#' },
            },
            required: ['credential'],
          },
          400: { $ref: 'ErrorResponse#' },
          403: { $ref: 'ErrorResponse#' },
        },
      },
    },
    async (request, reply) => {
      const { tenantId, credentialId } = request.params;
      const { action } = request.body;

      if (action === 'activate') {
        const credential = await activatePendingCredential(fastify.db, tenantId, credentialId);
        return reply.code(200).send({ credential });
      }

      // deactivate
      const credential = await deactivateCredential(fastify.db, tenantId, credentialId);
      return reply.code(200).send({ credential });
    },
  );
}

export const adminApiCredentialsRoutes = adminApiCredentialsPlugin;
