import type { FastifyInstance } from 'fastify';
import { tenantAuth } from '../../plugins/tenant-auth.js';
import {
  validateThemeConfig,
  createTheme,
  listThemes,
  getTheme,
  updateTheme,
  archiveTheme,
  setDefaultTheme,
} from '../../services/theme.service.js';
import { ValidationError } from '../../lib/errors.js';

// ---------------------------------------------------------------------------
// JSON Schema constants
// ---------------------------------------------------------------------------

const HEX_COLOR_PATTERN = '^#[0-9A-Fa-f]{6}$';

const FIELD_NAMES = [
  'first_name',
  'last_name',
  'student_shortcode',
  'short_id',
  'birthdate',
  'birthdate_de',
  'valid_from',
  'valid_until',
  'valid_from_short',
  'valid_until_short',
  'school_name',
  'school_url',
] as const;

const canonicalFieldSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    field:     { type: 'string', enum: FIELD_NAMES },
    fields:    { type: 'array', items: { type: 'string', enum: FIELD_NAMES }, minItems: 2, maxItems: 8 },
    separator: { type: 'string', maxLength: 10 },
    label:     { type: 'string', minLength: 1, maxLength: 50 },
    text:      { type: 'string', maxLength: 200 },
  },
  // Note: "must have field or fields" is enforced by validateThemeConstraints, not here.
  // anyOf + additionalProperties: false inside nested `items` schemas causes AJV compilation issues in Fastify.
} as const;

const configSchema = {
  type: 'object',
  required: ['positions', 'colors'],
  additionalProperties: false,
  properties: {
    apple_pass_style: { type: 'string', enum: ['generic', 'storeCard'] },
    positions: {
      type: 'object',
      additionalProperties: false,
      properties: {
        header:    { type: 'array', items: canonicalFieldSchema, maxItems: 3 },  // max across all styles (generic=1, storeCard=3); service layer enforces per-style
        primary:   { type: 'array', items: canonicalFieldSchema, maxItems: 1 },
        secondary: { type: 'array', items: canonicalFieldSchema, maxItems: 4 },
        auxiliary: { type: 'array', items: canonicalFieldSchema, maxItems: 4 },
        back:      { type: 'array', items: canonicalFieldSchema },
      },
    },
    colors: {
      type: 'object',
      required: ['background', 'foreground', 'label'],
      additionalProperties: false,
      properties: {
        background: { type: 'string', pattern: HEX_COLOR_PATTERN },
        foreground: { type: 'string', pattern: HEX_COLOR_PATTERN },
        label:      { type: 'string', pattern: HEX_COLOR_PATTERN },
      },
    },
    images: {
      type: 'object',
      additionalProperties: false,
      properties: {
        logo:      { type: 'string', format: 'uri' },
        hero:      { type: 'string', format: 'uri' },
        thumbnail: { type: 'string', format: 'uri' },
        strip:     { type: 'string', format: 'uri' },
        icon:      { type: 'string', format: 'uri' },
      },
    },
    card_title:       { type: 'string', maxLength: 200 },
    barcode_alt_text: { type: 'string', maxLength: 500 },
    apple_logo_text: {
      type: 'object',
      additionalProperties: false,
      properties: {
        field: { type: 'string', enum: FIELD_NAMES },
        label: { type: 'string', minLength: 1, maxLength: 50 },
      },
      required: ['field'],
    },
    google_positions: {
      type: 'object',
      additionalProperties: false,
      properties: {
        header:    canonicalFieldSchema,
        subheader: canonicalFieldSchema,
        rows: {
          type: 'array',
          maxItems: 3,
          items: { type: 'array', minItems: 1, maxItems: 3, items: canonicalFieldSchema },
        },
        details: { type: 'array', items: canonicalFieldSchema },
      },
    },
    apple_overrides:  { type: 'object' },
    google_overrides: { type: 'object' },
  },
} as const;

const createThemeBodySchema = {
  type: 'object',
  required: ['name', 'config'],
  additionalProperties: false,
  properties: {
    name:        { type: 'string', minLength: 1, maxLength: 200 },
    description: { type: 'string', maxLength: 500 },
    config:      configSchema,
    isDefault:   { type: 'boolean' },
  },
} as const;

const updateThemeBodySchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    name:        { type: 'string', minLength: 1, maxLength: 200 },
    description: { type: 'string', maxLength: 500 },
    config:      configSchema,
  },
} as const;

const themeIdParamsSchema = {
  type: 'object',
  required: ['themeId'],
  properties: {
    themeId: { type: 'string', format: 'uuid' },
  },
} as const;

// ---------------------------------------------------------------------------
// Route plugin
// ---------------------------------------------------------------------------

async function themeRoutes(fastify: FastifyInstance): Promise<void> {
  // Register tenantAuth scoped to this plugin — all theme routes require a valid tenant API key
  await fastify.register(tenantAuth);

  // -------------------------------------------------------------------------
  // POST / — validate theme config (dry-run, no persistence)
  // -------------------------------------------------------------------------
  fastify.post(
    '/validate',
    {
      schema: {
        tags: ['Themes'],
        security: [{ tenantApiKey: [] }],
        body: {
          type: 'object',
          required: ['config'],
          additionalProperties: false,
          properties: {
            config: configSchema,
          },
        },
        response: {
          200: { $ref: 'ThemeValidationResponse#' },
          400: { $ref: 'ErrorResponse#' },
          401: { $ref: 'ErrorResponse#' },
          422: { $ref: 'ErrorResponse#' },
        },
      },
    },
    async (request, reply) => {
      const body = request.body as { config: Parameters<typeof validateThemeConfig>[0] };

      try {
        const preview = validateThemeConfig(body.config);
        return reply.code(200).send({ valid: true, preview });
      } catch (error) {
        if (error instanceof ValidationError) {
          return reply.code(422).send({
            error: {
              code: error.code,
              message: error.message,
              details: error.details,
            },
          });
        }
        throw error;
      }
    },
  );

  // -------------------------------------------------------------------------
  // POST / — create theme
  // -------------------------------------------------------------------------
  fastify.post(
    '/',
    {
      schema: {
        tags: ['Themes'],
        security: [{ tenantApiKey: [] }],
        body: createThemeBodySchema,
        response: {
          201: { $ref: 'ThemeResponse#' },
          400: { $ref: 'ErrorResponse#' },
          401: { $ref: 'ErrorResponse#' },
        },
      },
    },
    async (request, reply) => {
      const body = request.body as {
        name: string;
        description?: string;
        config: Parameters<typeof createTheme>[2]['config'];
        isDefault?: boolean;
      };

      const tenantId = request.tenantId!;

      const result = await createTheme(fastify.db, tenantId, body);

      return reply.code(201).send(result);
    },
  );

  // -------------------------------------------------------------------------
  // GET / — list themes
  // -------------------------------------------------------------------------
  fastify.get(
    '/',
    {
      schema: {
        tags: ['Themes'],
        security: [{ tenantApiKey: [] }],
        response: {
          200: {
            type: 'object',
            properties: { themes: { type: 'array', items: { $ref: 'ThemeResponse#' } } },
            required: ['themes'],
          },
          401: { $ref: 'ErrorResponse#' },
        },
      },
    },
    async (request, reply) => {
      const tenantId = request.tenantId!;

      const themeList = await listThemes(fastify.db, tenantId);

      return reply.code(200).send({ themes: themeList });
    },
  );

  // -------------------------------------------------------------------------
  // GET /:themeId — get single theme
  // -------------------------------------------------------------------------
  fastify.get(
    '/:themeId',
    {
      schema: {
        tags: ['Themes'],
        security: [{ tenantApiKey: [] }],
        params: themeIdParamsSchema,
        response: {
          200: { $ref: 'ThemeResponse#' },
          401: { $ref: 'ErrorResponse#' },
          404: { $ref: 'ErrorResponse#' },
        },
      },
    },
    async (request, reply) => {
      const { themeId } = request.params as { themeId: string };
      const tenantId = request.tenantId!;

      const result = await getTheme(fastify.db, tenantId, themeId);

      return reply.code(200).send(result);
    },
  );

  // -------------------------------------------------------------------------
  // PATCH /:themeId — update theme
  // -------------------------------------------------------------------------
  fastify.patch(
    '/:themeId',
    {
      schema: {
        tags: ['Themes'],
        security: [{ tenantApiKey: [] }],
        params: themeIdParamsSchema,
        body: updateThemeBodySchema,
        response: {
          200: { $ref: 'ThemeResponse#' },
          400: { $ref: 'ErrorResponse#' },
          401: { $ref: 'ErrorResponse#' },
          404: { $ref: 'ErrorResponse#' },
        },
      },
    },
    async (request, reply) => {
      const { themeId } = request.params as { themeId: string };
      const tenantId = request.tenantId!;

      const body = request.body as {
        name?: string;
        description?: string;
        config?: Parameters<typeof updateTheme>[3]['config'];
      };

      const result = await updateTheme(fastify.db, tenantId, themeId, body);

      return reply.code(200).send(result);
    },
  );

  // -------------------------------------------------------------------------
  // DELETE /:themeId — soft archive theme
  // -------------------------------------------------------------------------
  fastify.delete(
    '/:themeId',
    {
      schema: {
        tags: ['Themes'],
        security: [{ tenantApiKey: [] }],
        params: themeIdParamsSchema,
        response: {
          204: { type: 'null', description: 'No content' },
          401: { $ref: 'ErrorResponse#' },
          404: { $ref: 'ErrorResponse#' },
        },
      },
    },
    async (request, reply) => {
      const { themeId } = request.params as { themeId: string };
      const tenantId = request.tenantId!;

      await archiveTheme(fastify.db, tenantId, themeId);

      return reply.code(204).send();
    },
  );

  // -------------------------------------------------------------------------
  // POST /:themeId/default — set theme as tenant default
  // -------------------------------------------------------------------------
  fastify.post(
    '/:themeId/default',
    {
      schema: {
        tags: ['Themes'],
        security: [{ tenantApiKey: [] }],
        params: themeIdParamsSchema,
        response: {
          200: { $ref: 'ThemeResponse#' },
          401: { $ref: 'ErrorResponse#' },
          404: { $ref: 'ErrorResponse#' },
        },
      },
    },
    async (request, reply) => {
      const { themeId } = request.params as { themeId: string };
      const tenantId = request.tenantId!;

      const result = await setDefaultTheme(fastify.db, tenantId, themeId);

      return reply.code(200).send(result);
    },
  );
}

export const themeRoutesPlugin = themeRoutes;
