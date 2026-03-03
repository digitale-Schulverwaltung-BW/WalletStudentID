import forge from 'node-forge';
import { ValidationError } from '../errors.js';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface AppleCertMetadata {
  passTypeId: string;   // e.g., "pass.com.school.studentid"
  teamId: string;       // Apple Developer Team ID
  expiresAt: Date;      // Certificate expiration date
  commonName: string;   // Full CN from certificate subject
}

// ---------------------------------------------------------------------------
// Validator
// ---------------------------------------------------------------------------

/**
 * Validate an Apple .p12 certificate file.
 *
 * Parses the PKCS#12 container, verifies the passphrase, finds the Pass Type
 * ID signing certificate, checks expiration, and extracts metadata.
 *
 * @param p12Buffer - Raw bytes of the .p12 / PKCS#12 file
 * @param passphrase - Passphrase used to decrypt the PKCS#12 container
 * @returns Extracted certificate metadata
 * @throws ValidationError with specific codes for all failure modes
 */
export function validateAppleP12(
  p12Buffer: Buffer,
  passphrase: string,
): AppleCertMetadata {
  // Step 1: Parse the PKCS#12 container using node-forge
  let p12: forge.pkcs12.Pkcs12Pfx;

  try {
    const p12Asn1 = forge.asn1.fromDer(
      forge.util.createBuffer(p12Buffer.toString('binary')),
    );
    p12 = forge.pkcs12.pkcs12FromAsn1(p12Asn1, passphrase);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);

    // node-forge throws a generic error with message containing "Invalid password"
    // or "PKCS12 MAC could not be verified" when the passphrase is wrong.
    if (
      message.toLowerCase().includes('invalid password') ||
      message.toLowerCase().includes('mac could not be verified') ||
      message.toLowerCase().includes('mac verify failure') ||
      message.toLowerCase().includes('wrong password') ||
      message.toLowerCase().includes('decryption failed')
    ) {
      throw new ValidationError(
        'INVALID_PASSPHRASE',
        'The .p12 passphrase is incorrect',
      );
    }

    throw new ValidationError(
      'INVALID_CERTIFICATE',
      `The file is not a valid .p12 certificate: ${message}`,
    );
  }

  // Step 2: Extract certificate bags
  const certBags = p12.getBags({ bagType: forge.pki.oids.certBag });
  const bags = certBags[forge.pki.oids.certBag] ?? [];

  // Step 3: Find the Pass Type ID signing certificate
  // Apple Pass Type ID certificates have a CN starting with "Pass Type ID:"
  let signingCert: forge.pki.Certificate | null = null;

  for (const bag of bags) {
    const cert = bag.cert;
    if (!cert) continue;

    const cnAttr = cert.subject.getField('CN');
    if (!cnAttr) continue;

    const cn: string = cnAttr.value as string;

    // Pass Type ID certificates have CN starting with "Pass Type ID:"
    if (cn.startsWith('Pass Type ID:') || cn.startsWith('pass.')) {
      signingCert = cert;
      break;
    }
  }

  // If no dedicated signing cert found, try the first certificate with a CN
  if (!signingCert && bags.length > 0) {
    for (const bag of bags) {
      if (bag.cert) {
        const cnAttr = bag.cert.subject.getField('CN');
        if (cnAttr) {
          signingCert = bag.cert;
          break;
        }
      }
    }
  }

  if (!signingCert) {
    throw new ValidationError(
      'NO_SIGNING_CERT',
      'No Pass Type ID certificate found in the .p12 file',
    );
  }

  // Step 4: Check expiration
  const expiresAt = signingCert.validity.notAfter;
  if (expiresAt < new Date()) {
    throw new ValidationError(
      'CERTIFICATE_EXPIRED',
      `Certificate expired on ${expiresAt.toISOString()}. Upload a renewed certificate.`,
    );
  }

  // Step 5: Extract Pass Type ID from CN
  // CN looks like: "Pass Type ID: pass.com.example.studentid"
  const cnAttr = signingCert.subject.getField('CN');
  const commonName: string = cnAttr ? (cnAttr.value as string) : '';

  let passTypeId: string;
  if (commonName.startsWith('Pass Type ID:')) {
    passTypeId = commonName.replace('Pass Type ID:', '').trim();
  } else {
    // CN might directly be the pass type identifier (e.g., "pass.com.example.id")
    passTypeId = commonName.trim();
  }

  // Step 6: Extract Team ID from OU (Organizational Unit) field
  const ouAttr = signingCert.subject.getField('OU');
  const teamId: string = ouAttr ? (ouAttr.value as string) : '';

  return {
    passTypeId,
    teamId,
    expiresAt,
    commonName,
  };
}
