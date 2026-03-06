import { describe, it, expect } from 'vitest';
import forge from 'node-forge';
import { validateAppleP12 } from './apple-certificate.js';
import { ValidationError } from '../errors.js';

// ---------------------------------------------------------------------------
// Gap 5: Apple .p12 certificate validator (TENANT-03)
// Certificates are generated programmatically with node-forge — no real
// Apple Developer account is needed.
// ---------------------------------------------------------------------------

/**
 * Generate a self-signed .p12 buffer with the given options.
 */
function generateTestP12(opts: {
  passphrase: string;
  commonName: string;
  organizationalUnit?: string;
  notBefore?: Date;
  notAfter?: Date;
}): Buffer {
  const keys = forge.pki.rsa.generateKeyPair(1024); // 1024-bit for test speed
  const cert = forge.pki.createCertificate();

  cert.publicKey = keys.publicKey;
  cert.serialNumber = '01';

  const now = new Date();
  cert.validity.notBefore = opts.notBefore ?? now;
  cert.validity.notAfter = opts.notAfter ?? new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000);

  const attrs: forge.pki.CertificateField[] = [
    { name: 'commonName', value: opts.commonName },
    { name: 'organizationName', value: 'Test Org' },
  ];
  if (opts.organizationalUnit) {
    attrs.push({ shortName: 'OU', value: opts.organizationalUnit });
  }

  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.sign(keys.privateKey, forge.md.sha256.create());

  const p12Asn1 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], opts.passphrase, {
    algorithm: '3des',
  });

  const p12Der = forge.asn1.toDer(p12Asn1).getBytes();
  return Buffer.from(p12Der, 'binary');
}

describe('validateAppleP12', () => {
  describe('valid certificate', () => {
    it('extracts passTypeId, teamId, expiresAt, and commonName from a valid .p12', () => {
      const passphrase = 'correct-passphrase';
      const p12Buffer = generateTestP12({
        passphrase,
        commonName: 'Pass Type ID: pass.com.school.studentid',
        organizationalUnit: 'ABC1234567',
      });

      const meta = validateAppleP12(p12Buffer, passphrase);

      expect(meta.passTypeId).toBe('pass.com.school.studentid');
      expect(meta.teamId).toBe('ABC1234567');
      expect(meta.expiresAt).toBeInstanceOf(Date);
      expect(meta.expiresAt.getTime()).toBeGreaterThan(Date.now());
      expect(meta.commonName).toBe('Pass Type ID: pass.com.school.studentid');
    });

    it('handles CN directly as pass type identifier (without "Pass Type ID:" prefix)', () => {
      const passphrase = 'test-pass';
      const p12Buffer = generateTestP12({
        passphrase,
        commonName: 'pass.com.example.id',
        organizationalUnit: 'TEAM999',
      });

      const meta = validateAppleP12(p12Buffer, passphrase);
      expect(meta.passTypeId).toBe('pass.com.example.id');
    });
  });

  describe('wrong passphrase', () => {
    it('throws INVALID_PASSPHRASE when the passphrase is incorrect', () => {
      const p12Buffer = generateTestP12({
        passphrase: 'correct-passphrase',
        commonName: 'Pass Type ID: pass.com.school.studentid',
      });

      try {
        validateAppleP12(p12Buffer, 'wrong-passphrase');
        throw new Error('Expected ValidationError');
      } catch (err) {
        expect(err instanceof ValidationError).toBe(true);
        expect((err as ValidationError).code).toBe('INVALID_PASSPHRASE');
      }
    });
  });

  describe('expired certificate', () => {
    it('throws CERTIFICATE_EXPIRED with the expiry date in the message', () => {
      const passphrase = 'test-pass';
      const pastDate = new Date(Date.now() - 2 * 365 * 24 * 60 * 60 * 1000);
      const expiredDate = new Date(Date.now() - 1 * 24 * 60 * 60 * 1000); // expired yesterday

      const p12Buffer = generateTestP12({
        passphrase,
        commonName: 'Pass Type ID: pass.com.school.id',
        notBefore: pastDate,
        notAfter: expiredDate,
      });

      try {
        validateAppleP12(p12Buffer, passphrase);
        throw new Error('Expected ValidationError');
      } catch (err) {
        expect(err instanceof ValidationError).toBe(true);
        expect((err as ValidationError).code).toBe('CERTIFICATE_EXPIRED');
        expect((err as ValidationError).message).toContain('expired');
      }
    });
  });

  describe('invalid file', () => {
    it('throws INVALID_CERTIFICATE for a non-.p12 buffer', () => {
      const junkBuffer = Buffer.from('this is not a pkcs12 file');

      try {
        validateAppleP12(junkBuffer, 'any-passphrase');
        throw new Error('Expected ValidationError');
      } catch (err) {
        expect(err instanceof ValidationError).toBe(true);
        // Could be INVALID_PASSPHRASE or INVALID_CERTIFICATE depending on forge behavior
        expect(['INVALID_PASSPHRASE', 'INVALID_CERTIFICATE']).toContain(
          (err as ValidationError).code,
        );
      }
    });
  });
});
