import type { FastifyInstance } from 'fastify';
import {
  listThemes,
  getTheme,
  createTheme,
  updateTheme,
  archiveTheme,
  setDefaultTheme,
} from '../../services/theme.service.js';
import type { ThemeConfig } from '../../lib/renderers/types.js';

export async function adminApiThemesRoutes(fastify: FastifyInstance): Promise<void> {
  // Guard: tenant_admin only
  fastify.addHook('onRequest', async (request, reply) => {
    if (request.adminSession?.role !== 'tenant_admin') {
      return reply.code(403).send({ error: { code: 'FORBIDDEN', message: 'Tenant admin required' } });
    }
  });

  // GET /themes — list all active themes for the session tenant
  fastify.get('/themes', async (request, reply) => {
    const tenantId = request.adminSession!.tenant_id!;
    const themes = await listThemes(fastify.db, tenantId);
    return reply.code(200).send({ themes });
  });

  // GET /themes/:themeId — single theme with preview
  fastify.get('/themes/:themeId', async (request, reply) => {
    const tenantId = request.adminSession!.tenant_id!;
    const { themeId } = request.params as { themeId: string };
    const theme = await getTheme(fastify.db, tenantId, themeId);
    return reply.code(200).send({ theme });
  });

  // POST /themes — create a new theme
  fastify.post('/themes', async (request, reply) => {
    const tenantId = request.adminSession!.tenant_id!;
    const body = request.body as {
      name: string;
      description?: string;
      config: ThemeConfig;
      isDefault?: boolean;
    };
    const theme = await createTheme(fastify.db, tenantId, {
      name: body.name,
      description: body.description,
      config: body.config,
      isDefault: body.isDefault,
    });
    return reply.code(201).send({ theme });
  });

  // PATCH /themes/:themeId — update name, description, and/or config
  fastify.patch('/themes/:themeId', async (request, reply) => {
    const tenantId = request.adminSession!.tenant_id!;
    const { themeId } = request.params as { themeId: string };
    const body = request.body as {
      name?: string;
      description?: string;
      config?: ThemeConfig;
    };
    const theme = await updateTheme(fastify.db, tenantId, themeId, {
      name: body.name,
      description: body.description,
      config: body.config,
    });
    return reply.code(200).send({ theme });
  });

  // DELETE /themes/:themeId — soft archive the theme
  fastify.delete('/themes/:themeId', async (request, reply) => {
    const tenantId = request.adminSession!.tenant_id!;
    const { themeId } = request.params as { themeId: string };
    await archiveTheme(fastify.db, tenantId, themeId);
    return reply.code(204).send();
  });

  // POST /themes/:themeId/default — set as tenant default
  fastify.post('/themes/:themeId/default', async (request, reply) => {
    const tenantId = request.adminSession!.tenant_id!;
    const { themeId } = request.params as { themeId: string };
    const theme = await setDefaultTheme(fastify.db, tenantId, themeId);
    return reply.code(200).send({ theme });
  });
}
