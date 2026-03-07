import type { FastifyInstance } from 'fastify';
import { eq, and, inArray } from 'drizzle-orm';
import { deviceRegistrations, passes } from '../../../db/schema.js';

async function changedPassesRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.get<{
    Params: { deviceLibraryId: string; passTypeId: string };
    Querystring: { passesUpdatedSince?: string };
  }>(
    '/apple-wallet/v1/devices/:deviceLibraryId/registrations/:passTypeId',
    {
      schema: {
        tags: ['Apple Wallet Callbacks'],
        params: {
          type: 'object',
          required: ['deviceLibraryId', 'passTypeId'],
          properties: {
            deviceLibraryId: { type: 'string' },
            passTypeId: { type: 'string' },
          },
        },
        querystring: {
          type: 'object',
          properties: { passesUpdatedSince: { type: 'string' } },
        },
      },
    },
    async (request, reply) => {
      const { deviceLibraryId, passTypeId } = request.params;
      const { passesUpdatedSince } = request.query;

      const registrations = await fastify.db
        .select({ passId: deviceRegistrations.passId })
        .from(deviceRegistrations)
        .where(
          and(
            eq(deviceRegistrations.deviceLibraryIdentifier, deviceLibraryId),
            eq(deviceRegistrations.passTypeIdentifier, passTypeId),
          ),
        );

      if (registrations.length === 0) return reply.code(204).send();

      const passIds = registrations.map((r) => r.passId);

      let passRows = await fastify.db
        .select({ id: passes.id, updatedAt: passes.updatedAt })
        .from(passes)
        .where(inArray(passes.id, passIds));

      if (passesUpdatedSince) {
        const sinceDate = new Date(passesUpdatedSince);
        if (!isNaN(sinceDate.getTime())) {
          passRows = passRows.filter((p) => p.updatedAt > sinceDate);
        }
      }

      if (passRows.length === 0) return reply.code(204).send();

      const lastUpdated = passRows.reduce(
        (latest, p) => (p.updatedAt > latest ? p.updatedAt : latest),
        passRows[0].updatedAt,
      );

      return reply.code(200).send({
        serialNumbers: passRows.map((p) => p.id),
        lastUpdated: lastUpdated.toISOString(),
      });
    },
  );
}

export const changedPassesRoutesPlugin = changedPassesRoutes;
