import { PKPass } from 'passkit-generator';
import forge from 'node-forge';
import sharp from 'sharp';
import { AppError, ValidationError } from '../errors.js';
import type { ThemeConfig, StudentFieldName, CanonicalField } from '../renderers/types.js';
import { resolveFieldKey, resolveFieldLabel, resolveFieldValue, interpolateTemplate } from '../renderers/types.js';
import { formatDateMmYyyy, formatDateDdMmYyyy } from '../date-utils.js';

// ---------------------------------------------------------------------------
// Input type
// ---------------------------------------------------------------------------

export interface AppleSignerInput {
  // Decrypted credentials (from credential.service.ts decryptFromDb output)
  p12Buffer:   Buffer;     // raw p12 bytes
  passphrase:  string;     // p12 passphrase
  wwdrPem:     Buffer;     // content of src/assets/wwdr-g4.pem loaded at startup

  // Pass identity (from tenant credentials + pass UUID)
  passTypeIdentifier: string;   // e.g. 'pass.com.school.studentid'
  serialNumber:       string;   // pass UUID (PASS-10: UUID-based)
  teamIdentifier:     string;   // Apple Team ID from p12

  // Phase 4 callback fields (bake URL now even though endpoint doesn't exist yet)
  webServiceURL:       string;  // e.g. 'https://api.example.com/wallet/'  — MUST end with /
  authenticationToken: string;  // random token for Phase 4 callback auth (caller provides)

  // Verification — appended to verification_url in barcode QR code
  verificationId: string;

  // Student data
  student: {
    first_name:        string;
    last_name:         string;
    student_shortcode: string;
    short_id:          string;
    birthdate:         string;  // YYYY-MM-DD
    valid_from:        string;  // ISO 8601 datetime
    valid_until:       string;  // ISO 8601 datetime
    school_name:       string;
    school_url:        string;
    verification_url:  string;  // QR code content
  };

  // Theme rendering (Apple preview from Phase 2 renderer)
  themeConfig: ThemeConfig;

  // Pass lifecycle — marks pass as voided (greyed out in Apple Wallet)
  voided?: boolean;

  // Image URLs — supply @3x source; @1x and @2x are auto-generated via sharp
  images: {
    logo_url:       string;   // @3x source → logo.png (160px) and logo@2x.png (320px)
    thumbnail_url?: string;   // @3x source → thumbnail.png (90px) and thumbnail@2x.png (180px) [generic only]
    strip_url?:     string;   // @3x source → strip.png (375px), strip@2x.png (750px), strip@3x.png [storeCard only]
    icon_url?:      string;   // @3x source → icon.png (58px) and icon@2x.png (116px); falls back to logo_url
    hero_url?:      string;   // Google Wallet only — not added to Apple bundle
  };
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/** Convert hex "#rrggbb" to Apple rgb() color format */
function hexToRgb(hex: string): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgb(${r}, ${g}, ${b})`;
}

/**
 * Build a pre-processed student data record for field resolution.
 * valid_from and valid_until are formatted as MM/YYYY for Apple pass display.
 */
function buildStudentData(student: AppleSignerInput['student'], voided?: boolean): Record<StudentFieldName, string> {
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
    valid_until_short: voided ? 'void' : formatDateMmYyyy(student.valid_until),
    school_name:       student.school_name,
    school_url:        student.school_url,
  };
}

// ---------------------------------------------------------------------------
// Image helpers
// ---------------------------------------------------------------------------

/**
 * Download a single image URL and return it as a Buffer.
 * Uses a 5-second timeout.
 */
async function downloadImage(url: string): Promise<Buffer> {
  let response: Response;
  try {
    response = await fetch(url, {
      signal: AbortSignal.timeout(5000),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new AppError(
      'IMAGE_DOWNLOAD_FAILED',
      `Failed to download image: ${url} (${message})`,
      502,
    );
  }

  if (!response.ok) {
    throw new AppError(
      'IMAGE_DOWNLOAD_FAILED',
      `Failed to download image: ${url} (HTTP ${response.status})`,
      502,
    );
  }

  const arrayBuffer = await response.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

function resizeImage(buf: Buffer, width: number): Promise<Buffer> {
  return sharp(buf).resize(width).png().toBuffer();
}

// ---------------------------------------------------------------------------
// Main export
// ---------------------------------------------------------------------------

/**
 * Generate an Apple .pkpass file from decrypted tenant credentials, student data,
 * theme config, and image URLs.
 *
 * Pipeline:
 *   1. Download source images and generate all resolutions via sharp
 *   2. Extract PEM cert and key from PKCS#12 using node-forge
 *   3. Build PKPass with passkit-generator
 *   4. Map student fields to correct Apple field arrays (from themeConfig.positions)
 *   5. Attach image buffers and return .pkpass via getAsBuffer()
 *
 * @throws ValidationError with MISSING_REQUIRED_IMAGE if logo_url is absent
 * @throws AppError with P12_EXTRACTION_FAILED if node-forge cannot extract PEM data
 * @throws AppError with APPLE_PKPASS_FAILED if passkit-generator signing fails
 */
export async function generateApplePkpass(input: AppleSignerInput): Promise<Buffer> {
  // ------------------------------------------------------------------
  // Step 1: Validate presence of required logo image
  // ------------------------------------------------------------------
  if (!input.images.logo_url) {
    throw new ValidationError(
      'MISSING_REQUIRED_IMAGE',
      'logo_url is required for Apple pass generation',
    );
  }

  // ------------------------------------------------------------------
  // Step 1 (cont): Download source images and generate all resolutions via sharp
  // ------------------------------------------------------------------
  const appleStyle = input.themeConfig.apple_pass_style ?? 'generic';
  const iconUrl = input.images.icon_url ?? input.images.logo_url;

  // Download each unique source URL once
  const uniqueUrls = [...new Set([
    input.images.logo_url,
    iconUrl,
    ...(appleStyle !== 'storeCard' && input.images.thumbnail_url ? [input.images.thumbnail_url] : []),
    ...(appleStyle === 'storeCard' && input.images.strip_url      ? [input.images.strip_url]      : []),
  ])];
  const downloaded = new Map(
    await Promise.all(uniqueUrls.map(async url => [url, await downloadImage(url)] as const)),
  );

  const logoSrc = downloaded.get(input.images.logo_url)!;
  const iconSrc = downloaded.get(iconUrl)!;

  const resizeTasks: Promise<[string, Buffer]>[] = [
    resizeImage(logoSrc, 160).then(b => ['logo.png',    b] as const),
    resizeImage(logoSrc, 320).then(b => ['logo@2x.png', b] as const),
    resizeImage(iconSrc,  58).then(b => ['icon.png',    b] as const),
    resizeImage(iconSrc, 116).then(b => ['icon@2x.png', b] as const),
  ];

  if (appleStyle === 'storeCard' && input.images.strip_url) {
    const stripSrc = downloaded.get(input.images.strip_url)!;
    resizeTasks.push(
      resizeImage(stripSrc, 375).then(b => ['strip.png',    b] as const),
      resizeImage(stripSrc, 750).then(b => ['strip@2x.png', b] as const),
      Promise.resolve(['strip@3x.png', stripSrc] as const),
    );
  } else if (appleStyle !== 'storeCard' && input.images.thumbnail_url) {
    const thumbSrc = downloaded.get(input.images.thumbnail_url)!;
    resizeTasks.push(
      resizeImage(thumbSrc,  90).then(b => ['thumbnail.png',    b] as const),
      resizeImage(thumbSrc, 180).then(b => ['thumbnail@2x.png', b] as const),
    );
  }

  const imageEntries = await Promise.all(resizeTasks);

  // ------------------------------------------------------------------
  // Step 2: Extract PEM cert and key from p12 using node-forge
  // ------------------------------------------------------------------
  let signerCert: string;
  let signerKey: string;

  try {
    const p12Asn1 = forge.asn1.fromDer(
      forge.util.createBuffer(input.p12Buffer.toString('binary')),
    );
    const p12 = forge.pkcs12.pkcs12FromAsn1(p12Asn1, input.passphrase);

    const certBags = p12.getBags({ bagType: forge.pki.oids.certBag });
    const keyBags  = p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag });

    const certBag = certBags[forge.pki.oids.certBag]?.[0];
    const keyBag  = keyBags[forge.pki.oids.pkcs8ShroudedKeyBag]?.[0];

    if (!certBag?.cert) {
      throw new Error('No certificate found in p12 container');
    }
    if (!keyBag?.key) {
      throw new Error('No private key found in p12 container');
    }

    signerCert = forge.pki.certificateToPem(certBag.cert);
    signerKey  = forge.pki.privateKeyToPem(keyBag.key);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new AppError(
      'P12_EXTRACTION_FAILED',
      `Failed to extract PEM from p12: ${message}`,
      500,
    );
  }

  // ------------------------------------------------------------------
  // Step 3: Build PKPass with passkit-generator
  // ------------------------------------------------------------------
  let pass: PKPass;

  try {
    // Build safe apple_overrides (strip protected fields)
    const safeOverrides = input.themeConfig.apple_overrides
      ? { ...input.themeConfig.apple_overrides }
      : {};
    delete safeOverrides['barcode'];
    delete safeOverrides['passTypeIdentifier'];
    delete safeOverrides['serialNumber'];

    const colors = input.themeConfig.colors;

    pass = new PKPass(
      {},
      {
        wwdr:                input.wwdrPem,
        signerCert:          Buffer.from(signerCert),
        signerKey:           Buffer.from(signerKey),
        signerKeyPassphrase: input.passphrase,
      },
      {
        passTypeIdentifier:  input.passTypeIdentifier,
        serialNumber:        input.serialNumber,
        teamIdentifier:      input.teamIdentifier,
        webServiceURL:       input.webServiceURL,
        authenticationToken: input.authenticationToken,
        description:         `${input.student.school_name} ${input.themeConfig.card_title ?? 'Student ID'}`,
        organizationName:    input.student.school_name,
        backgroundColor:     hexToRgb(colors.background),
        foregroundColor:     hexToRgb(colors.foreground),
        labelColor:          hexToRgb(colors.label),
        ...(input.themeConfig.apple_logo_text ? { logoText: buildStudentData(input.student, input.voided)[input.themeConfig.apple_logo_text.field] } : {}),
        ...(appleStyle === 'storeCard' ? { suppressStripShine: false } : {}),
        ...safeOverrides,
        ...(input.voided ? { voided: true } : {}),
      },
    );

    pass.type = input.themeConfig.apple_pass_style ?? 'generic';

    // Barcode — use object form when altText is configured, plain string otherwise
    const barcodeMessage = `${input.student.verification_url}/${input.verificationId}`;
    if (input.themeConfig.barcode_alt_text) {
      const studentData = buildStudentData(input.student, input.voided);
      const altText = interpolateTemplate(input.themeConfig.barcode_alt_text, studentData);
      pass.setBarcodes({
        message: barcodeMessage,
        format: 'PKBarcodeFormatQR',
        altText,
      });
    } else {
      pass.setBarcodes(barcodeMessage);
    }

    pass.setExpirationDate(new Date(input.student.valid_until));

    // ------------------------------------------------------------------
    // Step 4: Map student fields to Apple field arrays from themeConfig
    // ------------------------------------------------------------------
    const positions = input.themeConfig.positions;
    const studentData = buildStudentData(input.student, input.voided);

    /** Push canonical fields to an Apple field array */
    function applyFields(
      fields: CanonicalField[] | undefined,
      target: { push: (field: { key: string; label: string; value: string }) => void },
      section: string,
    ): void {
      if (!fields || fields.length === 0) return;
      fields.forEach((f, i) => {
        target.push({
          key:   resolveFieldKey(f, i, section),
          label: resolveFieldLabel(f),
          value: resolveFieldValue(f, studentData),
        });
      });
    }

    applyFields(positions.header,    pass.headerFields,    'header');
    // storeCard has no primary section — strip image occupies that area
    if (appleStyle !== 'storeCard') {
      applyFields(positions.primary,   pass.primaryFields,   'primary');
    }
    applyFields(positions.secondary, pass.secondaryFields, 'secondary');
    applyFields(positions.auxiliary, pass.auxiliaryFields, 'auxiliary');
    // Back fields get a "back_" prefix to avoid sharedKeysPool conflicts with front fields
    // (passkit-generator silently drops any field whose key already appears in another array)
    if (positions.back?.length) {
      positions.back.forEach((f, i) => {
        pass.backFields.push({
          key:   `back_${resolveFieldKey(f, i, 'back')}`,
          label: resolveFieldLabel(f),
          value: resolveFieldValue(f, studentData),
        });
      });
    }

    // ------------------------------------------------------------------
    // Step 4b: Clean up pass internals before export
    // passkit-generator creates ALL field arrays for every pass type,
    // including additionalInfoFields (only valid for eventTicket) and
    // transitType. Empty FieldsArray instances serialize as [] instead
    // of being omitted. Apple's spec says: "If you do not display any
    // fields for a given location, do not include its key."
    // Having spurious empty arrays (especially additionalInfoFields in
    // a storeCard) can cause Apple Wallet to misrender or drop images.
    // ------------------------------------------------------------------
    const propsSymbol = Object.getOwnPropertySymbols(pass)
      .find(s => s.description === 'props');
    if (propsSymbol) {
      const props = (pass as Record<symbol, Record<string, Record<string, unknown>>>)[propsSymbol];
      const styleObj = props[appleStyle];
      if (styleObj) {
        // Remove empty field arrays — Apple expects them omitted, not []
        for (const key of ['headerFields', 'primaryFields', 'secondaryFields',
                           'auxiliaryFields', 'backFields'] as const) {
          const arr = styleObj[key];
          if (Array.isArray(arr) && arr.length === 0) {
            delete styleObj[key];
          }
        }
        // Remove keys invalid for this pass type
        delete styleObj['additionalInfoFields'];
        delete styleObj['transitType'];
      }
    }
  } catch (err) {
    // Re-throw AppError and ValidationError as-is (from our own code above)
    if (err instanceof AppError) throw err;

    const message = err instanceof Error ? err.message : String(err);
    throw new AppError(
      'APPLE_PKPASS_FAILED',
      `Failed to build PKPass: ${message}`,
      500,
    );
  }

  // ------------------------------------------------------------------
  // Step 5: Add pre-generated image buffers to pass
  // ------------------------------------------------------------------
  try {
    for (const [filename, buf] of imageEntries) {
      pass.addBuffer(filename, buf);
    }

    // ------------------------------------------------------------------
    // Step 6: Generate and return the .pkpass buffer
    // ------------------------------------------------------------------
    return pass.getAsBuffer();
  } catch (err) {
    if (err instanceof AppError) throw err;

    const message = err instanceof Error ? err.message : String(err);
    throw new AppError(
      'APPLE_PKPASS_FAILED',
      `Failed to generate .pkpass buffer: ${message}`,
      500,
    );
  }
}
