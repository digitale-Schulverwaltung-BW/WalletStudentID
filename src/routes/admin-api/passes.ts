import type { FastifyInstance } from 'fastify';
import { eq, and, ilike, or, asc, desc, count, sql, getTableColumns, inArray } from 'drizzle-orm';
import { passes, themes } from '../../db/schema.js';
import { voidPass, buildGoogleSaveUrl, updatePass, pushPassToDevices } from '../../services/pass.service.js';
import { getTheme } from '../../services/theme.service.js';
import type { ThemeConfig } from '../../lib/renderers/types.js';
import type { CreatePassInput } from '../../services/pass.service.js';
import { buildAppleDownloadUrl } from '../../lib/link-tokens.js';

export async function adminApiPassesRoutes(fastify: FastifyInstance): Promise<void> {
  // Guard: tenant_admin only
  fastify.addHook('onRequest', async (request, reply) => {
    if (request.adminSession?.role !== 'tenant_admin') {
      return reply.code(403).send({ error: { code: 'FORBIDDEN', message: 'Tenant admin required' } });
    }
  });

  // GET /passes — paginated pass list scoped to tenant
  fastify.get('/passes', {
    schema: {
      response: {
        200: {
          type: 'object',
          properties: {
            passes: { type: 'array', items: { type: 'object', additionalProperties: true } },
            total: { type: 'integer' },
            page: { type: 'integer' },
            limit: { type: 'integer' },
          },
          required: ['passes', 'total', 'page', 'limit'],
        },
        403: { $ref: 'ErrorResponse#' },
      },
    },
  }, async (request, reply) => {
    const tenantId = request.adminSession!.tenant_id!;
    const query = request.query as Record<string, string>;
    const { q, status, themeId, sort = 'created_at', dir = 'desc', page = '1', limit = '25' } = query;

    const pageNum = Number(page);
    const limitNum = Number(limit);
    const offset = (pageNum - 1) * limitNum;

    // Build WHERE conditions
    const conditions: unknown[] = [eq(passes.tenantId, tenantId)];

    if (status) {
      conditions.push(eq(passes.status, status as 'active' | 'voided' | 'expired'));
    }

    if (q) {
      conditions.push(
        or(
          ilike(sql`${passes.studentData}->>'first_name'`, `%${q}%`),
          ilike(sql`${passes.studentData}->>'last_name'`, `%${q}%`),
          ilike(sql`${passes.studentData}->>'student_shortcode'`, `%${q}%`),
        ),
      );
    }

    if (themeId) {
      conditions.push(eq(passes.themeId, themeId));
    }

    const whereClause = and(...(conditions as Parameters<typeof and>));

    // Determine sort column and direction
    let sortCol: unknown;
    if (sort === 'name') {
      sortCol = sql`${passes.studentData}->>'last_name'`;
    } else if (sort === 'valid_until') {
      sortCol = sql`${passes.studentData}->>'valid_until'`;
    } else if (sort === 'status') {
      sortCol = passes.status;
    } else {
      sortCol = passes.createdAt;
    }

    const orderFn = dir === 'asc' ? asc : desc;
    const orderExpr = orderFn(sortCol as Parameters<typeof asc>[0]);

    // Run passes query and count query in parallel
    const [rows, countRows] = await Promise.all([
      fastify.db
        .select({
          ...getTableColumns(passes),
          themeName: themes.name,
        })
        .from(passes)
        .leftJoin(themes, eq(passes.themeId, themes.id))
        .where(whereClause)
        .orderBy(orderExpr)
        .limit(limitNum)
        .offset(offset),
      fastify.db
        .select({ total: count() })
        .from(passes)
        .where(whereClause),
    ]);

    const total = Number((countRows as Array<{ total: number | string }>)[0]?.total ?? 0);

    return reply.code(200).send({ passes: rows, total, page: pageNum, limit: limitNum });
  });

  // GET /passes/:id — single pass detail
  fastify.get('/passes/:id', {
    schema: {
      response: {
        200: {
          type: 'object',
          properties: {
            pass: { type: 'object', additionalProperties: true },
          },
          required: ['pass'],
        },
        403: { $ref: 'ErrorResponse#' },
        404: { $ref: 'ErrorResponse#' },
      },
    },
  }, async (request, reply) => {
    const tenantId = request.adminSession!.tenant_id!;
    const { id } = request.params as { id: string };

    const rows = await fastify.db
      .select()
      .from(passes)
      .where(and(eq(passes.id, id), eq(passes.tenantId, tenantId)));

    if (rows.length === 0) {
      return reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Pass not found' } });
    }

    return reply.code(200).send({ pass: rows[0] });
  });

  // DELETE /passes/:id — void a pass
  fastify.delete('/passes/:id', {
    schema: {
      response: {
        204: { type: 'null', description: 'No content' },
        403: { $ref: 'ErrorResponse#' },
        404: { $ref: 'ErrorResponse#' },
      },
    },
  }, async (request, reply) => {
    const tenantId = request.adminSession!.tenant_id!;
    const { id } = request.params as { id: string };

    await voidPass(fastify.db, id, tenantId, fastify.config);

    return reply.code(204).send();
  });

  // DELETE /passes/:id/purge — hard-delete a single expired/voided pass
  fastify.delete('/passes/:id/purge', {
    schema: {
      response: {
        204: { type: 'null', description: 'No content' },
        403: { $ref: 'ErrorResponse#' },
        404: { $ref: 'ErrorResponse#' },
        409: { $ref: 'ErrorResponse#' },
      },
    },
  }, async (request, reply) => {
    const tenantId = request.adminSession!.tenant_id!;
    const { id } = request.params as { id: string };

    const rows = await fastify.db
      .select()
      .from(passes)
      .where(and(eq(passes.id, id), eq(passes.tenantId, tenantId)));

    if (rows.length === 0) {
      return reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Pass not found' } });
    }

    const pass = rows[0];

    if (pass.status === 'active') {
      return reply.code(409).send({ error: { code: 'CONFLICT', message: 'Only expired or voided passes can be purged' } });
    }

    await fastify.db.delete(passes).where(eq(passes.id, id));

    return reply.code(204).send();
  });

  // POST /passes/bulk-purge — hard-delete multiple expired/voided passes
  fastify.post('/passes/bulk-purge', {
    schema: {
      body: {
        type: 'object',
        required: ['ids'],
        properties: {
          ids: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 25 },
        },
        additionalProperties: false,
      },
      response: {
        200: {
          type: 'object',
          properties: {
            purged: { type: 'integer' },
            skipped: { type: 'integer' },
          },
          required: ['purged', 'skipped'],
        },
      },
    },
  }, async (request, reply) => {
    const tenantId = request.adminSession!.tenant_id!;
    const { ids } = request.body as { ids: string[] };

    const rows = await fastify.db
      .select()
      .from(passes)
      .where(and(eq(passes.tenantId, tenantId), inArray(passes.id, ids)));

    const passMap = new Map(rows.map((r) => [r.id, r]));

    let purged = 0;
    let skipped = 0;

    for (const id of ids) {
      const pass = passMap.get(id);
      if (!pass || pass.status === 'active') {
        skipped++;
        continue;
      }
      await fastify.db.delete(passes).where(eq(passes.id, id));
      purged++;
    }

    return reply.code(200).send({ purged, skipped });
  });

  // POST /passes/bulk-void — void multiple passes
  fastify.post('/passes/bulk-void', {
    schema: {
      body: {
        type: 'object',
        required: ['ids'],
        properties: {
          ids: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 25 },
        },
        additionalProperties: false,
      },
      response: {
        200: {
          type: 'object',
          properties: {
            succeeded: { type: 'integer' },
            failed: { type: 'integer' },
          },
          required: ['succeeded', 'failed'],
        },
      },
    },
  }, async (request, reply) => {
    const tenantId = request.adminSession!.tenant_id!;
    const { ids } = request.body as { ids: string[] };

    let succeeded = 0;
    let failed = 0;

    for (const id of ids) {
      try {
        await voidPass(fastify.db, id, tenantId, fastify.config);
        succeeded++;
      } catch {
        failed++;
      }
    }

    return reply.code(200).send({ succeeded, failed });
  });

  // POST /passes/bulk-push — push updates to devices for multiple passes
  fastify.post('/passes/bulk-push', {
    schema: {
      body: {
        type: 'object',
        required: ['ids'],
        properties: {
          ids: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 25 },
        },
        additionalProperties: false,
      },
      response: {
        200: {
          type: 'object',
          properties: {
            succeeded: { type: 'integer' },
            failed: { type: 'integer' },
          },
          required: ['succeeded', 'failed'],
        },
      },
    },
  }, async (request, reply) => {
    const tenantId = request.adminSession!.tenant_id!;
    const { ids } = request.body as { ids: string[] };

    // Load all passes in one query
    const rows = await fastify.db
      .select()
      .from(passes)
      .where(and(eq(passes.tenantId, tenantId), inArray(passes.id, ids)));

    // Group by themeId and load each theme once
    const themeIds = [...new Set(rows.map((r) => r.themeId))];
    const themeConfigs = new Map<string, ThemeConfig>();
    for (const tid of themeIds) {
      const theme = await getTheme(fastify.db, tenantId, tid);
      themeConfigs.set(tid, theme.config);
    }

    const passMap = new Map(rows.map((r) => [r.id, r]));

    let succeeded = 0;
    let failed = 0;

    for (const id of ids) {
      const pass = passMap.get(id);
      if (!pass) {
        failed++;
        continue;
      }
      try {
        const themeConfig = themeConfigs.get(pass.themeId);
        if (!themeConfig) {
          failed++;
          continue;
        }
        await pushPassToDevices(fastify.db, pass, tenantId, fastify.config, themeConfig);
        succeeded++;
      } catch {
        failed++;
      }
    }

    return reply.code(200).send({ succeeded, failed });
  });

  // PATCH /passes/:id — update student fields, push to Apple/Google
  fastify.patch('/passes/:id', {
    schema: {
      body: {
        type: 'object',
        required: ['student'],
        properties: {
          student: {
            type: 'object',
            required: ['first_name', 'last_name', 'student_shortcode', 'short_id', 'birthdate', 'valid_from', 'valid_until', 'school_name', 'school_url', 'verification_url'],
            properties: {
              first_name:        { type: 'string' },
              last_name:         { type: 'string' },
              student_shortcode: { type: 'string' },
              short_id:          { type: 'string' },
              birthdate:         { type: 'string' },
              valid_from:        { type: 'string' },
              valid_until:       { type: 'string' },
              school_name:       { type: 'string' },
              school_url:        { type: 'string' },
              verification_url:  { type: 'string' },
            },
            additionalProperties: false,
          },
        },
        additionalProperties: false,
      },
      response: {
        200: {
          type: 'object',
          properties: {
            pass: { $ref: 'PassResponse#' },
          },
          required: ['pass'],
        },
        400: { $ref: 'ErrorResponse#' },
        403: { $ref: 'ErrorResponse#' },
        404: { $ref: 'ErrorResponse#' },
      },
    },
  }, async (request, reply) => {
    const tenantId = request.adminSession!.tenant_id!;
    const { id } = request.params as { id: string };
    const { student } = request.body as { student: CreatePassInput['student'] };
    const response = await updatePass(fastify.db, id, tenantId, fastify.config, student);
    return reply.code(200).send({ pass: response });
  });

  // POST /passes/:id/reissue-links — regenerate download links
  fastify.post('/passes/:id/reissue-links', {
    schema: {
      response: {
        200: { $ref: 'ReissuedLinksResponse#' },
        403: { $ref: 'ErrorResponse#' },
        404: { $ref: 'ErrorResponse#' },
      },
    },
  }, async (request, reply) => {
    const tenantId = request.adminSession!.tenant_id!;
    const { id } = request.params as { id: string };

    const rows = await fastify.db
      .select()
      .from(passes)
      .where(and(eq(passes.id, id), eq(passes.tenantId, tenantId)));

    if (rows.length === 0) {
      return reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Pass not found' } });
    }

    const pass = rows[0];

    // Apple URL: HMAC-signed download link
    let appleUrl: string | null = null;
    if (pass.appleStatus === 'success') {
      appleUrl = buildAppleDownloadUrl(pass.id, fastify.config.DOWNLOAD_URL, fastify.config.LINK_SIGNING_SECRET);
    }

    // Google URL: re-signed JWT save link (objectId alone is not a valid URL)
    let googleUrl: string | null = null;
    if (pass.googleStatus === 'success' && pass.googleObjectId) {
      googleUrl = await buildGoogleSaveUrl(fastify.db, tenantId, pass.googleObjectId);
    }

    return reply.code(200).send({ appleUrl, googleUrl });
  });
}
