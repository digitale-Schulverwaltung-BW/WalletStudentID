import type { FastifyInstance } from 'fastify';
import { eq, and } from 'drizzle-orm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { tenantCredentials } from '../../../db/schema.js';
import type { StudentData } from '../../../db/schema.js';
import { generateApplePkpass } from '../../../lib/signers/apple.signer.js';
import { decryptFromDb } from '../../../lib/encryption.js';
import { getTheme } from '../../../services/theme.service.js';
import { AppError } from '../../../lib/errors.js';
import { appleWebServiceURL } from '../../../config.js';
import { extractApplePassToken, verifyApplePassToken } from './device-registration.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

let _wwdrPem: Buffer | null = null;
function loadWwdrPem(): Buffer {
  if (_wwdrPem !== null) return _wwdrPem;
  _wwdrPem = readFileSync(join(__dirname, '../../../../assets/wwdr-g4.pem'));
  return _wwdrPem;
}

async function latestPassRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.get<{
    Params: { passTypeId: string; serialNumber: string };
  }>(
    '/apple-wallet/v1/passes/:passTypeId/:serialNumber',
    {
      schema: {
        tags: ['Apple Wallet Callbacks'],
        params: {
          type: 'object',
          required: ['passTypeId', 'serialNumber'],
          properties: {
            passTypeId: { type: 'string' },
            serialNumber: { type: 'string' },
          },
        },
      },
    },
    async (request, reply) => {
      const { passTypeId, serialNumber } = request.params;

      const token = extractApplePassToken(request.headers.authorization);
      if (!token) return reply.code(401).send();

      const pass = await verifyApplePassToken(fastify.db, passTypeId, serialNumber, token);
      if (!pass) return reply.code(401).send();

      // LIFE-05: Voided pass check — must happen BEFORE If-Modified-Since check
      if ((pass as unknown as { status: string }).status === 'voided') {
        return reply.code(401).send();
      }

      // If-Modified-Since check — return 304 if pass hasn't changed
      const ifModifiedSince = request.headers['if-modified-since'];
      if (ifModifiedSince) {
        const sinceDate = new Date(ifModifiedSince);
        if (!isNaN(sinceDate.getTime()) && pass.updatedAt <= sinceDate) {
          return reply.code(304).send();
        }
      }

      // Load and decrypt Apple signing credential
      const [appleCred] = await fastify.db
        .select()
        .from(tenantCredentials)
        .where(
          and(
            eq(tenantCredentials.tenantId, pass.tenantId),
            eq(tenantCredentials.platform, 'apple'),
            eq(tenantCredentials.status, 'active'),
          ),
        )
        .limit(1);

      if (!appleCred) {
        throw new AppError('CREDENTIAL_NOT_FOUND', 'Apple signing credential not available', 503);
      }

      const decryptedBuf = decryptFromDb(appleCred);
      const decryptedPayload = JSON.parse(decryptedBuf.toString('utf8')) as {
        p12: string;
        passphrase: string;
      };

      const p12Buffer = Buffer.from(decryptedPayload.p12, 'base64');
      const passphrase = decryptedPayload.passphrase;
      const appleMeta = appleCred.metadata as { passTypeId: string; teamId: string };
      const passTypeIdentifier = appleMeta.passTypeId;
      const teamIdentifier = appleMeta.teamId;
      const wwdrPem = loadWwdrPem();

      const studentData = pass.studentData as StudentData;
      const theme = await getTheme(fastify.db, pass.tenantId, pass.themeId);

      const pkpassBuffer = await generateApplePkpass({
        p12Buffer,
        passphrase,
        wwdrPem,
        passTypeIdentifier,
        serialNumber: pass.id,
        teamIdentifier,
        webServiceURL: appleWebServiceURL(fastify.config),
        authenticationToken: studentData.authToken ?? pass.id,
        student: studentData,
        themeConfig: theme.config,
        images: {
          logo_url: studentData.logo_url ?? '',
          logo_2x_url: studentData.logo_2x_url,
          thumbnail_url: studentData.thumbnail_url,
          thumbnail_2x_url: studentData.thumbnail_2x_url,
          icon_url: studentData.icon_url,
          hero_url: studentData.hero_url,
        },
      });

      return reply
        .code(200)
        .header('Content-Type', 'application/vnd.apple.pkpass')
        .header('Last-Modified', pass.updatedAt.toUTCString())
        .send(pkpassBuffer);
    },
  );
}

export const latestPassRoutesPlugin = latestPassRoutes;
