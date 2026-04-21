import type { FastifyInstance } from 'fastify';
import fp from 'fastify-plugin';
import { eq, and, isNull } from 'drizzle-orm';
import { passes, tenantCredentials } from '../../db/schema.js';
import type { StudentData } from '../../db/schema.js';
import { verifyDownloadToken } from '../../lib/link-tokens.js';
import { decryptFromDb } from '../../lib/encryption.js';
import { generateApplePkpass } from '../../lib/signers/apple.signer.js';
import { getTheme } from '../../services/theme.service.js';
import type { ThemeConfig } from '../../lib/renderers/types.js';
import { AppError } from '../../lib/errors.js';
import { appleWebServiceURL } from '../../config.js';
import { loadWwdrPem } from '../../lib/wwdr.js';

// ---------------------------------------------------------------------------
// Route schema (Ajv)
// ---------------------------------------------------------------------------

const downloadSchema = {
  params: {
    type: 'object',
    required: ['id'],
    properties: { id: { type: 'string', format: 'uuid' } },
  },
  querystring: {
    type: 'object',
    required: ['token'],
    properties: { token: { type: 'string', minLength: 1 } },
  },
};

// ---------------------------------------------------------------------------
// Helper: resolve image URLs from stored student snapshot
// ---------------------------------------------------------------------------

function resolveImagesFromSnapshot(
  studentData: StudentData,
  themeImages?: ThemeConfig['images'],
): {
  logo_url: string;
  logo_2x_url?: string;
  thumbnail_url?: string;
  thumbnail_2x_url?: string;
  strip_url?: string;
  strip_2x_url?: string;
  strip_3x_url?: string;
  icon_url?: string;
  icon_2x_url?: string;
  hero_url?: string;
} {
  // Snapshot URLs were resolved at creation time. Fall back to current theme images
  // for any fields absent from the snapshot (e.g. thumbnail added to theme after pass creation).
  return {
    logo_url:         studentData.logo_url         ?? themeImages?.logo         ?? '',
    logo_2x_url:      studentData.logo_2x_url      ?? themeImages?.logo_2x,
    thumbnail_url:    studentData.thumbnail_url    ?? themeImages?.thumbnail,
    thumbnail_2x_url: studentData.thumbnail_2x_url ?? themeImages?.thumbnail_2x,
    strip_url:        studentData.strip_url        ?? themeImages?.strip,
    strip_2x_url:     studentData.strip_2x_url     ?? themeImages?.strip_2x,
    strip_3x_url:     studentData.strip_3x_url     ?? themeImages?.strip_3x,
    icon_url:         studentData.icon_url         ?? themeImages?.icon,
    icon_2x_url:      studentData.icon_2x_url      ?? themeImages?.icon_2x,
    hero_url:         studentData.hero_url         ?? themeImages?.hero,
  };
}

// ---------------------------------------------------------------------------
// Route plugin
// ---------------------------------------------------------------------------

async function passDownloadRoutes(fastify: FastifyInstance): Promise<void> {
  // No tenantAuth — HMAC token is the auth mechanism for download.
  // The admin-auth plugin already excludes /v1/passes (covers this endpoint too).

  fastify.get(
    '/v1/passes/:id/apple.pkpass',
    { schema: downloadSchema },
    async (request, reply) => {
      const { id: passId } = request.params as { id: string };
      const { token } = request.query as { token: string };

      // ------------------------------------------------------------------
      // Step 1: Verify HMAC token (expiry + integrity)
      // ------------------------------------------------------------------
      const { valid, passId: tokenPassId } = verifyDownloadToken(token, fastify.config.LINK_SIGNING_SECRET);

      // Token's passId must match the URL param (prevents token-swapping attacks)
      if (!valid || tokenPassId !== passId) {
        throw new AppError('EXPIRED_LINK', 'This download link has expired or is invalid', 410);
      }

      // ------------------------------------------------------------------
      // Step 2: Load stored student snapshot from DB
      // Direct DB query WITHOUT withTenant (no tenant context in this request).
      // The HMAC token is the security boundary here.
      // ------------------------------------------------------------------
      const [passRecord] = await fastify.db
        .select()
        .from(passes)
        .where(eq(passes.id, passId))
        .limit(1);

      if (!passRecord) {
        throw new AppError('EXPIRED_LINK', 'This download link has expired or is invalid', 410);
      }

      // LIFE-05: Voided pass check — return 410 EXPIRED_LINK (same as expired token)
      if (passRecord.status === 'voided') {
        throw new AppError('EXPIRED_LINK', 'This link is no longer valid.', 410);
      }

      if (passRecord.appleStatus !== 'success') {
        throw new AppError('APPLE_PASS_UNAVAILABLE', 'Apple pass was not successfully generated', 422);
      }

      // ------------------------------------------------------------------
      // Step 3: Load tenant Apple credentials for signing
      // ------------------------------------------------------------------
      const passUuid = passRecord.id;
      const tenantId = passRecord.tenantId;
      const studentData = passRecord.studentData as StudentData & { authToken?: string };

      // Load Apple credential (admin-level query — token auth is the guard, not tenantAuth)
      const [credential] = await fastify.db
        .select()
        .from(tenantCredentials)
        .where(and(
          eq(tenantCredentials.tenantId, tenantId),
          eq(tenantCredentials.platform, 'apple'),
          eq(tenantCredentials.status, 'active'),
        ))
        .limit(1);

      if (!credential) {
        throw new AppError('CREDENTIAL_NOT_FOUND', 'Apple signing credential not available', 503);
      }

      // Decrypt using decryptFromDb() — credential stores p12+passphrase as JSON,
      // and passTypeIdentifier/teamIdentifier in metadata.
      const decryptedBuf = decryptFromDb(credential);
      const decryptedPayload = JSON.parse(decryptedBuf.toString('utf8')) as {
        p12: string;
        passphrase: string;
      };

      const p12Buffer = Buffer.from(decryptedPayload.p12, 'base64');
      const passphrase = decryptedPayload.passphrase;

      // Extract Apple-specific fields from credential metadata
      const appleMeta = credential.metadata as { passTypeId: string; teamId: string };
      const passTypeIdentifier = appleMeta.passTypeId;
      const teamIdentifier = appleMeta.teamId;

      const wwdrPem = loadWwdrPem();

      // ------------------------------------------------------------------
      // Step 4: Re-generate .pkpass on demand (PASS-07 — never stored on disk)
      // ------------------------------------------------------------------
      const theme = await getTheme(fastify.db, tenantId, passRecord.themeId);

      const verificationId = fastify.config.VERIFICATION_ID_FIELD === 'student_shortcode'
        ? studentData.student_shortcode
        : passRecord.externalId;

      const pkpassBuffer = await generateApplePkpass({
        p12Buffer,
        passphrase,
        wwdrPem,
        passTypeIdentifier,
        serialNumber:        passUuid,
        teamIdentifier,
        webServiceURL:       appleWebServiceURL(fastify.config),
        authenticationToken: studentData.authToken ?? passUuid,
        verificationId,
        student:             studentData,
        themeConfig:         theme.config,
        images:              resolveImagesFromSnapshot(studentData, theme.config.images),
      });

      // ------------------------------------------------------------------
      // Step 5: Record first apple_downloaded_at timestamp (fire-and-forget)
      // Only set on first download (WHERE apple_downloaded_at IS NULL).
      // ------------------------------------------------------------------
      void fastify.db
        .update(passes)
        .set({ appleDownloadedAt: new Date() })
        .where(and(eq(passes.id, passId), isNull(passes.appleDownloadedAt)))
        .catch((err: unknown) => {
          console.error('[passes-download] Failed to record apple_downloaded_at:', err);
        });

      // ------------------------------------------------------------------
      // Step 6: Stream .pkpass binary (RESEARCH.md serving pattern)
      // ------------------------------------------------------------------
      return reply
        .header('Content-Type', 'application/vnd.apple.pkpass')
        .header('Content-Disposition', `attachment; filename="${passUuid}.pkpass"`)
        .send(pkpassBuffer);
    },
  );
}

export default fp(passDownloadRoutes, { name: 'pass-download-routes', dependencies: ['database'] });
