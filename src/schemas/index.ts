import fp from 'fastify-plugin';
import type { FastifyInstance } from 'fastify';
import * as schemas from './responses.js';

async function responseSchemas(fastify: FastifyInstance): Promise<void> {
  for (const schema of Object.values(schemas)) {
    fastify.addSchema(schema);
  }
}

export const responseSchemasPlugin = fp(responseSchemas, { name: 'response-schemas' });
