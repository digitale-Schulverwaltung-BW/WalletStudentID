import { PKPass } from 'passkit-generator';
import forge from 'node-forge';
import { inflateSync, deflateSync } from 'node:zlib';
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

  // Image URL overrides (theme defaults as fallback — caller resolves which to use)
  images: {
    logo_url:          string;
    logo_2x_url?:      string;
    thumbnail_url?:    string;
    thumbnail_2x_url?: string;
    strip_url?:        string;    // storeCard strip image
    strip_2x_url?:     string;    // storeCard strip image @2x
    strip_3x_url?:     string;    // storeCard strip image @3x
    icon_url?:         string;
    icon_2x_url?:      string;    // icon @2x Retina
    hero_url?:         string;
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
function buildStudentData(student: AppleSignerInput['student']): Record<StudentFieldName, string> {
  return {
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
}

// ---------------------------------------------------------------------------
// Step 1: Image validation and download helpers
// ---------------------------------------------------------------------------

/**
 * Validate a single image URL via HEAD request (Content-Type must be image/png or image/jpeg).
 * Throws ValidationError if status is not 200 or Content-Type is not an image.
 */
async function validateImageUrl(url: string): Promise<void> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'HEAD',
      signal: AbortSignal.timeout(5000),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new ValidationError(
      'INVALID_IMAGE_URL',
      `Image URL returned non-image content: ${url} (fetch error: ${message})`,
    );
  }

  if (!response.ok) {
    throw new ValidationError(
      'INVALID_IMAGE_URL',
      `Image URL returned non-image content: ${url} (HTTP ${response.status})`,
    );
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.startsWith('image/png') && !contentType.startsWith('image/jpeg')) {
    throw new ValidationError(
      'INVALID_IMAGE_URL',
      `Image URL returned non-image content: ${url} (Content-Type: ${contentType})`,
    );
  }
}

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

// ---------------------------------------------------------------------------
// PNG alpha flattening
// ---------------------------------------------------------------------------

/**
 * If `buf` is an RGBA PNG (color type 6), composite it onto the given RGB
 * background and return a new RGB PNG (color type 2).  Apple Wallet on real
 * devices does not render RGBA strip images — only RGB is reliably supported.
 *
 * Pass the pass background color so transparent areas blend seamlessly with
 * the card rather than showing an arbitrary white rectangle.
 *
 * Returns the buffer unchanged for non-RGBA PNGs.
 */
function flattenPngAlpha(buf: Buffer, bgR: number, bgG: number, bgB: number): Buffer {
  // Verify PNG signature
  if (buf.length < 29 || buf.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') return buf;

  const width     = buf.readUInt32BE(16);
  const height    = buf.readUInt32BE(20);
  const colorType = buf[25];
  if (colorType !== 6) return buf; // not RGBA — nothing to flatten

  // Collect IDAT chunks
  const idatParts: Buffer[] = [];
  let pos = 8;
  while (pos + 12 <= buf.length) {
    const len  = buf.readUInt32BE(pos);
    const type = buf.subarray(pos + 4, pos + 8).toString('ascii');
    if (type === 'IDAT') idatParts.push(buf.subarray(pos + 8, pos + 8 + len));
    if (type === 'IEND') break;
    pos += 12 + len;
  }

  const raw       = inflateSync(Buffer.concat(idatParts));
  const srcStride = 1 + width * 4;
  const dstStride = 1 + width * 3;
  const out       = Buffer.alloc(height * dstStride);
  const prevRow   = Buffer.alloc(width * 4);

  for (let y = 0; y < height; y++) {
    const filterType = raw[y * srcStride];
    const rowOff     = y * srcStride + 1;
    const rowBuf     = Buffer.from(raw.subarray(rowOff, rowOff + width * 4));

    // Reverse PNG filter to recover raw RGBA bytes
    for (let i = 0; i < rowBuf.length; i++) {
      const a = i >= 4 ? rowBuf[i - 4] : 0;
      const b = prevRow[i];
      const c = i >= 4 ? prevRow[i - 4] : 0;
      switch (filterType) {
        case 1: rowBuf[i] = (rowBuf[i] + a) & 0xFF; break;
        case 2: rowBuf[i] = (rowBuf[i] + b) & 0xFF; break;
        case 3: rowBuf[i] = (rowBuf[i] + ((a + b) >> 1)) & 0xFF; break;
        case 4: {
          const p = a + b - c;
          const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
          rowBuf[i] = (rowBuf[i] + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 0xFF;
          break;
        }
      }
    }
    rowBuf.copy(prevRow);

    // Composite RGBA onto background → RGB (filter type None)
    const dstOff = y * dstStride;
    out[dstOff] = 0;
    for (let x = 0; x < width; x++) {
      const si = x * 4;
      const di = dstOff + 1 + x * 3;
      const af = rowBuf[si + 3] / 255;
      out[di]     = Math.round(rowBuf[si]     * af + bgR * (1 - af));
      out[di + 1] = Math.round(rowBuf[si + 1] * af + bgG * (1 - af));
      out[di + 2] = Math.round(rowBuf[si + 2] * af + bgB * (1 - af));
    }
  }

  // CRC-32 for PNG chunks
  function crc32(data: Buffer): Buffer {
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < data.length; i++) {
      crc ^= data[i];
      for (let j = 0; j < 8; j++) crc = (crc >>> 1) ^ (crc & 1 ? 0xEDB88320 : 0);
    }
    const out = Buffer.alloc(4);
    out.writeUInt32BE((crc ^ 0xFFFFFFFF) >>> 0);
    return out;
  }

  function chunk(type: string, data: Buffer): Buffer {
    const typeBuf = Buffer.from(type, 'ascii');
    const body    = Buffer.concat([typeBuf, data]);
    const lenBuf  = Buffer.alloc(4);
    lenBuf.writeUInt32BE(data.length);
    return Buffer.concat([lenBuf, body, crc32(body)]);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width,  0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type: RGB

  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(out, { level: 6 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// Main export
// ---------------------------------------------------------------------------

/**
 * Generate an Apple .pkpass file from decrypted tenant credentials, student data,
 * theme config, and image URLs.
 *
 * Pipeline:
 *   1. Validate all image URLs via HEAD request (Content-Type check)
 *   2. Extract PEM cert and key from PKCS#12 using node-forge
 *   3. Build PKPass with passkit-generator
 *   4. Map student fields to correct Apple field arrays (from themeConfig.positions)
 *   5. Download and attach images
 *   6. Return .pkpass as Buffer via getAsBuffer()
 *
 * @throws ValidationError with MISSING_REQUIRED_IMAGE if logo_url is absent
 * @throws ValidationError with INVALID_IMAGE_URL if any image fails Content-Type check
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
  // Step 1 (cont): Validate all provided image URLs via HEAD request
  // ------------------------------------------------------------------
  const appleStyle = input.themeConfig.apple_pass_style ?? 'generic';

  const imageEntries: Array<[string, string]> = [
    ['logo.png',             input.images.logo_url],
    ...(input.images.logo_2x_url      ? [['logo@2x.png',       input.images.logo_2x_url]      as [string, string]] : []),
    ['icon.png', input.images.icon_url ?? input.images.logo_url],
    ...(input.images.icon_2x_url      ? [['icon@2x.png',       input.images.icon_2x_url]      as [string, string]] : []),
  ];

  if (appleStyle === 'storeCard') {
    // All three strip scales are required on real devices — fall back up the chain when not provided.
    const strip1x = input.images.strip_url;
    const strip2x = input.images.strip_2x_url ?? strip1x;
    const strip3x = input.images.strip_3x_url ?? strip2x;
    if (strip1x) imageEntries.push(['strip.png',    strip1x]);
    if (strip2x) imageEntries.push(['strip@2x.png', strip2x]);
    if (strip3x) imageEntries.push(['strip@3x.png', strip3x]);
  } else {
    // Thumbnail image for generic
    if (input.images.thumbnail_url)    imageEntries.push(['thumbnail.png',    input.images.thumbnail_url]);
    if (input.images.thumbnail_2x_url) imageEntries.push(['thumbnail@2x.png', input.images.thumbnail_2x_url]);
  }

  // hero_url maps to Google Wallet heroImage — not used by Apple generic/storeCard.
  // background.png is only valid for eventTicket passes; omit for other types.

  // Validate all URLs (parallel HEAD requests)
  await Promise.all(imageEntries.map(([, url]) => validateImageUrl(url)));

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
        ...(input.themeConfig.apple_logo_text ? { logoText: buildStudentData(input.student)[input.themeConfig.apple_logo_text.field] } : {}),
        ...(appleStyle === 'storeCard' ? { suppressStripShine: false } : {}),
        ...safeOverrides,
        ...(input.voided ? { voided: true } : {}),
      },
    );

    pass.type = input.themeConfig.apple_pass_style ?? 'generic';

    // Barcode — use object form when altText is configured, plain string otherwise
    const barcodeMessage = `${input.student.verification_url}/${input.verificationId}`;
    if (input.themeConfig.barcode_alt_text) {
      const studentData = buildStudentData(input.student);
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
    const studentData = buildStudentData(input.student);

    /** Push canonical fields to an Apple field array */
    function applyFields(
      fields: CanonicalField[] | undefined,
      target: { push: (field: { key: string; label: string; value: string }) => void },
    ): void {
      if (!fields || fields.length === 0) return;
      fields.forEach((f, i) => {
        target.push({
          key:   resolveFieldKey(f, i),
          label: resolveFieldLabel(f),
          value: resolveFieldValue(f, studentData),
        });
      });
    }

    applyFields(positions.header,    pass.headerFields);
    // storeCard has no primary section — strip image occupies that area
    if (appleStyle !== 'storeCard') {
      applyFields(positions.primary,   pass.primaryFields);
    }
    applyFields(positions.secondary, pass.secondaryFields);
    applyFields(positions.auxiliary, pass.auxiliaryFields);
    applyFields(positions.back,      pass.backFields);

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
  // Step 5: Download images and add to pass
  // ------------------------------------------------------------------
  const imageBuffers = await Promise.all(
    imageEntries.map(async ([filename, url]) => {
      const buf = await downloadImage(url);
      return [filename, buf] as [string, Buffer];
    }),
  );

  // Parse background color once for strip flattening
  const bgHex = input.themeConfig.colors.background;
  const bgR = parseInt(bgHex.slice(1, 3), 16);
  const bgG = parseInt(bgHex.slice(3, 5), 16);
  const bgB = parseInt(bgHex.slice(5, 7), 16);

  try {
    for (const [filename, buf] of imageBuffers) {
      // Apple Wallet on real devices silently drops RGBA strip images.
      // Composite onto the pass background so transparent areas blend seamlessly.
      const finalBuf = filename.startsWith('strip') ? flattenPngAlpha(buf, bgR, bgG, bgB) : buf;
      pass.addBuffer(filename, finalBuf);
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
