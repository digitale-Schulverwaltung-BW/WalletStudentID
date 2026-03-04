import { eq, and } from 'drizzle-orm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { passes, tenantCredentials } from '../db/schema.js';
import { withTenant } from '../plugins/database.js';
import { decryptFromDb } from '../lib/encryption.js';
import { getTheme } from './theme.service.js';
import { generateApplePkpass } from '../lib/signers/apple.signer.js';
import { createGooglePass } from '../lib/signers/google.signer.js';
import type { GoogleSignerOutput } from '../lib/signers/google.signer.js';
import { buildAppleDownloadUrl, LINK_TTL_SECONDS } from '../lib/link-tokens.js';
import { AppError, NotFoundError } from '../lib/errors.js';
import type { Database } from '../plugins/database.js';

// ---------------------------------------------------------------------------
// Module-level WWDR PEM cache (loaded once at module startup)
// ---------------------------------------------------------------------------

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

let _wwdrPem: Buffer | null = null;

function loadWwdrPem(): Buffer {
  if (_wwdrPem !== null) return _wwdrPem;
  _wwdrPem = readFileSync(join(__dirname, '../assets/wwdr-g4.pem'));
  return _wwdrPem;
}

// ---------------------------------------------------------------------------
// Exported types
// ---------------------------------------------------------------------------

export interface CreatePassInput {
  themeId:    string;   // UUID of tenant's theme
  externalId: string;   // caller-provided idempotency key
  student: {
    first_name: string;
    last_name: string;
    student_shortcode: string;
    birthdate: string;
    valid_from: string;
    valid_until: string;
    school_name: string;
    school_url: string;
    verification_url: string;
  };
  // Optional image URL overrides (theme defaults used as fallback)
  logo_url?:         string;
  logo_2x_url?:      string;
  thumbnail_url?:    string;
  thumbnail_2x_url?: string;
  icon_url?:         string;
  hero_url?:         string;
}

export interface PassResponse {
  id:              string;
  external_id:     string;
  apple_pass_url:  string | null;
  google_save_url: string | null;
  apple_error?:    { code: string; message: string };
  google_error?:   { code: string; message: string };
  warnings?:       string[];
  expires_at:      string;  // ISO 8601 — when links expire
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/** Extract { code, message } from a thrown error (AppError or unknown) */
function extractError(reason: unknown): { code: string; message: string } {
  if (reason instanceof AppError) {
    return { code: reason.code, message: reason.message };
  }
  return { code: 'UNKNOWN', message: String(reason) };
}

/** Compare two student snapshots by field values */
function studentDataDiffers(
  stored: Record<string, unknown>,
  incoming: CreatePassInput['student'],
): boolean {
  const fields: Array<keyof CreatePassInput['student']> = [
    'first_name', 'last_name', 'student_shortcode', 'birthdate',
    'valid_from', 'valid_until', 'school_name', 'school_url', 'verification_url',
  ];
  return fields.some((f) => stored[f] !== incoming[f]);
}

// ---------------------------------------------------------------------------
// createPass — main orchestration function
// ---------------------------------------------------------------------------

export async function createPass(
  db: FastifyInstance['db'],
  config: FastifyInstance['config'],
  input: CreatePassInput,
  tenantId: string,
): Promise<PassResponse> {

  // ------------------------------------------------------------------
  // Step 1 — Idempotency check
  // ------------------------------------------------------------------
  const existingRows = await withTenant(db, tenantId, async (tx) => {
    return tx.select().from(passes)
      .where(and(eq(passes.tenantId, tenantId), eq(passes.externalId, input.externalId)))
      .limit(1);
  });

  if (existingRows.length > 0) {
    const existing = existingRows[0];
    const warnings: string[] = [];

    // Compare stored student snapshot vs incoming data
    const storedStudent = existing.studentData as unknown as Record<string, unknown>;
    if (studentDataDiffers(storedStudent, input.student)) {
      warnings.push('Student data in request differs from stored snapshot. Stored data returned.');
    }

    // Generate fresh links regardless of expiry (always refresh TTL)
    const newExpiry = new Date(Date.now() + LINK_TTL_SECONDS * 1000);

    // Build fresh Apple download URL
    const applePassUrl = existing.appleStatus === 'success'
      ? buildAppleDownloadUrl(existing.id, config.BASE_URL, config.LINK_SIGNING_SECRET)
      : null;

    // Regenerate Google JWT save link from stored object ID
    let googleSaveUrl: string | null = null;
    if (existing.googleStatus === 'success' && existing.googleObjectId) {
      // Re-sign JWT with same objectId for fresh 15-min window
      // We need the service account credentials for this
      const googleCreds = await loadGoogleCredentials(db, tenantId);
      if (googleCreds) {
        const jwt = await import('jsonwebtoken');
        const claims = {
          iss: googleCreds.serviceAccountEmail,
          aud: 'google',
          typ: 'savetowallet',
          iat: Math.floor(Date.now() / 1000),
          origins: [] as string[],
          payload: {
            genericObjects: [{ id: existing.googleObjectId }],
          },
        };
        const token = jwt.default.sign(claims, googleCreds.serviceAccountPrivateKey, { algorithm: 'RS256' });
        googleSaveUrl = `https://pay.google.com/gp/v/save/${token}`;
      }
    }

    // Update linksExpireAt in DB
    await withTenant(db, tenantId, async (tx) => {
      await tx.update(passes)
        .set({ linksExpireAt: newExpiry, updatedAt: new Date() })
        .where(eq(passes.id, existing.id));
    });

    const response: PassResponse = {
      id:              existing.id,
      external_id:     existing.externalId,
      apple_pass_url:  applePassUrl,
      google_save_url: googleSaveUrl,
      expires_at:      newExpiry.toISOString(),
    };

    const storedAppleError = existing.appleError as { code: string; message: string } | null;
    const storedGoogleError = existing.googleError as { code: string; message: string } | null;
    if (storedAppleError)  response.apple_error  = storedAppleError;
    if (storedGoogleError) response.google_error = storedGoogleError;
    if (warnings.length > 0) response.warnings = warnings;

    return response;
  }

  // ------------------------------------------------------------------
  // Step 2 — Fetch theme and credentials (new pass only)
  // ------------------------------------------------------------------
  const theme = await getTheme(db, tenantId, input.themeId);

  // Load Apple credential
  const appleCredRow = await withTenant(db, tenantId, async (tx) => {
    const rows = await tx.select().from(tenantCredentials)
      .where(and(
        eq(tenantCredentials.tenantId, tenantId),
        eq(tenantCredentials.platform, 'apple'),
        eq(tenantCredentials.status, 'active'),
      ))
      .limit(1);
    return rows[0] ?? null;
  });

  if (!appleCredRow) {
    throw new AppError('APPLE_CREDENTIAL_NOT_FOUND', 'No active Apple credential found for this tenant', 422);
  }

  // Decrypt Apple p12 payload
  const appleDecrypted = decryptFromDb(appleCredRow).toString('utf8');
  const applePayload = JSON.parse(appleDecrypted) as { p12: string; passphrase: string };
  const p12Buffer = Buffer.from(applePayload.p12, 'base64');
  const passphrase = applePayload.passphrase;

  // Get Apple pass type metadata from credential metadata
  const appleMeta = appleCredRow.metadata as { passTypeId: string; teamId: string };
  const passTypeIdentifier = appleMeta.passTypeId;
  const teamIdentifier = appleMeta.teamId;

  // Load Google credential
  const googleCredRow = await withTenant(db, tenantId, async (tx) => {
    const rows = await tx.select().from(tenantCredentials)
      .where(and(
        eq(tenantCredentials.tenantId, tenantId),
        eq(tenantCredentials.platform, 'google'),
        eq(tenantCredentials.status, 'active'),
      ))
      .limit(1);
    return rows[0] ?? null;
  });

  if (!googleCredRow) {
    throw new AppError('GOOGLE_CREDENTIAL_NOT_FOUND', 'No active Google credential found for this tenant', 422);
  }

  // Decrypt Google service account JSON
  const googleDecrypted = decryptFromDb(googleCredRow).toString('utf8');
  const googleServiceAccount = JSON.parse(googleDecrypted) as {
    client_email: string;
    private_key: string;
  };
  const serviceAccountEmail = googleServiceAccount.client_email;
  const serviceAccountPrivateKey = googleServiceAccount.private_key;

  // ------------------------------------------------------------------
  // Step 3 — Resolve image URLs
  // ThemeConfig.images uses flat structure: { logo, hero, thumbnail, icon }
  // Plan spec references apple.logo/google.hero but actual schema is flat.
  // ------------------------------------------------------------------
  const resolvedImageUrls: {
    logo_url?: string;
    logo_2x_url?: string;
    thumbnail_url?: string;
    thumbnail_2x_url?: string;
    icon_url?: string;
    hero_url?: string;
  } = {
    logo_url:         input.logo_url         ?? theme.config.images?.logo         ?? undefined,
    logo_2x_url:      input.logo_2x_url      ?? undefined,
    thumbnail_url:    input.thumbnail_url    ?? theme.config.images?.thumbnail     ?? undefined,
    thumbnail_2x_url: input.thumbnail_2x_url ?? undefined,
    icon_url:         input.icon_url         ?? theme.config.images?.icon          ?? undefined,
    hero_url:         input.hero_url         ?? theme.config.images?.hero          ?? undefined,
  };

  // Strip undefined keys so JSONB stays clean
  (Object.keys(resolvedImageUrls) as Array<keyof typeof resolvedImageUrls>).forEach((k) => {
    if (resolvedImageUrls[k] === undefined) {
      delete resolvedImageUrls[k];
    }
  });

  // ------------------------------------------------------------------
  // Step 4 — Generate UUID for new pass (PASS-10: never derived from student data)
  // ------------------------------------------------------------------
  const passUuid = randomUUID();
  const authToken = randomUUID();

  // ------------------------------------------------------------------
  // Step 5 — Run both signers in parallel (PASS-03, PASS-04)
  // ------------------------------------------------------------------
  const [appleResult, googleResult] = await Promise.allSettled([
    generateApplePkpass({
      p12Buffer,
      passphrase,
      wwdrPem: loadWwdrPem(),
      passTypeIdentifier,
      serialNumber: passUuid,
      teamIdentifier,
      webServiceURL: config.APPLE_WALLET_WEB_SERVICE_URL,
      authenticationToken: authToken,
      student: input.student,
      themeConfig: theme.config,
      images: resolvedImageUrls as { logo_url: string; logo_2x_url?: string; thumbnail_url?: string; thumbnail_2x_url?: string; icon_url?: string; hero_url?: string },
    }),
    createGooglePass({
      serviceAccountEmail,
      serviceAccountPrivateKey,
      issuerId: config.GOOGLE_WALLET_ISSUER_ID,
      tenantId,
      themeId: input.themeId,
      passUuid,
      student: input.student,
      themeConfig: theme.config,
    }),
  ]);

  // ------------------------------------------------------------------
  // Step 6 — Evaluate results (PASS-04)
  // ------------------------------------------------------------------
  const appleSuccess = appleResult.status === 'fulfilled';
  const googleSuccess = googleResult.status === 'fulfilled';

  if (!appleSuccess && !googleSuccess) {
    // Both platforms failed — throw to produce HTTP 500
    const appleErr = extractError((appleResult as PromiseRejectedResult).reason);
    const googleErr = extractError((googleResult as PromiseRejectedResult).reason);
    throw new AppError(
      'BOTH_PLATFORMS_FAILED',
      'Pass generation failed on all platforms',
      500,
      [
        { field: 'apple',  code: appleErr.code,  message: appleErr.message },
        { field: 'google', code: googleErr.code, message: googleErr.message },
      ],
    );
  }

  const appleError  = !appleSuccess
    ? extractError((appleResult as PromiseRejectedResult).reason)
    : undefined;
  const googleError = !googleSuccess
    ? extractError((googleResult as PromiseRejectedResult).reason)
    : undefined;
  const googleOutput = googleSuccess
    ? (googleResult as PromiseFulfilledResult<GoogleSignerOutput>).value
    : undefined;

  // ------------------------------------------------------------------
  // Step 7 — Persist pass record
  // ------------------------------------------------------------------
  const linksExpireAt = new Date(Date.now() + LINK_TTL_SECONDS * 1000);

  await withTenant(db, tenantId, async (tx) => {
    await tx.insert(passes).values({
      id:           passUuid,
      tenantId,
      themeId:      input.themeId,
      externalId:   input.externalId,
      // CRITICAL: spread resolvedImageUrls into the snapshot so the download
      // endpoint can regenerate the .pkpass without re-resolving theme defaults.
      studentData:  { ...input.student, authToken, ...resolvedImageUrls },
      appleStatus:  appleSuccess  ? 'success' : 'failed',
      googleStatus: googleSuccess ? 'success' : 'failed',
      appleError:   appleError  ?? null,
      googleError:  googleError ?? null,
      googleObjectId: googleOutput?.objectId ?? null,
      linksExpireAt,
      updatedAt: new Date(),
    });
  });

  // ------------------------------------------------------------------
  // Step 8 — Build and return response (LIFE-01)
  // ------------------------------------------------------------------
  const applePassUrl = appleSuccess
    ? buildAppleDownloadUrl(passUuid, config.BASE_URL, config.LINK_SIGNING_SECRET)
    : null;
  const googleSaveUrl = googleSuccess ? googleOutput!.saveUrl : null;

  const response: PassResponse = {
    id:              passUuid,
    external_id:     input.externalId,
    apple_pass_url:  applePassUrl,
    google_save_url: googleSaveUrl,
    expires_at:      linksExpireAt.toISOString(),
  };

  if (appleError)  response.apple_error  = appleError;
  if (googleError) response.google_error = googleError;

  return response;
}

// ---------------------------------------------------------------------------
// getPass — retrieve existing pass with refreshed links
// ---------------------------------------------------------------------------

export async function getPass(
  db: FastifyInstance['db'],
  passId: string,
  tenantId: string,
  config: FastifyInstance['config'],
): Promise<PassResponse> {
  const rows = await withTenant(db, tenantId, async (tx) => {
    return tx.select().from(passes)
      .where(and(eq(passes.id, passId), eq(passes.tenantId, tenantId)))
      .limit(1);
  });

  if (rows.length === 0) {
    throw new NotFoundError('PASS_NOT_FOUND', 'Pass not found');
  }

  const existing = rows[0];
  const newExpiry = new Date(Date.now() + LINK_TTL_SECONDS * 1000);

  // Generate fresh Apple download URL
  const applePassUrl = existing.appleStatus === 'success'
    ? buildAppleDownloadUrl(existing.id, config.BASE_URL, config.LINK_SIGNING_SECRET)
    : null;

  // Regenerate Google JWT save link from stored object ID
  let googleSaveUrl: string | null = null;
  if (existing.googleStatus === 'success' && existing.googleObjectId) {
    const googleCreds = await loadGoogleCredentials(db as Database, tenantId);
    if (googleCreds) {
      const jwt = await import('jsonwebtoken');
      const claims = {
        iss: googleCreds.serviceAccountEmail,
        aud: 'google',
        typ: 'savetowallet',
        iat: Math.floor(Date.now() / 1000),
        origins: [] as string[],
        payload: {
          genericObjects: [{ id: existing.googleObjectId }],
        },
      };
      const token = jwt.default.sign(claims, googleCreds.serviceAccountPrivateKey, { algorithm: 'RS256' });
      googleSaveUrl = `https://pay.google.com/gp/v/save/${token}`;
    }
  }

  // Update linksExpireAt in DB
  await withTenant(db, tenantId, async (tx) => {
    await tx.update(passes)
      .set({ linksExpireAt: newExpiry, updatedAt: new Date() })
      .where(eq(passes.id, existing.id));
  });

  const storedAppleError = existing.appleError as { code: string; message: string } | null;
  const storedGoogleError = existing.googleError as { code: string; message: string } | null;

  const response: PassResponse = {
    id:              existing.id,
    external_id:     existing.externalId,
    apple_pass_url:  applePassUrl,
    google_save_url: googleSaveUrl,
    expires_at:      newExpiry.toISOString(),
  };

  if (storedAppleError)  response.apple_error  = storedAppleError;
  if (storedGoogleError) response.google_error = storedGoogleError;

  return response;
}

// ---------------------------------------------------------------------------
// Internal helper: load Google credentials for JWT re-signing
// ---------------------------------------------------------------------------

type LoadedGoogleCredentials = {
  serviceAccountEmail: string;
  serviceAccountPrivateKey: string;
} | null;

async function loadGoogleCredentials(
  db: Database,
  tenantId: string,
): Promise<LoadedGoogleCredentials> {
  try {
    const rows = await withTenant(db, tenantId, async (tx) => {
      return tx.select().from(tenantCredentials)
        .where(and(
          eq(tenantCredentials.tenantId, tenantId),
          eq(tenantCredentials.platform, 'google'),
          eq(tenantCredentials.status, 'active'),
        ))
        .limit(1);
    });

    if (rows.length === 0) return null;

    const decrypted = decryptFromDb(rows[0]).toString('utf8');
    const sa = JSON.parse(decrypted) as { client_email: string; private_key: string };
    return { serviceAccountEmail: sa.client_email, serviceAccountPrivateKey: sa.private_key };
  } catch {
    return null;
  }
}
