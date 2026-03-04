import type { FastifyInstance } from 'fastify';
import fp from 'fastify-plugin';
import { tenantAuth } from '../../plugins/tenant-auth.js';
import { createPass, getPass } from '../../services/pass.service.js';
import type { CreatePassInput } from '../../services/pass.service.js';

// ---------------------------------------------------------------------------
// JSON Schema constants
// ---------------------------------------------------------------------------

const createPassSchema = {
  body: {
    type: 'object',
    required: ['theme_id', 'external_id', 'student'],
    properties: {
      theme_id:    { type: 'string', format: 'uuid' },
      external_id: { type: 'string', minLength: 1, maxLength: 255 },
      student: {
        type: 'object',
        required: [
          'first_name', 'last_name', 'student_shortcode', 'birthdate',
          'valid_from', 'valid_until', 'school_name', 'school_url', 'verification_url',
        ],
        properties: {
          first_name:        { type: 'string', minLength: 1 },
          last_name:         { type: 'string', minLength: 1 },
          student_shortcode: { type: 'string', minLength: 1 },
          birthdate:         { type: 'string', format: 'date' },
          valid_from:        { type: 'string', format: 'date-time' },
          valid_until:       { type: 'string', format: 'date-time' },
          school_name:       { type: 'string', minLength: 1 },
          school_url:        { type: 'string', format: 'uri' },
          verification_url:  { type: 'string', format: 'uri' },
        },
        additionalProperties: false,
      },
      logo_url:          { type: 'string', format: 'uri' },
      logo_2x_url:       { type: 'string', format: 'uri' },
      thumbnail_url:     { type: 'string', format: 'uri' },
      thumbnail_2x_url:  { type: 'string', format: 'uri' },
      icon_url:          { type: 'string', format: 'uri' },
      hero_url:          { type: 'string', format: 'uri' },
    },
    additionalProperties: false,
  },
} as const;

const getPassSchema = {
  params: {
    type: 'object',
    required: ['id'],
    properties: {
      id: { type: 'string', format: 'uuid' },
    },
  },
} as const;

// ---------------------------------------------------------------------------
// Route plugin
// ---------------------------------------------------------------------------

async function passRoutes(fastify: FastifyInstance): Promise<void> {
  // Register tenantAuth scoped to this plugin — all pass routes require a valid tenant API key
  await fastify.register(tenantAuth);

  // -------------------------------------------------------------------------
  // POST /v1/passes — create a pass for a student
  // -------------------------------------------------------------------------
  fastify.post(
    '/v1/passes',
    { schema: createPassSchema },
    async (request, reply) => {
      const body = request.body as {
        theme_id:         string;
        external_id:      string;
        student:          CreatePassInput['student'];
        logo_url?:        string;
        logo_2x_url?:     string;
        thumbnail_url?:   string;
        thumbnail_2x_url?: string;
        icon_url?:        string;
        hero_url?:        string;
      };

      const tenantId = request.tenantId!;

      const input: CreatePassInput = {
        themeId:         body.theme_id,
        externalId:      body.external_id,
        student:         body.student,
        logo_url:        body.logo_url,
        logo_2x_url:     body.logo_2x_url,
        thumbnail_url:   body.thumbnail_url,
        thumbnail_2x_url: body.thumbnail_2x_url,
        icon_url:        body.icon_url,
        hero_url:        body.hero_url,
      };

      const result = await createPass(fastify.db, fastify.config, input, tenantId);

      // HTTP 200 always (even partial failures) — BOTH_PLATFORMS_FAILED throws AppError 500
      // which the existing error handler converts to HTTP 500.
      return reply.code(200).send(result);
    },
  );

  // -------------------------------------------------------------------------
  // GET /v1/passes/:id — retrieve pass metadata with refreshed download links
  // -------------------------------------------------------------------------
  fastify.get(
    '/v1/passes/:id',
    { schema: getPassSchema },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = request.tenantId!;

      const result = await getPass(fastify.db, id, tenantId, fastify.config);

      return reply.code(200).send(result);
    },
  );
}

export const passRoutesPlugin = fp(passRoutes, {
  name: 'pass-routes',
  dependencies: ['database'],
});
