import type { FastifyInstance, FastifyError } from 'fastify';
import fp from 'fastify-plugin';
import { AppError } from '../lib/errors.js';

async function errorHandler(fastify: FastifyInstance): Promise<void> {
  fastify.setErrorHandler(
    (error: FastifyError & Partial<AppError>, request, reply) => {
      // Case 1: Ajv validation errors
      if (error.validation) {
        const details = error.validation.map((v) => {
          const context = error.validationContext ?? 'body';
          let field: string;

          if (v.instancePath && v.instancePath.length > 0) {
            // Remove leading slash and replace remaining slashes with dots
            const path = v.instancePath.replace(/^\//, '').replace(/\//g, '.');
            field = `${context}.${path}`;
          } else if (v.params && 'missingProperty' in v.params && v.params.missingProperty) {
            field = `${context}.${v.params.missingProperty as string}`;
          } else {
            field = context;
          }

          return {
            field,
            code: (v.keyword ?? 'VALIDATION_ERROR').toUpperCase(),
            message: v.message ?? 'Validation failed',
          };
        });

        return reply.code(400).send({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Request validation failed',
            details,
          },
        });
      }

      // Case 2: AppError instances (known application errors)
      if (error instanceof AppError) {
        const response: {
          error: {
            code: string;
            message: string;
            details?: Array<{ field: string; code: string; message: string }>;
          };
        } = {
          error: {
            code: error.code,
            message: error.message,
          },
        };

        if (error.details && error.details.length > 0) {
          response.error.details = error.details;
        }

        return reply.code(error.statusCode).send(response);
      }

      // Case 3: Unknown errors
      request.log.error({ err: error }, 'Unhandled error');
      return reply.code(500).send({
        error: {
          code: 'INTERNAL_ERROR',
          message: 'An unexpected error occurred',
        },
      });
    },
  );
}

export const errorHandlerPlugin = fp(errorHandler, {
  name: 'error-handler',
});
