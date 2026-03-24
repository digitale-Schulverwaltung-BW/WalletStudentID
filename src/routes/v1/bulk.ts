import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { tenantAuth } from '../../plugins/tenant-auth.js';
import { withTenant } from '../../plugins/database.js';
import { bulkJobs } from '../../db/schema.js';
import { createBulkJob } from '../../services/bulk.service.js';

// ---------------------------------------------------------------------------
// JSON Schema constants — student sub-object (shared across create/update)
// ---------------------------------------------------------------------------

const studentSchema = {
  type: 'object',
  required: [
    'first_name',
    'last_name',
    'student_shortcode',
    'short_id',
    'birthdate',
    'valid_from',
    'valid_until',
    'school_name',
    'school_url',
    'verification_url',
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
} as const;

// ---------------------------------------------------------------------------
// Bulk create schema
// Accepts both nested { student: {...} } and flat { first_name, ... } item shapes
// to match test scaffold expectations from Plan 01.
// ---------------------------------------------------------------------------

const bulkCreateSchema = {
  body: {
    type: 'object',
    required: ['items'],
    properties: {
      theme_id: { type: 'string', format: 'uuid' },
      items: {
        type: 'array',
        minItems: 1,
        items: {
          type: 'object',
          properties: {
            external_id: { type: 'string', minLength: 1, maxLength: 255 },
            student:     studentSchema,
          },
        },
      },
    },
    additionalProperties: false,
  },
} as const;

// ---------------------------------------------------------------------------
// Bulk update schema — student fields are all optional (partial patch)
// ---------------------------------------------------------------------------

const partialStudentSchema = {
  type: 'object',
  minProperties: 1,
  properties: studentSchema.properties,
  additionalProperties: false,
} as const;

const bulkUpdateSchema = {
  body: {
    type: 'object',
    required: ['items'],
    properties: {
      items: {
        type: 'array',
        minItems: 1,
        items: {
          type: 'object',
          required: ['id', 'student'],
          properties: {
            id:      { type: 'string', format: 'uuid' },
            student: partialStudentSchema,
          },
        },
      },
    },
    additionalProperties: false,
  },
} as const;

// ---------------------------------------------------------------------------
// Bulk delete schema
// ---------------------------------------------------------------------------

const bulkDeleteSchema = {
  body: {
    type: 'object',
    required: ['ids'],
    properties: {
      ids: {
        type: 'array',
        minItems: 1,
        items: { type: 'string', format: 'uuid' },
      },
    },
    additionalProperties: false,
  },
} as const;

// ---------------------------------------------------------------------------
// Job status schema
// ---------------------------------------------------------------------------

const getJobSchema = {
  params: {
    type: 'object',
    required: ['jobId'],
    properties: {
      jobId: { type: 'string', format: 'uuid' },
    },
  },
} as const;

// ---------------------------------------------------------------------------
// Route plugin
// ---------------------------------------------------------------------------

async function bulkRoutes(fastify: FastifyInstance): Promise<void> {
  // Register tenantAuth scoped to all bulk routes
  await fastify.register(tenantAuth);

  // Use config value if available (production), fall back to env var or 500 for test contexts
  const BULK_MAX_ITEMS: number =
    (fastify.config as { BULK_MAX_ITEMS?: number }).BULK_MAX_ITEMS ??
    parseInt(process.env['BULK_MAX_ITEMS'] ?? '500', 10);

  // -------------------------------------------------------------------------
  // GET /v1/jobs/:jobId — poll bulk job status
  // -------------------------------------------------------------------------
  fastify.get(
    '/v1/jobs/:jobId',
    {
      schema: {
        ...getJobSchema,
        tags: ['Bulk'],
        security: [{ tenantApiKey: [] }],
        response: {
          200: { $ref: 'BulkJobResponse#' },
          401: { $ref: 'ErrorResponse#' },
          404: { $ref: 'ErrorResponse#' },
        },
      },
    },
    async (request, reply) => {
      const { jobId } = request.params as { jobId: string };
      const tenantId = request.tenantId!;

      const rows = await withTenant(fastify.db, tenantId, async (tx) => {
        return (tx as unknown as { select: FastifyInstance['db']['select'] })
          .select()
          .from(bulkJobs)
          .where(and(eq(bulkJobs.id, jobId), eq(bulkJobs.tenantId, tenantId)))
          .limit(1);
      }) as Array<typeof bulkJobs.$inferSelect>;

      if (rows.length === 0) {
        return reply.code(404).send({
          error: { code: 'JOB_NOT_FOUND', message: 'Bulk job not found' },
        });
      }

      const job = rows[0];
      return reply.code(200).send({
        id:        job.id,
        status:    job.status,
        operation: job.operation,
        total:     job.total,
        succeeded: job.succeeded,
        failed:    job.failed,
        pending:   job.pending,
        items:     job.items,
        createdAt: job.createdAt,
        updatedAt: job.updatedAt,
      });
    },
  );

  // -------------------------------------------------------------------------
  // POST /v1/passes/bulk — create passes in bulk (202 immediate response)
  // -------------------------------------------------------------------------
  fastify.post(
    '/v1/passes/bulk',
    {
      schema: {
        ...bulkCreateSchema,
        tags: ['Bulk'],
        security: [{ tenantApiKey: [] }],
        response: {
          202: { $ref: 'BulkAcceptedResponse#' },
          400: { $ref: 'ErrorResponse#' },
          401: { $ref: 'ErrorResponse#' },
          422: { $ref: 'ErrorResponse#' },
        },
      },
    },
    async (request, reply) => {
      const body = request.body as {
        theme_id?: string;
        items: unknown[];
      };
      const tenantId = request.tenantId!;

      if (body.items.length > BULK_MAX_ITEMS) {
        return reply.code(422).send({
          error: {
            code: 'BULK_LIMIT_EXCEEDED',
            message: `Bulk operations are limited to ${BULK_MAX_ITEMS} items per request`,
            details: [{ field: 'items', code: 'MAX_ITEMS', message: `Maximum ${BULK_MAX_ITEMS} items per request` }],
          },
        });
      }

      // Generate the job UUID upfront so we can return it without waiting for DB
      const jobId = randomUUID();

      await createBulkJob(
        fastify.db,
        jobId,
        tenantId,
        'create',
        body.items.length,
        body.items,
      );

      await fastify.queue.send(
        'bulk-pass-create',
        { jobId, tenantId, themeId: body.theme_id, items: body.items },
        { retryLimit: 0 },
      );

      return reply.code(202).send({
        jobId,
        statusUrl: `${fastify.config.STATUS_URL}/v1/jobs/${jobId}`,
      });
    },
  );

  // -------------------------------------------------------------------------
  // PATCH /v1/passes/bulk — update passes in bulk (202 immediate response)
  // -------------------------------------------------------------------------
  fastify.patch(
    '/v1/passes/bulk',
    {
      schema: {
        ...bulkUpdateSchema,
        tags: ['Bulk'],
        security: [{ tenantApiKey: [] }],
        response: {
          202: { $ref: 'BulkAcceptedResponse#' },
          400: { $ref: 'ErrorResponse#' },
          401: { $ref: 'ErrorResponse#' },
          422: { $ref: 'ErrorResponse#' },
        },
      },
    },
    async (request, reply) => {
      const body = request.body as { items: unknown[] };
      const tenantId = request.tenantId!;

      if (body.items.length > BULK_MAX_ITEMS) {
        return reply.code(422).send({
          error: {
            code: 'BULK_LIMIT_EXCEEDED',
            message: `Bulk operations are limited to ${BULK_MAX_ITEMS} items per request`,
            details: [{ field: 'items', code: 'MAX_ITEMS', message: `Maximum ${BULK_MAX_ITEMS} items per request` }],
          },
        });
      }

      const jobId = randomUUID();

      await createBulkJob(
        fastify.db,
        jobId,
        tenantId,
        'update',
        body.items.length,
        body.items,
      );

      await fastify.queue.send(
        'bulk-pass-update',
        { jobId, tenantId, items: body.items },
        { retryLimit: 0 },
      );

      return reply.code(202).send({
        jobId,
        statusUrl: `${fastify.config.STATUS_URL}/v1/jobs/${jobId}`,
      });
    },
  );

  // -------------------------------------------------------------------------
  // DELETE /v1/passes/bulk — void/delete passes in bulk (202 immediate response)
  // -------------------------------------------------------------------------
  fastify.delete(
    '/v1/passes/bulk',
    {
      schema: {
        ...bulkDeleteSchema,
        tags: ['Bulk'],
        security: [{ tenantApiKey: [] }],
        response: {
          202: { $ref: 'BulkAcceptedResponse#' },
          400: { $ref: 'ErrorResponse#' },
          401: { $ref: 'ErrorResponse#' },
          422: { $ref: 'ErrorResponse#' },
        },
      },
    },
    async (request, reply) => {
      const body = request.body as { ids: string[] };
      const tenantId = request.tenantId!;

      if (body.ids.length > BULK_MAX_ITEMS) {
        return reply.code(422).send({
          error: {
            code: 'BULK_LIMIT_EXCEEDED',
            message: `Bulk operations are limited to ${BULK_MAX_ITEMS} items per request`,
            details: [{ field: 'ids', code: 'MAX_ITEMS', message: `Maximum ${BULK_MAX_ITEMS} items per request` }],
          },
        });
      }

      const jobId = randomUUID();

      await createBulkJob(
        fastify.db,
        jobId,
        tenantId,
        'delete',
        body.ids.length,
        body.ids.map((id) => ({ id })),
      );

      await fastify.queue.send(
        'bulk-pass-delete',
        { jobId, tenantId, ids: body.ids },
        { retryLimit: 0 },
      );

      return reply.code(202).send({
        jobId,
        statusUrl: `${fastify.config.STATUS_URL}/v1/jobs/${jobId}`,
      });
    },
  );
}

export const bulkRoutesPlugin = bulkRoutes;
