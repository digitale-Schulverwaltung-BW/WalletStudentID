import type { FastifyInstance } from 'fastify';
import { eq, and } from 'drizzle-orm';
import { tenantCredentials } from '../../../db/schema.js';
import type { StudentData } from '../../../db/schema.js';
import { generateApplePkpass } from '../../../lib/signers/apple.signer.js';
import { decryptFromDb } from '../../../lib/encryption.js';
import { getTheme } from '../../../services/theme.service.js';
import { AppError } from '../../../lib/errors.js';
import { appleWebServiceURL } from '../../../config.js';
import { extractApplePassToken, verifyApplePassToken } from './device-registration.js';
import { loadWwdrPem } from '../../../lib/wwdr.js';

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

      const isVoided = (pass as unknown as { status: string }).status === 'voided';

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

      const verificationId = fastify.config.VERIFICATION_ID_FIELD === 'student_shortcode'
        ? studentData.student_shortcode
        : pass.externalId;

      const pkpassBuffer = await generateApplePkpass({
        p12Buffer,
        passphrase,
        wwdrPem,
        passTypeIdentifier,
        serialNumber: pass.id,
        teamIdentifier,
        webServiceURL: appleWebServiceURL(fastify.config),
        authenticationToken: studentData.authToken ?? pass.id,
        verificationId,
        student: studentData,
        themeConfig: theme.config,
        voided: isVoided,
        images: {
          logo_url:         studentData.logo_url         ?? theme.config.images?.logo         ?? '',
          logo_2x_url:      studentData.logo_2x_url      ?? theme.config.images?.logo_2x,
          thumbnail_url:    studentData.thumbnail_url    ?? theme.config.images?.thumbnail,
          thumbnail_2x_url: studentData.thumbnail_2x_url ?? theme.config.images?.thumbnail_2x,
          strip_url:        studentData.strip_url        ?? theme.config.images?.strip,
          strip_2x_url:     studentData.strip_2x_url     ?? theme.config.images?.strip_2x,
          strip_3x_url:     studentData.strip_3x_url     ?? theme.config.images?.strip_3x,
          icon_url:         studentData.icon_url         ?? theme.config.images?.icon,
          icon_2x_url:      studentData.icon_2x_url      ?? theme.config.images?.icon_2x,
          hero_url:         studentData.hero_url         ?? theme.config.images?.hero,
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
