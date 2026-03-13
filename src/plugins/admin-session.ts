import jwt from 'jsonwebtoken';
import fp from 'fastify-plugin';
import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';

export interface AdminSession {
  role: 'platform_admin' | 'tenant_admin';
  tenant_id: string | null;
  tenant_slug: string | null;
}

declare module 'fastify' {
  interface FastifyRequest {
    adminSession?: AdminSession;
  }
}

async function adminSessionPluginFn(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('onRequest', async (request: FastifyRequest, reply: FastifyReply) => {
    // Only enforce auth for /admin/api/ routes
    if (!request.url.startsWith('/admin/api/')) return;

    // Login route is public — skip auth check
    if (request.url === '/admin/api/auth/login') return;

    const authHeader = request.headers['authorization'];
    if (!authHeader?.startsWith('Bearer ')) {
      return reply.code(401).send({ error: { code: 'MISSING_TOKEN', message: 'Authentication required' } });
    }

    const token = authHeader.slice(7);
    try {
      const payload = jwt.verify(token, fastify.config.JWT_ADMIN_SECRET) as AdminSession;
      request.adminSession = {
        role: payload.role,
        tenant_id: payload.tenant_id,
        tenant_slug: payload.tenant_slug,
      };
    } catch {
      return reply.code(401).send({ error: { code: 'INVALID_TOKEN', message: 'Authentication required' } });
    }
  });
}

export const adminSessionPlugin = fp(adminSessionPluginFn, {
  name: 'admin-session',
  dependencies: ['database'],
});
