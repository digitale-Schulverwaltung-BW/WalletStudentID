import { timingSafeEqual } from 'node:crypto';
import { eq, and } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { Database } from '../../../plugins/database.js';
import * as schema from '../../../db/schema.js';
import { passes, deviceRegistrations, tenantCredentials } from '../../../db/schema.js';
import type { StudentData, Pass } from '../../../db/schema.js';

// ---------------------------------------------------------------------------
// Auth helpers (shared with latest-pass.ts)
// ---------------------------------------------------------------------------

/**
 * Extract token from "ApplePass {token}" Authorization header.
 * Returns null if header is missing or malformed.
 */
export function extractApplePassToken(authHeader: string | undefined): string | null {
  if (!authHeader?.startsWith('ApplePass ')) return null;
  return authHeader.slice('ApplePass '.length).trim() || null;
}

/**
 * Look up pass by serialNumber (UUID), verify authenticationToken via timingSafeEqual,
 * and validate that the passTypeIdentifier matches the tenant's active Apple credential.
 */
export async function verifyApplePassToken(
  db: Database,
  passTypeIdentifier: string,
  serialNumber: string,
  incomingToken: string,
): Promise<Pass | null> {
  const [pass] = await db
    .select()
    .from(passes)
    .where(eq(passes.id, serialNumber))
    .limit(1);

  if (!pass) return null;

  const studentData = pass.studentData as StudentData;
  const storedToken = studentData.authToken ?? '';

  // Constant-time comparison with length guard
  const storedBuf = Buffer.from(storedToken, 'utf8');
  const incomingBuf = Buffer.from(incomingToken, 'utf8');
  if (storedBuf.length !== incomingBuf.length) return null;
  if (!timingSafeEqual(storedBuf, incomingBuf)) return null;

  // Validate passTypeIdentifier against tenant's active apple credential
  const [appleCred] = await db
    .select()
    .from(tenantCredentials)
    .where(
      and(
        eq(tenantCredentials.tenantId, pass.tenantId),
        eq(tenantCredentials.platform, 'apple'),
        eq(tenantCredentials.status, 'active'),
      ),
    )
    .limit(1);

  if (!appleCred) return null;
  const credMeta = appleCred.metadata as Record<string, unknown>;
  if (credMeta['passTypeId'] !== passTypeIdentifier) return null;

  return pass;
}

// ---------------------------------------------------------------------------
// Routes plugin
// ---------------------------------------------------------------------------

async function deviceRegistrationRoutes(fastify: FastifyInstance): Promise<void> {
  // POST /apple-wallet/v1/devices/:deviceLibraryId/registrations/:passTypeId/:serialNumber
  fastify.post<{
    Params: { deviceLibraryId: string; passTypeId: string; serialNumber: string };
    Body: { pushToken: string };
  }>(
    '/apple-wallet/v1/devices/:deviceLibraryId/registrations/:passTypeId/:serialNumber',
    {
      schema: {
        params: {
          type: 'object',
          required: ['deviceLibraryId', 'passTypeId', 'serialNumber'],
          properties: {
            deviceLibraryId: { type: 'string' },
            passTypeId: { type: 'string' },
            serialNumber: { type: 'string' },
          },
        },
        tags: ['Apple Wallet Callbacks'],
        body: {
          type: 'object',
          required: ['pushToken'],
          properties: { pushToken: { type: 'string' } },
        },
      },
    },
    async (request, reply) => {
      const { deviceLibraryId, passTypeId, serialNumber } = request.params;
      const { pushToken } = request.body;

      const token = extractApplePassToken(request.headers.authorization);
      if (!token) return reply.code(401).send();

      const pass = await verifyApplePassToken(fastify.db, passTypeId, serialNumber, token);
      if (!pass) return reply.code(401).send();

      // Check for existing registration (Apple may retry — handle idempotently)
      const [existing] = await fastify.db
        .select()
        .from(deviceRegistrations)
        .where(
          and(
            eq(deviceRegistrations.deviceLibraryIdentifier, deviceLibraryId),
            eq(deviceRegistrations.passId, pass.id),
          ),
        )
        .limit(1);

      if (existing) {
        // Update push token in case it changed (device re-enrolled)
        await fastify.db
          .update(deviceRegistrations)
          .set({ pushToken, updatedAt: new Date() })
          .where(eq(deviceRegistrations.id, existing.id));
        return reply.code(200).send();
      }

      // Soft limit: 5 devices per pass
      const DEVICE_LIMIT = 5;
      const allRegistrations = await fastify.db
        .select()
        .from(deviceRegistrations)
        .where(eq(deviceRegistrations.passId, pass.id));

      if (allRegistrations.length >= DEVICE_LIMIT) {
        fastify.log.warn({ passId: pass.id, deviceLibraryId }, 'Device registration limit reached');
        return reply.code(200).send();
      }

      await fastify.db.insert(deviceRegistrations).values({
        deviceLibraryIdentifier: deviceLibraryId,
        pushToken,
        passTypeIdentifier: passTypeId,
        passId: pass.id,
      });

      return reply.code(201).send();
    },
  );

  // DELETE /apple-wallet/v1/devices/:deviceLibraryId/registrations/:passTypeId/:serialNumber
  fastify.delete<{
    Params: { deviceLibraryId: string; passTypeId: string; serialNumber: string };
  }>(
    '/apple-wallet/v1/devices/:deviceLibraryId/registrations/:passTypeId/:serialNumber',
    {
      schema: {
        tags: ['Apple Wallet Callbacks'],
        params: {
          type: 'object',
          required: ['deviceLibraryId', 'passTypeId', 'serialNumber'],
          properties: {
            deviceLibraryId: { type: 'string' },
            passTypeId: { type: 'string' },
            serialNumber: { type: 'string' },
          },
        },
      },
    },
    async (request, reply) => {
      const { deviceLibraryId, passTypeId, serialNumber } = request.params;

      const token = extractApplePassToken(request.headers.authorization);
      if (!token) return reply.code(401).send();

      const pass = await verifyApplePassToken(fastify.db, passTypeId, serialNumber, token);
      if (!pass) return reply.code(401).send();

      await fastify.db
        .delete(deviceRegistrations)
        .where(
          and(
            eq(deviceRegistrations.deviceLibraryIdentifier, deviceLibraryId),
            eq(deviceRegistrations.passId, pass.id),
          ),
        );

      // Apple spec: 200 even if no registration existed (idempotent)
      return reply.code(200).send();
    },
  );
}

export const deviceRegistrationRoutesPlugin = deviceRegistrationRoutes;
