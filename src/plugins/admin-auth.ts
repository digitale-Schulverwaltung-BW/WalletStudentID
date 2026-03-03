import type { FastifyInstance } from 'fastify';
import fp from 'fastify-plugin';
import { AuthenticationError } from '../lib/errors.js';
import { timingSafeEqual } from 'node:crypto';

async function adminAuth(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('onRequest', async (request, reply) => {
    // Only protect routes under /v1/
    if (!request.url.startsWith('/v1/')) {
      return;
    }

    const authHeader = request.headers['authorization'];

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AuthenticationError('UNAUTHORIZED', 'Valid admin credentials required');
    }

    const providedKey = authHeader.slice('Bearer '.length);
    const expectedKey = fastify.config.PLATFORM_ADMIN_KEY;

    // Use constant-time comparison to prevent timing attacks
    let isValid = false;
    try {
      const providedBuf = Buffer.from(providedKey, 'utf8');
      const expectedBuf = Buffer.from(expectedKey, 'utf8');

      if (providedBuf.length === expectedBuf.length) {
        isValid = timingSafeEqual(providedBuf, expectedBuf);
      }
    } catch {
      isValid = false;
    }

    if (!isValid) {
      throw new AuthenticationError('UNAUTHORIZED', 'Valid admin credentials required');
    }
  });
}

export const adminAuthPlugin = fp(adminAuth, {
  name: 'admin-auth',
  dependencies: ['@fastify/env'],
});
