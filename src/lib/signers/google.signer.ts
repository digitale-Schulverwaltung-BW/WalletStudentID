import { JWT } from 'google-auth-library';
import jwt from 'jsonwebtoken';
import { AppError } from '../errors.js';
import type { ThemeConfig, GooglePositions, StudentFieldName } from '../renderers/types.js';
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

/** Build student data record for field resolution. */
function buildStudentData(student: GoogleSignerInput['student']): Record<StudentFieldName, string> {
  return {
    first_name:        student.first_name,
    last_name:         student.last_name,
    student_shortcode: student.student_shortcode,
    short_id:          student.short_id,
    birthdate:         student.birthdate,
    birthdate_de:      formatDateDdMmYyyy(student.birthdate),
    valid_from:        student.valid_from,
    valid_until:       student.valid_until,
    valid_from_short:  formatDateMmYyyy(student.valid_from),
    valid_until_short: formatDateMmYyyy(student.valid_until),
    school_name:       student.school_name,
    school_url:        student.school_url,
  };
}

/**
 * Build textModulesData from positions (fallback path — no google_positions).
 * Canonical order: secondary → auxiliary → back.
 * Back fields use "back_" prefix on id to keep IDs unique.
 */
function buildTextModules(
  data: Record<StudentFieldName, string>,
  themeConfig: ThemeConfig,
): Array<{ id: string; header: string; body: string }> {
  const modules: Array<{ id: string; header: string; body: string }> = [];

  (themeConfig.positions.secondary ?? []).forEach((f, i) => {
    modules.push({ id: resolveFieldKey(f, i, 'secondary'), header: resolveFieldLabel(f), body: resolveFieldValue(f, data) });
  });
  (themeConfig.positions.auxiliary ?? []).forEach((f, i) => {
    modules.push({ id: resolveFieldKey(f, i, 'auxiliary'), header: resolveFieldLabel(f), body: resolveFieldValue(f, data) });
  });
  (themeConfig.positions.back ?? []).forEach((f, i) => {
    modules.push({ id: `back_${resolveFieldKey(f, i, 'back')}`, header: resolveFieldLabel(f), body: resolveFieldValue(f, data) });
  });

  return modules;
}

/**
 * Build textModulesData from google_positions (explicit Google layout path).
 * Row fields get IDs gw_r{row}_{col}; detail fields get gw_d_{idx}.
 * Returns textModulesData and rowIds for classTemplateInfo construction.
 */
function buildGooglePositionsModules(
  data: Record<StudentFieldName, string>,
  gp: GooglePositions,
): {
  textModulesData: Array<{ id: string; header: string; body: string }>;
  rowIds: string[][];
} {
  const textModulesData: Array<{ id: string; header: string; body: string }> = [];
  const rowIds: string[][] = [];

  (gp.rows ?? []).forEach((row, r) => {
    const ids: string[] = [];
    row.forEach((f, c) => {
      const id = `gw_r${r}_${c}`;
      ids.push(id);
      textModulesData.push({ id, header: resolveFieldLabel(f), body: resolveFieldValue(f, data) });
    });
    rowIds.push(ids);
  });

  (gp.details ?? []).forEach((f, i) => {
    textModulesData.push({ id: `gw_d_${i}`, header: resolveFieldLabel(f), body: resolveFieldValue(f, data) });
  });

  return { textModulesData, rowIds };
}

/**
 * Returns a TemplateItem pointing to a textModulesData entry by id.
 * cardRowTemplateInfos items (oneItem/twoItems/threeItems) expect TemplateItem shape
 * which wraps the FieldSelector under firstValue.
 */
function fieldRef(id: string): Record<string, unknown> {
  return { firstValue: { fields: [{ fieldPath: `object.textModulesData['${id}']` }] } };
}

/**
 * Build classTemplateInfo:
 *  - cardBarcodeSectionDetails.firstBottomDetail → barcode_label text module (when hasBarcodeAltText)
 *  - cardTemplateOverride.cardRowTemplateInfos → card-face rows (when rowIds provided)
 * Returns undefined when nothing to configure.
 */
export function buildClassTemplateInfo(
  hasBarcodeAltText: boolean,
  rowIds?: string[][],
): Record<string, unknown> | undefined {
  const info: Record<string, unknown> = {};

  if (hasBarcodeAltText) {
    info.cardBarcodeSectionDetails = {
      firstBottomDetail: {
        fieldSelector: { fields: [{ fieldPath: "object.textModulesData['barcode_label']" }] },
      },
    };
  }

  if (rowIds && rowIds.length > 0) {
    info.cardTemplateOverride = {
      cardRowTemplateInfos: rowIds.map((row) => {
        if (row.length === 1) {
          return { oneItem:    { item:                                                          fieldRef(row[0]) } };
        }
        if (row.length === 2) {
          return { twoItems:   { startItem: fieldRef(row[0]), endItem:   fieldRef(row[1]) } };
        }
        return   { threeItems: { startItem: fieldRef(row[0]), middleItem: fieldRef(row[1]), endItem: fieldRef(row[2]) } };
      }),
    };
  }

  return Object.keys(info).length > 0 ? info : undefined;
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
 * Ensure a GenericClass exists — GET first, insert on 404 (Pitfall 3).
 * Class is permanent once created (never deleted).
 * classTemplateInfo is patched on every call to keep card rows and barcode label in sync.
 */
async function ensureGoogleClass(
  classId: string,
  token: string,
  callbackUrl: string,
  classTemplateInfo: Record<string, unknown> | undefined,
  hexFontColor?: string,
): Promise<void> {
  const status = await walletGet(`/genericClass/${encodeURIComponent(classId)}`, token);
  if (status === 200) {
    const patchBody: Record<string, unknown> = {};
    if (callbackUrl) patchBody.callbackOptions = { url: callbackUrl };
    if (classTemplateInfo) patchBody.classTemplateInfo = classTemplateInfo;
    if (hexFontColor) patchBody.hexFontColor = hexFontColor;
    if (Object.keys(patchBody).length > 0) {
      await walletPatch(`/genericClass/${encodeURIComponent(classId)}`, token, patchBody);
    }
    return;
  }
  // 404 = class does not exist, create it
  await walletPost('/genericClass', token, {
    id: classId,
    callbackOptions: { url: callbackUrl },
    ...(classTemplateInfo ? { classTemplateInfo } : {}),
    ...(hexFontColor ? { hexFontColor } : {}),
  });
}

// ---------------------------------------------------------------------------
// Main export
// ---------------------------------------------------------------------------

/**
 * Create a Google Wallet GenericObject pass and return a JWT save link.
 *
 * When themeConfig.google_positions is present, uses it for layout:
 *   - header/subheader from google_positions.header/subheader
 *   - card-face rows from google_positions.rows → classTemplateInfo.cardRowTemplateInfos
 *   - details from google_positions.details → textModulesData (details section)
 *
 * When google_positions is absent, falls back to positions-derived layout:
 *   - positions.header[0/1] → header/subheader
 *   - positions.secondary/auxiliary/back → textModulesData
 */
export async function createGooglePass(input: GoogleSignerInput): Promise<GoogleSignerOutput> {
  const classId  = `${input.issuerId}.${input.tenantId}.${input.themeId}`;
  const objectId = `${input.issuerId}.${input.tenantId}_${input.passUuid}`;

  try {
    // Authenticate
    const jwtClient = new JWT({
      email:  input.serviceAccountEmail,
      key:    input.serviceAccountPrivateKey,
      scopes: ['https://www.googleapis.com/auth/wallet_object.issuer'],
    });
    await jwtClient.authorize();
    const accessToken = jwtClient.credentials.access_token!;

    // Build student data once — used for header fields and text modules
    const data = buildStudentData(input.student);

    // Determine layout path
    const gp = input.themeConfig.google_positions;
    let textModulesData: Array<{ id: string; header: string; body: string }>;
    let headerValue: string;
    let subheaderValue: string | undefined;
    let rowIds: string[][] | undefined;

    if (gp) {
      // google_positions path
      const built = buildGooglePositionsModules(data, gp);
      textModulesData = built.textModulesData;
      rowIds          = built.rowIds.length > 0 ? built.rowIds : undefined;
      // Fall back to school_name if the configured field resolves to empty
      headerValue    = (gp.header    ? resolveFieldValue(gp.header,    data) : '') || input.student.school_name;
      subheaderValue = (gp.subheader ? resolveFieldValue(gp.subheader, data) : '') || undefined;
    } else {
      // Fallback: derive from shared positions
      textModulesData = buildTextModules(data, input.themeConfig);
      const headerFields = input.themeConfig.positions.header ?? [];
      headerValue    = (headerFields[0] ? resolveFieldValue(headerFields[0], data) : '') || input.student.school_name;
      subheaderValue = input.themeConfig.positions.primary?.[0]
        ? resolveFieldValue(input.themeConfig.positions.primary[0], data) || undefined
        : undefined;
    }

    // Append barcode_label module when barcode_alt_text is configured
    const hasBarcodeAltText = !!input.themeConfig.barcode_alt_text;
    if (hasBarcodeAltText) {
      const resolvedText = interpolateTemplate(input.themeConfig.barcode_alt_text!, data);
      textModulesData.push({ id: 'barcode_label', header: '', body: resolvedText });
    }

    // Ensure GenericClass exists with up-to-date classTemplateInfo and font color
    const classTemplateInfo = buildClassTemplateInfo(hasBarcodeAltText, rowIds);
    await ensureGoogleClass(classId, accessToken, input.callbackUrl ?? '', classTemplateInfo, input.themeConfig.colors.foreground || undefined);

    // Build GenericObject
    const genericObject: Record<string, unknown> = {
      id:      objectId,
      classId: classId,
      state:   'ACTIVE',
      cardTitle:  { defaultValue: { language: 'en', value: input.themeConfig.card_title || 'Student ID' } },
      ...(headerValue    ? { header:    { defaultValue: { language: 'en', value: headerValue    } } } : {}),
      ...(subheaderValue ? { subheader: { defaultValue: { language: 'en', value: subheaderValue } } } : {}),
      textModulesData: textModulesData.length > 0 ? textModulesData : undefined,
      barcode: {
        type:  'QR_CODE',
        value: `${input.student.verification_url}/${input.verificationId}`,
      },
      validTimeInterval: {
        end: { date: input.student.valid_until },
      },
      hexBackgroundColor: input.themeConfig.colors.background,
      ...(input.themeConfig.colors.foreground ? { hexFontColor: input.themeConfig.colors.foreground } : {}),
    };

    if (input.themeConfig.images?.icon) {
      genericObject['logo'] = {
        sourceUri:          { uri: input.themeConfig.images.icon },
        contentDescription: { defaultValue: { language: 'en', value: 'Logo' } },
      };
    }
    if (input.themeConfig.images?.hero) {
      genericObject['heroImage'] = {
        sourceUri:          { uri: input.themeConfig.images.hero },
        contentDescription: { defaultValue: { language: 'en', value: 'Card Image' } },
      };
    }

    // Insert GenericObject (409 = already exists → patch with current data)
    const insertStatus = await walletPost('/genericObject', accessToken, genericObject);
    if (insertStatus !== 200 && insertStatus !== 409) {
      throw new Error(`GenericObject insert failed with status ${insertStatus}`);
    }
    if (insertStatus === 409) {
      // Object already exists — patch it so re-issues always reflect latest theme/student data.
      // Explicitly null absent optional fields so Google clears stale values (JSON Merge Patch).
      const { id: _id, classId: _classId, ...patchBody } = genericObject;
      if (!('subheader' in patchBody)) patchBody.subheader = null;
      await walletPatch(`/genericObject/${encodeURIComponent(objectId)}`, accessToken, patchBody);
    }

    // Generate RS256 JWT save link — reference object by ID only (keeps JWT < 1800 chars)
    const claims = {
      iss: input.serviceAccountEmail,
      aud: 'google',
      typ: 'savetowallet',
      iat: Math.floor(Date.now() / 1000),
      origins: [],
      payload: { genericObjects: [{ id: objectId }] },
    };

    const token   = jwt.sign(claims, input.serviceAccountPrivateKey, { algorithm: 'RS256' });
    const saveUrl = `https://pay.google.com/gp/v/save/${token}`;

    return { objectId, saveUrl };
  } catch (err: unknown) {
    const apiErr = err as { message?: string; response?: { data?: unknown; status?: number } };
    const detail = apiErr?.response?.data ? JSON.stringify(apiErr.response.data) : null;
    const message = `status=${apiErr?.response?.status} ${detail ?? apiErr?.message ?? String(err)}`;
    throw new AppError('GOOGLE_WALLET_FAILED', `Google Wallet API failed: ${message}`, 502);
  }
}
