import { JWT } from 'google-auth-library';
import jwt from 'jsonwebtoken';
import { AppError } from '../errors.js';
import type { ThemeConfig, StudentFieldName } from '../renderers/types.js';
import { resolveFieldKey, resolveFieldLabel, resolveFieldValue, interpolateTemplate } from '../renderers/types.js';
import { formatDateMmYyyy, formatDateDdMmYyyy } from '../date-utils.js';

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
    short_id:          string;
    birthdate:         string;
    valid_from:        string;
    valid_until:       string;
    school_name:       string;
    school_url:        string;
    verification_url:  string;
  };

  // Theme config (for colors and field layout)
  themeConfig: ThemeConfig;

  // Verification — appended to verification_url in barcode QR code
  verificationId: string;

  // Callback URL for Google Wallet class (RESEARCH.md Pitfall 3 — set at class creation)
  callbackUrl?: string;
}

export interface GoogleSignerOutput {
  objectId: string;  // stored in passes.google_object_id for Phase 5
  saveUrl:  string;  // "Add to Google Wallet" link (15-min TTL via JWT iat)
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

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
  const data: Record<StudentFieldName, string> = {
    first_name:        student.first_name,
    last_name:         student.last_name,
    student_shortcode: student.student_shortcode,
    short_id:          student.short_id,
    birthdate:         student.birthdate,
    birthdate_de:   formatDateDdMmYyyy(student.birthdate),
    valid_from:        student.valid_from,
    valid_until:       student.valid_until,
    valid_from_short:  formatDateMmYyyy(student.valid_from),
    valid_until_short: formatDateMmYyyy(student.valid_until),
    school_name:       student.school_name,
    school_url:        student.school_url,
  };

  // secondary → textModulesData (first)
  (themeConfig.positions.secondary ?? []).forEach((f, i) => {
    modules.push({
      id:     resolveFieldKey(f, i),
      header: resolveFieldLabel(f),
      body:   resolveFieldValue(f, data),
    });
  });

  // auxiliary → textModulesData (after secondary)
  (themeConfig.positions.auxiliary ?? []).forEach((f, i) => {
    modules.push({
      id:     resolveFieldKey(f, i),
      header: resolveFieldLabel(f),
      body:   resolveFieldValue(f, data),
    });
  });

  // back → additional textModulesData
  (themeConfig.positions.back ?? []).forEach((f, i) => {
    modules.push({
      id:     `back_${resolveFieldKey(f, i)}`,
      header: resolveFieldLabel(f),
      body:   resolveFieldValue(f, data),
    });
  });

  return modules;
}

const WALLET_BASE = 'https://walletobjects.googleapis.com/walletobjects/v1';

/** GET a Wallet API resource — returns status, throws with body detail on unexpected errors */
async function walletGet(path: string, token: string): Promise<number> {
  const res = await fetch(`${WALLET_BASE}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok && res.status !== 404) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Wallet API GET ${path} failed ${res.status}: ${detail}`);
  }
  return res.status;
}

/** POST to a Wallet API resource — returns status, throws with body detail on unexpected errors */
async function walletPost(path: string, token: string, body: unknown): Promise<number> {
  const res = await fetch(`${WALLET_BASE}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok && res.status !== 409) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Wallet API POST ${path} failed ${res.status}: ${detail}`);
  }
  return res.status;
}

/** PATCH a Wallet API resource — returns status, throws with body detail on unexpected errors */
export async function walletPatch(path: string, token: string, body: unknown): Promise<number> {
  const res = await fetch(`${WALLET_BASE}${path}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Wallet API PATCH ${path} failed ${res.status}: ${detail}`);
  }
  return res.status;
}

/**
 * Build classTemplateInfo with cardBarcodeSectionDetails.firstBottomDetail
 * pointing to object.textModulesData['barcode_label'].
 * Returns undefined when barcode alt text is not configured.
 */
function buildClassTemplateInfo(hasBarcodeAltText: boolean): Record<string, unknown> | undefined {
  if (!hasBarcodeAltText) return undefined;
  return {
    cardBarcodeSectionDetails: {
      firstBottomDetail: {
        fieldSelector: {
          fields: [{ fieldPath: "object.textModulesData['barcode_label']" }],
        },
      },
    },
  };
}

/**
 * Ensure a GenericClass exists — GET first, insert on 404 (Pitfall 3).
 * Class is permanent once created (never deleted).
 * callbackOptions.url set at creation time so Google can send OBJECT_SAVE/OBJECT_DELETE events.
 * classTemplateInfo is patched on every call when hasBarcodeAltText is true, to ensure
 * the firstBottomDetail reference is always present.
 */
async function ensureGoogleClass(
  classId: string,
  token: string,
  callbackUrl: string,
  hasBarcodeAltText: boolean,
): Promise<void> {
  const classTemplateInfo = buildClassTemplateInfo(hasBarcodeAltText);
  const status = await walletGet(`/genericClass/${encodeURIComponent(classId)}`, token);
  if (status === 200) {
    // Class exists — patch callbackOptions and classTemplateInfo as needed.
    const patchBody: Record<string, unknown> = {};
    if (callbackUrl) patchBody.callbackOptions = { url: callbackUrl };
    if (classTemplateInfo) patchBody.classTemplateInfo = classTemplateInfo;
    if (Object.keys(patchBody).length > 0) {
      await walletPatch(
        `/genericClass/${encodeURIComponent(classId)}`,
        token,
        patchBody,
      );
    }
    return;
  }
  // 404 = class does not exist, create it
  await walletPost('/genericClass', token, {
    id: classId,
    callbackOptions: { url: callbackUrl },
    ...(classTemplateInfo ? { classTemplateInfo } : {}),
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
    // Step 2 — Get OAuth2 access token via JWT service account
    // CRITICAL: wallet_object.issuer scope (NOT cloud-platform) — RESEARCH.md Pitfall 7
    const jwtClient = new JWT({
      email:  input.serviceAccountEmail,
      key:    input.serviceAccountPrivateKey,
      scopes: ['https://www.googleapis.com/auth/wallet_object.issuer'],
    });
    await jwtClient.authorize();
    const accessToken = jwtClient.credentials.access_token!;

    // Step 3 — Ensure GenericClass exists (GET-before-insert, RESEARCH.md Pitfall 3)
    const hasBarcodeAltText = !!input.themeConfig.barcode_alt_text;
    await ensureGoogleClass(classId, accessToken, input.callbackUrl ?? '', hasBarcodeAltText);

    // Step 4 — Build GenericObject body
    const textModulesData = buildTextModules(input.student, input.themeConfig);

    // Add barcode_label text module when barcode_alt_text is configured.
    // Referenced by classTemplateInfo.cardBarcodeSectionDetails.firstBottomDetail.
    if (input.themeConfig.barcode_alt_text) {
      const data: Record<StudentFieldName, string> = {
        first_name:        input.student.first_name,
        last_name:         input.student.last_name,
        student_shortcode: input.student.student_shortcode,
        short_id:          input.student.short_id,
        birthdate:         input.student.birthdate,
        birthdate_de:   formatDateDdMmYyyy(input.student.birthdate),
        valid_from:        input.student.valid_from,
        valid_until:       input.student.valid_until,
        valid_from_short:  formatDateMmYyyy(input.student.valid_from),
        valid_until_short: formatDateMmYyyy(input.student.valid_until),
        school_name:       input.student.school_name,
        school_url:        input.student.school_url,
      };
      const resolvedText = interpolateTemplate(input.themeConfig.barcode_alt_text, data);
      textModulesData.push({
        id:     'barcode_label',
        header: '',       // no header — just the body text below the QR code
        body:   resolvedText,
      });
    }

    const genericObject: Record<string, unknown> = {
      id:      objectId,
      classId: classId,
      state:   'ACTIVE',
      cardTitle:  { defaultValue: { language: 'en', value: input.themeConfig.card_title ?? 'Student ID' } },
      header:     { defaultValue: { language: 'en', value: input.student.school_name } },
      subheader:  { defaultValue: { language: 'en', value: `${input.student.first_name} ${input.student.last_name}` } },
      textModulesData: textModulesData.length > 0 ? textModulesData : undefined,
      barcode: {
        type:  'QR_CODE',
        value: `${input.student.verification_url}/${input.verificationId}`,
      },
      validTimeInterval: {
        end: { date: input.student.valid_until },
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

    // Step 5 — Insert GenericObject (409 = already exists, safe to continue)
    const insertStatus = await walletPost('/genericObject', accessToken, genericObject);
    if (insertStatus !== 200 && insertStatus !== 409) {
      throw new Error(`GenericObject insert failed with status ${insertStatus}`);
    }
    if (insertStatus === 409) {
      console.warn(`[google.signer] GenericObject ${objectId} already exists (409) — skipping insert`);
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
    const apiErr = err as { message?: string; response?: { data?: unknown; status?: number } };
    const detail = apiErr?.response?.data ? JSON.stringify(apiErr.response.data) : null;
    const message = `status=${apiErr?.response?.status} ${detail ?? apiErr?.message ?? String(err)}`;
    throw new AppError('GOOGLE_WALLET_FAILED', `Google Wallet API failed: ${message}`, 502);
  }
}
