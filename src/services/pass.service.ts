import { eq, and, ne } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { passes, tenantCredentials } from '../db/schema.js';
import type { StudentData } from '../db/schema.js';
import { withTenant } from '../plugins/database.js';
import { decryptFromDb } from '../lib/encryption.js';
import { getTheme } from './theme.service.js';
import { generateApplePkpass } from '../lib/signers/apple.signer.js';
import { createGooglePass, walletPatch, buildClassTemplateInfo } from '../lib/signers/google.signer.js';
import type { GoogleSignerOutput } from '../lib/signers/google.signer.js';
import { buildAppleDownloadUrl, LINK_TTL_SECONDS } from '../lib/link-tokens.js';
import { appleWebServiceURL, googleCallbackURL } from '../config.js';
import { AppError, NotFoundError } from '../lib/errors.js';
import type { Database } from '../plugins/database.js';
import { apnsService } from './apns.service.js';
import type { ThemeConfig, StudentFieldName } from '../lib/renderers/types.js';
import { resolveFieldKey, resolveFieldLabel, resolveFieldValue, interpolateTemplate } from '../lib/renderers/types.js';
import { JWT } from 'google-auth-library';
import { formatDateMmYyyy, formatDateDdMmYyyy } from '../lib/date-utils.js';
import { loadWwdrPem } from '../lib/wwdr.js';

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
    short_id: string;
    birthdate: string;
    valid_from: string;
    valid_until: string;
    school_name: string;
    school_url: string;
    verification_url: string;
  };
  // Optional image URL overrides — supply @3x source; lower resolutions auto-generated
  logo_url?:      string;
  thumbnail_url?: string;
  strip_url?:     string;
  icon_url?:      string;
  hero_url?:      string;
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
  status:          'active' | 'voided' | 'expired';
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
    'first_name', 'last_name', 'student_shortcode', 'short_id', 'birthdate',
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
      .where(and(
        eq(passes.tenantId, tenantId),
        eq(passes.externalId, input.externalId),
        ne(passes.status, 'voided'),
      ))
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
      ? buildAppleDownloadUrl(existing.id, config.DOWNLOAD_URL, config.LINK_SIGNING_SECRET)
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
      status:          (existing.status as 'active' | 'voided' | 'expired') ?? 'active',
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
    thumbnail_url?: string;
    strip_url?: string;
    icon_url?: string;
    hero_url?: string;
  } = {
    logo_url:      input.logo_url      ?? theme.config.images?.logo      ?? undefined,
    thumbnail_url: input.thumbnail_url ?? theme.config.images?.thumbnail ?? undefined,
    strip_url:     input.strip_url     ?? theme.config.images?.strip     ?? undefined,
    icon_url:      input.icon_url      ?? theme.config.images?.icon      ?? undefined,
    hero_url:      input.hero_url      ?? theme.config.images?.hero      ?? undefined,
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
  // Step 5 — Resolve verification ID for barcode QR code
  // ------------------------------------------------------------------
  const verificationId = config.VERIFICATION_ID_FIELD === 'student_shortcode'
    ? input.student.student_shortcode
    : input.externalId;

  // ------------------------------------------------------------------
  // Step 6 — Run both signers in parallel (PASS-03, PASS-04)
  // ------------------------------------------------------------------
  const [appleResult, googleResult] = await Promise.allSettled([
    generateApplePkpass({
      p12Buffer,
      passphrase,
      wwdrPem: loadWwdrPem(),
      passTypeIdentifier,
      serialNumber: passUuid,
      teamIdentifier,
      webServiceURL: appleWebServiceURL(config),
      authenticationToken: authToken,
      verificationId,
      student: input.student,
      themeConfig: theme.config,
      images: resolvedImageUrls as { logo_url: string; thumbnail_url?: string; strip_url?: string; icon_url?: string; hero_url?: string },
    }),
    createGooglePass({
      serviceAccountEmail,
      serviceAccountPrivateKey,
      issuerId: config.GOOGLE_WALLET_ISSUER_ID,
      tenantId,
      themeId: input.themeId,
      passUuid,
      verificationId,
      student: input.student,
      themeConfig: theme.config,
      callbackUrl: googleCallbackURL(config),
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
    ? buildAppleDownloadUrl(passUuid, config.DOWNLOAD_URL, config.LINK_SIGNING_SECRET)
    : null;
  const googleSaveUrl = googleSuccess ? googleOutput!.saveUrl : null;

  const response: PassResponse = {
    id:              passUuid,
    external_id:     input.externalId,
    apple_pass_url:  applePassUrl,
    google_save_url: googleSaveUrl,
    expires_at:      linksExpireAt.toISOString(),
    status:          'active',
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
    ? buildAppleDownloadUrl(existing.id, config.DOWNLOAD_URL, config.LINK_SIGNING_SECRET)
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
    status:          (existing.status as 'active' | 'voided' | 'expired') ?? 'active',
  };

  if (storedAppleError)  response.apple_error  = storedAppleError;
  if (storedGoogleError) response.google_error = storedGoogleError;

  return response;
}

// ---------------------------------------------------------------------------
// getPassByExternalId — look up pass by caller-provided external_id
// ---------------------------------------------------------------------------

export async function getPassByExternalId(
  db: FastifyInstance['db'],
  externalId: string,
  tenantId: string,
) {
  const rows = await withTenant(db, tenantId, async (tx) => {
    return tx.select({
      id:           passes.id,
      status:       passes.status,
      externalId:   passes.externalId,
      appleStatus:  passes.appleStatus,
      googleStatus: passes.googleStatus,
      createdAt:    passes.createdAt,
    }).from(passes)
      .where(and(
        eq(passes.tenantId, tenantId),
        eq(passes.externalId, externalId),
        ne(passes.status, 'voided'),
      ))
      .limit(1);
  });

  if (rows.length === 0) {
    throw new NotFoundError('PASS_NOT_FOUND', 'No active pass found for this external_id');
  }

  const row = rows[0];
  return {
    id:            row.id,
    status:        row.status,
    external_id:   row.externalId,
    apple_status:  row.appleStatus,
    google_status: row.googleStatus,
    created_at:    row.createdAt?.toISOString() ?? null,
  };
}

// ---------------------------------------------------------------------------
// Internal helper: load Google credentials for JWT re-signing
// ---------------------------------------------------------------------------

type LoadedGoogleCredentials = {
  serviceAccountEmail: string;
  serviceAccountPrivateKey: string;
} | null;

// ---------------------------------------------------------------------------
// Internal: rebuild textModulesData for Google PATCH (mirrors google.signer.ts)
// Must send COMPLETE array — partial arrays overwrite and lose existing modules.
// ---------------------------------------------------------------------------

function buildTextModulesForPatch(
  data: Record<StudentFieldName, string>,
  themeConfig: ThemeConfig,
): Array<{ id: string; header: string; body: string }> {
  const modules: Array<{ id: string; header: string; body: string }> = [];
  const gp = themeConfig.google_positions;

  if (gp) {
    // google_positions path — IDs must match those set at class creation (gw_r{row}_{col} / gw_d_{idx})
    (gp.rows ?? []).forEach((row, r) => {
      row.forEach((f, c) => {
        modules.push({ id: `gw_r${r}_${c}`, header: resolveFieldLabel(f), body: resolveFieldValue(f, data) });
      });
    });
    (gp.details ?? []).forEach((f, i) => {
      modules.push({ id: `gw_d_${i}`, header: resolveFieldLabel(f), body: resolveFieldValue(f, data) });
    });
  } else {
    (themeConfig.positions.secondary ?? []).forEach((f, i) => {
      modules.push({ id: resolveFieldKey(f, i, 'secondary'), header: resolveFieldLabel(f), body: resolveFieldValue(f, data) });
    });
    (themeConfig.positions.auxiliary ?? []).forEach((f, i) => {
      modules.push({ id: resolveFieldKey(f, i, 'auxiliary'), header: resolveFieldLabel(f), body: resolveFieldValue(f, data) });
    });
    (themeConfig.positions.back ?? []).forEach((f, i) => {
      modules.push({ id: `back_${resolveFieldKey(f, i, 'back')}`, header: resolveFieldLabel(f), body: resolveFieldValue(f, data) });
    });
  }

  if (themeConfig.barcode_alt_text) {
    modules.push({ id: 'barcode_label', header: '', body: interpolateTemplate(themeConfig.barcode_alt_text, data) });
  }

  return modules;
}

// ---------------------------------------------------------------------------
// pushPassToDevices — push a pass update to Apple and Google devices
// ---------------------------------------------------------------------------

/**
 * Push a pass update to Apple and Google devices. Does NOT modify student data.
 * Touches updatedAt only after successful push.
 * Throws AppError('PASS_VOIDED') if pass is voided.
 */
export async function pushPassToDevices(
  db: FastifyInstance['db'],
  pass: typeof passes.$inferSelect,
  tenantId: string,
  config: FastifyInstance['config'],
  themeConfig: ThemeConfig,
): Promise<void> {
  if (pass.status === 'voided') {
    throw new AppError('PASS_VOIDED', 'Pass is voided and cannot be pushed', 409);
  }

  const studentData = pass.studentData as StudentData;
  let pushed = false;

  // Google walletPatch with full object fields
  if (pass.googleStatus === 'success' && pass.googleObjectId) {
    const googleCreds = await loadGoogleCredentials(db as Database, tenantId);
    if (googleCreds) {
      const jwtClient = new JWT({
        email: googleCreds.serviceAccountEmail,
        key: googleCreds.serviceAccountPrivateKey,
        scopes: ['https://www.googleapis.com/auth/wallet_object.issuer'],
      });
      await jwtClient.authorize();
      const accessToken = jwtClient.credentials.access_token!;

      // Build student data record for field resolution
      const sd = studentData as CreatePassInput['student'];
      const data: Record<StudentFieldName, string> = {
        first_name:        sd.first_name,
        last_name:         sd.last_name,
        student_shortcode: sd.student_shortcode,
        short_id:          sd.short_id,
        birthdate:         sd.birthdate,
        birthdate_de:      formatDateDdMmYyyy(sd.birthdate),
        valid_from:        sd.valid_from,
        valid_until:       sd.valid_until,
        valid_from_short:  formatDateMmYyyy(sd.valid_from),
        valid_until_short: formatDateMmYyyy(sd.valid_until),
        school_name:       sd.school_name,
        school_url:        sd.school_url,
      };

      // Resolve header/subheader (mirrors createGooglePass logic)
      const gp = themeConfig.google_positions;
      let headerValue: string;
      let subheaderValue: string | undefined;
      if (gp) {
        headerValue    = (gp.header    ? resolveFieldValue(gp.header,    data) : '') || sd.school_name;
        subheaderValue = (gp.subheader ? resolveFieldValue(gp.subheader, data) : '') || undefined;
      } else {
        const headerFields = themeConfig.positions.header ?? [];
        headerValue    = (headerFields[0] ? resolveFieldValue(headerFields[0], data) : '') || sd.school_name;
        subheaderValue = themeConfig.positions.primary?.[0]
          ? resolveFieldValue(themeConfig.positions.primary[0], data) || undefined
          : undefined;
      }

      const lv = (v: string) => ({ defaultValue: { language: 'en', value: v } });
      const textModulesData = buildTextModulesForPatch(data, themeConfig);
      const verificationId = config.VERIFICATION_ID_FIELD === 'student_shortcode'
        ? sd.student_shortcode
        : (pass as unknown as { externalId: string }).externalId;

      await walletPatch(
        `/genericObject/${encodeURIComponent(pass.googleObjectId)}`,
        accessToken,
        {
          header:    headerValue    ? lv(headerValue)    : null,
          subheader: subheaderValue ? lv(subheaderValue) : null,
          textModulesData: textModulesData.length > 0 ? textModulesData : undefined,
          barcode: {
            type:  'QR_CODE',
            value: `${sd.verification_url}/${verificationId}`,
          },
          validTimeInterval: { end: { date: sd.valid_until } },
          hexBackgroundColor: themeConfig.colors.background,
          ...(themeConfig.colors.foreground ? { hexFontColor: themeConfig.colors.foreground } : {}),
          logo: themeConfig.images?.icon
            ? { sourceUri: { uri: themeConfig.images.icon }, contentDescription: lv('Logo') }
            : null,
          heroImage: themeConfig.images?.hero
            ? { sourceUri: { uri: themeConfig.images.hero }, contentDescription: lv('Card Image') }
            : null,
        },
      );

      // Also patch the GenericClass to keep classTemplateInfo in sync with the current theme
      const classId = `${config.GOOGLE_WALLET_ISSUER_ID}.${tenantId}.${pass.themeId}`;
      const rowIds = themeConfig.google_positions?.rows
        ? themeConfig.google_positions.rows.map((row, r) => row.map((_f, c) => `gw_r${r}_${c}`))
        : undefined;
      const classTemplateInfo = buildClassTemplateInfo(!!themeConfig.barcode_alt_text, rowIds);
      const callbackUrl = googleCallbackURL(config);
      const classPatchBody: Record<string, unknown> = {};
      if (callbackUrl) classPatchBody.callbackOptions = { url: callbackUrl };
      if (classTemplateInfo) classPatchBody.classTemplateInfo = classTemplateInfo;
      if (themeConfig.colors.foreground) classPatchBody.hexFontColor = themeConfig.colors.foreground;
      if (Object.keys(classPatchBody).length > 0) {
        await walletPatch(`/genericClass/${encodeURIComponent(classId)}`, accessToken, classPatchBody);
      }

      pushed = true;
    }
  }

  // APNs push
  if (pass.appleStatus === 'success') {
    const [apnsCred] = await (db as Database)
      .select()
      .from(tenantCredentials)
      .where(and(
        eq(tenantCredentials.tenantId, tenantId),
        eq(tenantCredentials.platform, 'apple-apns'),
        eq(tenantCredentials.status, 'active'),
      ))
      .limit(1);

    if (apnsCred) {
      const decryptedBuf = decryptFromDb(apnsCred);
      const p8KeyBase64 = decryptedBuf.toString('utf8');
      const p8Key = Buffer.from(p8KeyBase64, 'base64');
      const apnsMeta = apnsCred.metadata as { keyId: string; teamId: string };

      await apnsService.sendPassUpdatesToAllDevices(
        db as Database,
        pass.id,
        tenantId,
        p8Key,
        apnsMeta.keyId,
        apnsMeta.teamId,
      );
      pushed = true;
    }
  }

  // Touch updatedAt only after successful push
  if (pushed) {
    await withTenant(db, tenantId, async (tx) => {
      return (tx as { update: (t: unknown) => { set: (v: unknown) => { where: (c: unknown) => Promise<unknown> } } })
        .update(passes)
        .set({ updatedAt: new Date() })
        .where(eq(passes.id, pass.id));
    });
  }

  void config; // suppress unused warning — config may be used in future extensions
}

// ---------------------------------------------------------------------------
// updatePass — update student data, push to both platforms
// ---------------------------------------------------------------------------

export async function updatePass(
  db: FastifyInstance['db'],
  passId: string,
  tenantId: string,
  config: FastifyInstance['config'],
  student: CreatePassInput['student'],
): Promise<PassResponse> {
  // 1. Load pass
  const rows = await withTenant(db, tenantId, async (tx) => {
    return (tx as Parameters<typeof withTenant>[2] extends (tx: infer T) => unknown ? T : never & { select: () => unknown })
      .select().from(passes)
      .where(and(eq(passes.id, passId), eq(passes.tenantId, tenantId)))
      .limit(1) as Promise<Array<typeof passes.$inferSelect>>;
  }) as Array<typeof passes.$inferSelect>;

  if (rows.length === 0) {
    throw new NotFoundError('PASS_NOT_FOUND', 'Pass not found');
  }

  const pass = rows[0];

  // 2. Guard: voided passes cannot be updated
  if (pass.status === 'voided') {
    throw new AppError('PASS_VOIDED', 'Pass is voided and cannot be updated', 409);
  }

  // 3. Load theme to refresh image URLs — theme images are authoritative over stored snapshot
  const theme = await getTheme(db, tenantId, pass.themeId);
  const themeImages = theme.config.images ?? {};
  const updatedStudentData: Record<string, unknown> = {
    ...(pass.studentData as StudentData),
    ...student,
  };
  // Overwrite image URL keys with current theme values; remove keys absent from theme
  for (const [urlKey, imgKey] of [
    ['logo_url', 'logo'], ['thumbnail_url', 'thumbnail'], ['strip_url', 'strip'],
    ['icon_url', 'icon'], ['hero_url', 'hero'],
  ] as const) {
    const val = themeImages[imgKey];
    if (val) updatedStudentData[urlKey] = val; else delete updatedStudentData[urlKey];
  }

  // 4. Update studentData + updatedAt in DB
  await withTenant(db, tenantId, async (tx) => {
    return (tx as { update: (t: unknown) => { set: (v: unknown) => { where: (c: unknown) => Promise<unknown> } } })
      .update(passes)
      .set({ studentData: updatedStudentData, updatedAt: new Date() })
      .where(eq(passes.id, passId));
  });

  // 5. Fire-and-forget: push to Apple/Google devices
  const passCopy = { ...pass, studentData: updatedStudentData };
  void (async () => {
    try {
      await pushPassToDevices(db, passCopy, tenantId, config, theme.config);
    } catch (err) {
      console.error('[pass.service] updatePass push failed:', err);
    }
  })();

  // 5. Build and return PassResponse with fresh links
  const newExpiry = new Date(Date.now() + LINK_TTL_SECONDS * 1000);

  const applePassUrl = pass.appleStatus === 'success'
    ? buildAppleDownloadUrl(pass.id, config.DOWNLOAD_URL, config.LINK_SIGNING_SECRET)
    : null;

  let googleSaveUrl: string | null = null;
  if (pass.googleStatus === 'success' && pass.googleObjectId) {
    const googleCreds = await loadGoogleCredentials(db as Database, tenantId);
    if (googleCreds) {
      const jwt = await import('jsonwebtoken');
      const claims = {
        iss: googleCreds.serviceAccountEmail,
        aud: 'google',
        typ: 'savetowallet',
        iat: Math.floor(Date.now() / 1000),
        origins: [] as string[],
        payload: { genericObjects: [{ id: pass.googleObjectId }] },
      };
      const token = jwt.default.sign(claims, googleCreds.serviceAccountPrivateKey, { algorithm: 'RS256' });
      googleSaveUrl = `https://pay.google.com/gp/v/save/${token}`;
    }
  }

  const storedAppleError = pass.appleError as { code: string; message: string } | null;
  const storedGoogleError = pass.googleError as { code: string; message: string } | null;

  const response: PassResponse = {
    id:              pass.id,
    external_id:     pass.externalId,
    apple_pass_url:  applePassUrl,
    google_save_url: googleSaveUrl,
    expires_at:      newExpiry.toISOString(),
    status:          'active',
  };

  if (storedAppleError)  response.apple_error  = storedAppleError;
  if (storedGoogleError) response.google_error = storedGoogleError;

  return response;
}

// ---------------------------------------------------------------------------
// voidPass — set status=voided, call Google INACTIVE fire-and-forget
// ---------------------------------------------------------------------------

export async function voidPass(
  db: FastifyInstance['db'],
  passId: string,
  tenantId: string,
  config: FastifyInstance['config'],
): Promise<void> {
  // 1. Load pass
  const rows = await withTenant(db, tenantId, async (tx) => {
    return (tx as { select: () => { from: (t: unknown) => { where: (c: unknown) => { limit: (n: number) => Promise<unknown[]> } } } })
      .select().from(passes)
      .where(and(eq(passes.id, passId), eq(passes.tenantId, tenantId)))
      .limit(1) as Promise<Array<typeof passes.$inferSelect>>;
  }) as Array<typeof passes.$inferSelect>;

  if (rows.length === 0) {
    throw new NotFoundError('PASS_NOT_FOUND', 'Pass not found');
  }

  const pass = rows[0];

  // 2. Idempotent: already voided → return early
  if (pass.status === 'voided') {
    return;
  }

  // 3. Set status=voided + voidedAt + updatedAt in DB, backdate valid_until so
  //    Apple Wallet shows an expired date and re-fetches after APNs push
  const now = new Date();
  const voidedValidUntil = new Date(now.getTime() - 3600_000).toISOString();
  const voidedStudentData = { ...(pass.studentData as Record<string, unknown>), valid_until: voidedValidUntil };
  await withTenant(db, tenantId, async (tx) => {
    return (tx as { update: (t: unknown) => { set: (v: unknown) => { where: (c: unknown) => Promise<unknown> } } })
      .update(passes)
      .set({ status: 'voided', voidedAt: now, updatedAt: now, studentData: voidedStudentData })
      .where(eq(passes.id, passId));
  });

  // 4. Fire-and-forget: Google walletPatch state=INACTIVE
  if (pass.googleStatus === 'success' && pass.googleObjectId) {
    const googleObjectId = pass.googleObjectId;
    void (async () => {
      try {
        const googleCreds = await loadGoogleCredentials(db as Database, tenantId);
        if (googleCreds) {
          const jwtClient = new JWT({
            email: googleCreds.serviceAccountEmail,
            key: googleCreds.serviceAccountPrivateKey,
            scopes: ['https://www.googleapis.com/auth/wallet_object.issuer'],
          });
          await jwtClient.authorize();
          const accessToken = jwtClient.credentials.access_token!;

          await walletPatch(
            `/genericObject/${encodeURIComponent(googleObjectId)}`,
            accessToken,
            { state: 'INACTIVE' },
          );
        }
      } catch (err) {
        console.error('[pass.service] voidPass Google walletPatch failed:', err);
      }
    })();
  }

  // 5. Fire-and-forget: APNs push so Apple devices re-fetch (and get 401 for voided pass)
  if (pass.appleStatus === 'success') {
    const passIdCopy = pass.id;
    const tenantIdCopy = pass.tenantId;
    void (async () => {
      try {
        const [apnsCred] = await (db as Database)
          .select()
          .from(tenantCredentials)
          .where(and(
            eq(tenantCredentials.tenantId, tenantIdCopy),
            eq(tenantCredentials.platform, 'apple-apns'),
            eq(tenantCredentials.status, 'active'),
          ))
          .limit(1);

        if (apnsCred) {
          const decryptedBuf = decryptFromDb(apnsCred);
          const p8KeyBase64 = decryptedBuf.toString('utf8');
          const p8Key = Buffer.from(p8KeyBase64, 'base64');
          const apnsMeta = apnsCred.metadata as { keyId: string; teamId: string };

          await apnsService.sendPassUpdatesToAllDevices(
            db as Database,
            passIdCopy,
            tenantIdCopy,
            p8Key,
            apnsMeta.keyId,
            apnsMeta.teamId,
          );
        }
      } catch (err) {
        console.error('[pass.service] voidPass APNs push failed:', err);
      }
    })();
  }
}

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

/**
 * Build a fresh signed JWT save URL for an existing Google Wallet object.
 * Returns null if the tenant has no active Google credentials.
 */
export async function buildGoogleSaveUrl(
  db: Database,
  tenantId: string,
  objectId: string,
): Promise<string | null> {
  const creds = await loadGoogleCredentials(db, tenantId);
  if (!creds) return null;
  const jwtLib = await import('jsonwebtoken');
  const claims = {
    iss: creds.serviceAccountEmail,
    aud: 'google',
    typ: 'savetowallet',
    iat: Math.floor(Date.now() / 1000),
    origins: [] as string[],
    payload: { genericObjects: [{ id: objectId }] },
  };
  const token = jwtLib.default.sign(claims, creds.serviceAccountPrivateKey, { algorithm: 'RS256' });
  return `https://pay.google.com/gp/v/save/${token}`;
}
