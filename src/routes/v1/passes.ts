import type { FastifyInstance } from 'fastify';
import { tenantAuth } from '../../plugins/tenant-auth.js';
import { createPass, getPass, getPassByExternalId, updatePass, voidPass } from '../../services/pass.service.js';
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
          'first_name', 'last_name', 'student_shortcode', 'short_id', 'birthdate',
          'valid_from', 'valid_until', 'school_name', 'school_url', 'verification_url',
        ],
        properties: {
          first_name:        { type: 'string', minLength: 1 },
          last_name:         { type: 'string', minLength: 1 },
          student_shortcode: { type: 'string', minLength: 1 },
          short_id:          { type: 'string', minLength: 1 },
          birthdate:         { type: 'string', format: 'date', description: 'Date of birth (YYYY-MM-DD)', examples: ['2000-01-15'] },
          valid_from:        { type: 'string', format: 'date-time', description: 'Pass validity start (ISO 8601)', examples: ['2025-09-01T00:00:00Z'] },
          valid_until:       { type: 'string', format: 'date-time', description: 'Pass expiry (ISO 8601)', examples: ['2026-08-31T23:59:59Z'] },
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
      icon_2x_url:       { type: 'string', format: 'uri' },
      hero_url:          { type: 'string', format: 'uri' },
    },
    additionalProperties: false,
  },
  response: {
    200: { $ref: 'PassResponse#' },
    400: { $ref: 'ErrorResponse#' },
    401: { $ref: 'ErrorResponse#' },
    404: { $ref: 'ErrorResponse#' },
    500: { $ref: 'ErrorResponse#' },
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
  response: {
    200: { $ref: 'PassResponse#' },
    401: { $ref: 'ErrorResponse#' },
    404: { $ref: 'ErrorResponse#' },
  },
} as const;

const getPassByExternalIdSchema = {
  params: {
    type: 'object',
    required: ['externalId'],
    properties: {
      externalId: { type: 'string', minLength: 1, maxLength: 255 },
    },
  },
  response: {
    200: {
      type: 'object',
      properties: {
        id:            { type: 'string', format: 'uuid' },
        status:        { type: 'string' },
        external_id:   { type: 'string' },
        apple_status:  { type: 'string' },
        google_status: { type: 'string' },
        created_at:    { type: 'string', format: 'date-time' },
      },
    },
    401: { $ref: 'ErrorResponse#' },
    404: { $ref: 'ErrorResponse#' },
  },
} as const;

const patchPassSchema = {
  params: {
    type: 'object',
    required: ['id'],
    properties: {
      id: { type: 'string', format: 'uuid' },
    },
  },
  body: {
    type: 'object',
    required: ['student'],
    properties: {
      student: {
        type: 'object',
        required: [
          'first_name', 'last_name', 'student_shortcode', 'short_id', 'birthdate',
          'valid_from', 'valid_until', 'school_name', 'school_url', 'verification_url',
        ],
        properties: {
          first_name:        { type: 'string', minLength: 1 },
          last_name:         { type: 'string', minLength: 1 },
          student_shortcode: { type: 'string', minLength: 1 },
          short_id:          { type: 'string', minLength: 1 },
          birthdate:         { type: 'string', format: 'date', description: 'Date of birth (YYYY-MM-DD)', examples: ['2000-01-15'] },
          valid_from:        { type: 'string', format: 'date-time', description: 'Pass validity start (ISO 8601)', examples: ['2025-09-01T00:00:00Z'] },
          valid_until:       { type: 'string', format: 'date-time', description: 'Pass expiry (ISO 8601)', examples: ['2026-08-31T23:59:59Z'] },
          school_name:       { type: 'string', minLength: 1 },
          school_url:        { type: 'string', format: 'uri' },
          verification_url:  { type: 'string', format: 'uri' },
        },
        additionalProperties: false,
      },
    },
    additionalProperties: false,
  },
  response: {
    200: { $ref: 'PassResponse#' },
    400: { $ref: 'ErrorResponse#' },
    401: { $ref: 'ErrorResponse#' },
    404: { $ref: 'ErrorResponse#' },
  },
} as const;

const deletePassSchema = {
  params: {
    type: 'object',
    required: ['id'],
    properties: {
      id: { type: 'string', format: 'uuid' },
    },
  },
  response: {
    204: { type: 'null', description: 'No content' },
    401: { $ref: 'ErrorResponse#' },
    404: { $ref: 'ErrorResponse#' },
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
    { schema: { ...createPassSchema, tags: ['Passes'], security: [{ tenantApiKey: [] }] } },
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
        icon_2x_url?:     string;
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
        icon_2x_url:     body.icon_2x_url,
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
    { schema: { ...getPassSchema, tags: ['Passes'], security: [{ tenantApiKey: [] }] } },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = request.tenantId!;

      const result = await getPass(fastify.db, id, tenantId, fastify.config);

      return reply.code(200).send(result);
    },
  );

  // -------------------------------------------------------------------------
  // GET /v1/passes/by-external-id/:externalId — look up pass by external_id
  // -------------------------------------------------------------------------
  fastify.get(
    '/v1/passes/by-external-id/:externalId',
    { schema: { ...getPassByExternalIdSchema, tags: ['Passes'], security: [{ tenantApiKey: [] }] } },
    async (request, reply) => {
      const { externalId } = request.params as { externalId: string };
      const tenantId = request.tenantId!;

      const result = await getPassByExternalId(fastify.db, externalId, tenantId);

      return reply.code(200).send(result);
    },
  );

  // -------------------------------------------------------------------------
  // PATCH /v1/passes/:id — update student data, push to both platforms
  // -------------------------------------------------------------------------
  fastify.patch(
    '/v1/passes/:id',
    { schema: { ...patchPassSchema, tags: ['Passes'], security: [{ tenantApiKey: [] }] } },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = request.tenantId!;
      const body = request.body as { student: CreatePassInput['student'] };

      const result = await updatePass(fastify.db, id, tenantId, fastify.config, body.student);

      return reply.code(200).send(result);
    },
  );

  // -------------------------------------------------------------------------
  // DELETE /v1/passes/:id — void pass (sets status=voided, fires Google INACTIVE)
  // -------------------------------------------------------------------------
  fastify.delete(
    '/v1/passes/:id',
    { schema: { ...deletePassSchema, tags: ['Passes'], security: [{ tenantApiKey: [] }] } },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tenantId = request.tenantId!;

      await voidPass(fastify.db, id, tenantId, fastify.config);

      return reply.code(204).send();
    },
  );
}

export const passRoutesPlugin = passRoutes;
