import type { FastifyInstance } from 'fastify';
import {
  createTenant,
  getTenant,
  updateTenant,
  listTenants,
} from '../../services/tenant.service.js';

async function tenantRoutes(fastify: FastifyInstance): Promise<void> {
  // POST /v1/tenants -- Create tenant
  fastify.post(
    '/tenants',
    {
      schema: {
        tags: ['Tenants'],
        security: [{ platformAdminKey: [] }],
        response: {
          201: { $ref: 'TenantResponse#' },
          400: { $ref: 'ErrorResponse#' },
          401: { $ref: 'ErrorResponse#' },
          409: { $ref: 'ErrorResponse#' },
        },
        body: {
          type: 'object',
          required: ['name', 'slug'],
          additionalProperties: false,
          properties: {
            name: { type: 'string', minLength: 1, maxLength: 200 },
            slug: {
              type: 'string',
              minLength: 3,
              maxLength: 50,
              pattern: '^[a-z0-9][a-z0-9-]*[a-z0-9]$',
            },
            contactEmail: { type: 'string', format: 'email' },
            contactName: { type: 'string', minLength: 1, maxLength: 200 },
            settings: { type: 'object' },
          },
        },
      },
    },
    async (request, reply) => {
      const body = request.body as {
        name: string;
        slug: string;
        contactEmail?: string;
        contactName?: string;
        settings?: Record<string, unknown>;
      };

      const tenant = await createTenant(fastify.db, body);
      return reply.code(201).send(tenant);
    },
  );

  // GET /v1/tenants -- List tenants
  fastify.get(
    '/tenants',
    {
      schema: {
        tags: ['Tenants'],
        security: [{ platformAdminKey: [] }],
        response: {
          200: {
            type: 'object',
            properties: {
              tenants: { type: 'array', items: { $ref: 'TenantResponse#' } },
              total: { type: 'integer' },
            },
            required: ['tenants', 'total'],
          },
          401: { $ref: 'ErrorResponse#' },
        },
        querystring: {
          type: 'object',
          additionalProperties: false,
          properties: {
            status: { type: 'string', enum: ['active', 'inactive'] },
            limit: { type: 'integer', minimum: 1, maximum: 100 },
            offset: { type: 'integer', minimum: 0 },
          },
        },
      },
    },
    async (request, reply) => {
      const query = request.query as {
        status?: 'active' | 'inactive';
        limit?: number;
        offset?: number;
      };

      const result = await listTenants(fastify.db, query);
      return reply.code(200).send(result);
    },
  );

  // GET /v1/tenants/:tenantId -- Get tenant
  fastify.get(
    '/tenants/:tenantId',
    {
      schema: {
        tags: ['Tenants'],
        security: [{ platformAdminKey: [] }],
        response: {
          200: { $ref: 'TenantResponse#' },
          401: { $ref: 'ErrorResponse#' },
          404: { $ref: 'ErrorResponse#' },
        },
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
      const { tenantId } = request.params as { tenantId: string };
      const tenant = await getTenant(fastify.db, tenantId);
      return reply.code(200).send(tenant);
    },
  );

  // PATCH /v1/tenants/:tenantId -- Update tenant
  fastify.patch(
    '/tenants/:tenantId',
    {
      schema: {
        tags: ['Tenants'],
        security: [{ platformAdminKey: [] }],
        response: {
          200: { $ref: 'TenantResponse#' },
          400: { $ref: 'ErrorResponse#' },
          401: { $ref: 'ErrorResponse#' },
          404: { $ref: 'ErrorResponse#' },
        },
        params: {
          type: 'object',
          required: ['tenantId'],
          properties: {
            tenantId: { type: 'string', format: 'uuid' },
          },
        },
        body: {
          type: 'object',
          additionalProperties: false,
          properties: {
            name: { type: 'string', minLength: 1, maxLength: 200 },
            contactEmail: { type: 'string', format: 'email' },
            contactName: { type: 'string', minLength: 1, maxLength: 200 },
            status: { type: 'string', enum: ['active', 'inactive'] },
            settings: { type: 'object' },
          },
        },
      },
    },
    async (request, reply) => {
      const { tenantId } = request.params as { tenantId: string };
      const body = request.body as {
        name?: string;
        contactEmail?: string;
        contactName?: string;
        status?: 'active' | 'inactive';
        settings?: Record<string, unknown>;
      };

      const tenant = await updateTenant(fastify.db, tenantId, body);
      return reply.code(200).send(tenant);
    },
  );
}

export const tenantRoutesPlugin = tenantRoutes;
