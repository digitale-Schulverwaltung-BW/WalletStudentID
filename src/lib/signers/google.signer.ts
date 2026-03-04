import { google } from 'googleapis';
import { GoogleAuth } from 'google-auth-library';
import jwt from 'jsonwebtoken';
import { AppError } from '../errors.js';
import type { ThemeConfig, StudentFieldName } from '../renderers/types.js';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface GoogleSignerInput {
  // Decrypted Google service account JSON (parsed object)
  serviceAccountEmail: string;
  serviceAccountPrivateKey: string;  // PEM format RSA private key from service account JSON

  issuerId: string;  // from GOOGLE_WALLET_ISSUER_ID env var (caller provides)

  // IDs for deterministic naming (PASS-08, PASS-09)
  tenantId: string;  // UUID
  themeId:  string;  // UUID
  passUuid: string;  // UUID (this pass's primary key, PASS-10)

  // Student data
  student: {
    first_name:        string;
    last_name:         string;
    student_shortcode: string;
    birthdate:         string;
    valid_from:        string;
    valid_until:       string;
    school_name:       string;
    school_url:        string;
    verification_url:  string;
  };

  // Theme config (for colors and field layout)
  themeConfig: ThemeConfig;
}

export interface GoogleSignerOutput {
  objectId: string;  // stored in passes.google_object_id for Phase 5
  saveUrl:  string;  // "Add to Google Wallet" link (15-min TTL via JWT iat)
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/** Convert snake_case field name to Title Case label (e.g. "first_name" → "First Name") */
function humanize(field: StudentFieldName): string {
  return field
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/** Resolve the real value for a student field (maps StudentFieldName to actual student data) */
function resolveValue(
  field: StudentFieldName,
  student: GoogleSignerInput['student'],
): string {
  switch (field) {
    case 'first_name':        return student.first_name;
    case 'last_name':         return student.last_name;
    case 'student_shortcode': return student.student_shortcode;
    case 'birthdate':         return student.birthdate;
    case 'valid_from':        return student.valid_from;
    case 'valid_until':       return student.valid_until;
    case 'school_name':       return student.school_name;
    case 'school_url':        return student.school_url;
    default: {
      const _exhaustive: never = field;
      return String(_exhaustive);
    }
  }
}

/**
 * Build textModulesData in explicit canonical order: secondary → auxiliary → back.
 * IMPORTANT: Do NOT use Object.entries(themeConfig.positions) — key order is not guaranteed.
 * Back fields use "back_" prefix on id to keep IDs unique when same field appears in multiple positions.
 */
function buildTextModules(
  student: GoogleSignerInput['student'],
  themeConfig: ThemeConfig,
): Array<{ id: string; header: string; body: string }> {
  const modules: Array<{ id: string; header: string; body: string }> = [];

  // secondary → textModulesData (first)
  for (const f of themeConfig.positions.secondary ?? []) {
    modules.push({
      id:     f.field,
      header: f.label ?? humanize(f.field),
      body:   resolveValue(f.field, student),
    });
  }

  // auxiliary → textModulesData (after secondary)
  for (const f of themeConfig.positions.auxiliary ?? []) {
    modules.push({
      id:     f.field,
      header: f.label ?? humanize(f.field),
      body:   resolveValue(f.field, student),
    });
  }

  // back → additional textModulesData
  for (const f of themeConfig.positions.back ?? []) {
    modules.push({
      id:     `back_${f.field}`,
      header: f.label ?? humanize(f.field),
      body:   resolveValue(f.field, student),
    });
  }

  return modules;
}

/**
 * Ensure a GenericClass exists — GET first, insert on 404 (Pitfall 3).
 * Class is permanent once created (never deleted).
 */
async function ensureGoogleClass(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  walletClient: any,
  classId: string,
): Promise<void> {
  try {
    await walletClient.genericclass.get({ resourceId: classId });
    return; // already exists — skip creation
  } catch (err: unknown) {
    const apiErr = err as { response?: { status?: number } };
    if (apiErr?.response?.status !== 404) throw err; // unexpected error
  }
  // 404 = class does not exist, create it
  await walletClient.genericclass.insert({
    requestBody: {
      id: classId,
      // Minimal class — all display fields are on the Object for Generic passes
    },
  });
}

// ---------------------------------------------------------------------------
// Main export
// ---------------------------------------------------------------------------

/**
 * Create a Google Wallet GenericObject pass and return a JWT save link.
 *
 * Flow:
 *   1. Build deterministic class and object IDs (PASS-08, PASS-09)
 *   2. Authenticate with googleapis using wallet_object.issuer scope (not cloud-platform — Pitfall 7)
 *   3. Ensure GenericClass exists via GET-before-insert (Pitfall 3)
 *   4. Build and insert GenericObject
 *   5. Sign RS256 JWT save link referencing object by ID only (Pitfall 4 — keeps JWT < 1800 chars)
 */
export async function createGooglePass(input: GoogleSignerInput): Promise<GoogleSignerOutput> {
  // Step 1 — Build deterministic IDs (PASS-08, PASS-09)
  // Class ID: dots between all segments
  // Object ID: dot before tenantId, underscore before passUuid
  const classId  = `${input.issuerId}.${input.tenantId}.${input.themeId}`;
  const objectId = `${input.issuerId}.${input.tenantId}_${input.passUuid}`;

  try {
    // Step 2 — Initialize googleapis walletobjects client
    // CRITICAL: wallet_object.issuer scope (NOT cloud-platform) — RESEARCH.md Pitfall 7
    const auth = new GoogleAuth({
      credentials: {
        client_email: input.serviceAccountEmail,
        private_key:  input.serviceAccountPrivateKey,
      },
      scopes: ['https://www.googleapis.com/auth/wallet_object.issuer'],
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const walletClient = google.walletobjects({ version: 'v1', auth: auth } as any);

    // Step 3 — Ensure GenericClass exists (GET-before-insert, RESEARCH.md Pitfall 3)
    await ensureGoogleClass(walletClient, classId);

    // Step 4 — Build GenericObject body
    const textModulesData = buildTextModules(input.student, input.themeConfig);

    const genericObject: Record<string, unknown> = {
      id:      objectId,
      classId: classId,
      state:   'ACTIVE',
      cardTitle:  { defaultValue: { language: 'en', value: 'Student ID' } },  // system constant — NOT from theme positions (Phase 2 decision)
      header:     { defaultValue: { language: 'en', value: input.student.school_name } },
      subheader:  { defaultValue: { language: 'en', value: `${input.student.first_name} ${input.student.last_name}` } },
      textModulesData: textModulesData.length > 0 ? textModulesData : undefined,
      barcode: {
        type:  'QR_CODE',
        value: input.student.verification_url,  // PASS-05
      },
      hexBackgroundColor: input.themeConfig.colors.background,  // hex string, passed directly
    };

    // Optionally add logo from images.icon (Google: logo shown in upper left)
    if (input.themeConfig.images?.icon) {
      genericObject['logo'] = {
        sourceUri:          { uri: input.themeConfig.images.icon },
        contentDescription: { defaultValue: { language: 'en', value: 'Logo' } },
      };
    }

    // Optionally add heroImage from images.hero (Google: banner across top)
    if (input.themeConfig.images?.hero) {
      genericObject['heroImage'] = {
        sourceUri:          { uri: input.themeConfig.images.hero },
        contentDescription: { defaultValue: { language: 'en', value: 'Card Image' } },
      };
    }

    // Step 5 — Insert GenericObject
    // Wrap in try/catch: 409 = AlreadyExists (idempotency — object already created from a previous attempt)
    try {
      await walletClient.genericobject.insert({ requestBody: genericObject });
    } catch (err: unknown) {
      const apiErr = err as { response?: { status?: number } };
      if (apiErr?.response?.status === 409) {
        // Object already exists — log warning and continue (idempotency guard)
        console.warn(`[google.signer] GenericObject ${objectId} already exists (409) — skipping insert`);
      } else {
        throw err;
      }
    }

    // Step 6 — Generate RS256 JWT save link (RESEARCH.md Pitfall 4)
    // Reference object by ID only — NOT full body (keeps JWT < 1800 chars)
    const claims = {
      iss: input.serviceAccountEmail,
      aud: 'google',
      typ: 'savetowallet',
      iat: Math.floor(Date.now() / 1000),
      origins: [],
      payload: {
        genericObjects: [{ id: objectId }],  // reference by ID only — NOT full body (Pitfall 4)
      },
    };

    const token  = jwt.sign(claims, input.serviceAccountPrivateKey, { algorithm: 'RS256' });
    const saveUrl = `https://pay.google.com/gp/v/save/${token}`;

    return { objectId, saveUrl };
  } catch (err: unknown) {
    // Re-throw as AppError with code GOOGLE_WALLET_FAILED
    // The pass service uses Promise.allSettled so this error stops only the Google branch, not Apple.
    const message = err instanceof Error ? err.message : String(err);
    throw new AppError('GOOGLE_WALLET_FAILED', `Google Wallet API failed: ${message}`, 502);
  }
}
