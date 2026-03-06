import { describe, it, expect } from 'vitest';
import { randomBytes } from 'node:crypto';
import {
  encrypt,
  decrypt,
  encryptToDb,
  decryptFromDb,
  getMasterKey,
} from './encryption.js';
import { AppError } from './errors.js';

// ---------------------------------------------------------------------------
// Gap 1: AES-256-GCM encryption (API-02)
// ---------------------------------------------------------------------------

describe('AES-256-GCM encryption module', () => {
  const masterKey = randomBytes(32);
  const plaintext = Buffer.from('Hello, test credential payload!');

  describe('encrypt / decrypt round-trip', () => {
    it('decrypted plaintext matches the original after encrypt + decrypt', () => {
      const payload = encrypt(plaintext, masterKey);
      const result = decrypt(payload, masterKey);
      expect(result.equals(plaintext)).toBe(true);
    });

    it('produces a 12-byte IV', () => {
      const payload = encrypt(plaintext, masterKey);
      expect(payload.iv.length).toBe(12);
    });

    it('produces a 16-byte GCM auth tag', () => {
      const payload = encrypt(plaintext, masterKey);
      expect(payload.authTag.length).toBe(16);
    });

    it('defaults keyId to "v1"', () => {
      const payload = encrypt(plaintext, masterKey);
      expect(payload.keyId).toBe('v1');
    });

    it('accepts an explicit keyId', () => {
      const payload = encrypt(plaintext, masterKey, 'v2');
      expect(payload.keyId).toBe('v2');
    });

    it('uses a fresh random IV each call (ciphertext differs)', () => {
      const p1 = encrypt(plaintext, masterKey);
      const p2 = encrypt(plaintext, masterKey);
      // IVs must differ
      expect(p1.iv.equals(p2.iv)).toBe(false);
    });
  });

  describe('decrypt rejects tampered data', () => {
    it('throws DECRYPTION_FAILED when decrypting with the wrong key', () => {
      const wrongKey = randomBytes(32);
      const payload = encrypt(plaintext, masterKey);
      let caught: unknown;
      try { decrypt(payload, wrongKey); } catch (e) { caught = e; }
      expect(caught instanceof AppError).toBe(true);
      expect((caught as AppError).code).toBe('DECRYPTION_FAILED');
    });

    it('throws DECRYPTION_FAILED when the auth tag is tampered', () => {
      const payload = encrypt(plaintext, masterKey);
      // Flip one byte in the auth tag
      payload.authTag[0] ^= 0xff;
      let caught: unknown;
      try { decrypt(payload, masterKey); } catch (e) { caught = e; }
      expect(caught instanceof AppError).toBe(true);
      expect((caught as AppError).code).toBe('DECRYPTION_FAILED');
    });
  });

  describe('input validation', () => {
    it('throws when plaintext is empty', () => {
      let caught: unknown;
      try { encrypt(Buffer.alloc(0), masterKey); } catch (e) { caught = e; }
      expect(caught instanceof AppError).toBe(true);
      expect((caught as AppError).code).toBe('ENCRYPTION_FAILED');
    });

    it('throws when master key is not 32 bytes', () => {
      const shortKey = Buffer.alloc(16);
      let caught: unknown;
      try { encrypt(plaintext, shortKey); } catch (e) { caught = e; }
      expect(caught instanceof AppError).toBe(true);
      expect((caught as AppError).code).toBe('INVALID_ENCRYPTION_KEY');
    });
  });

  describe('encryptToDb / decryptFromDb (database serialization helpers)', () => {
    it('encryptToDb returns base64 string fields suitable for TEXT columns', () => {
      const result = encryptToDb(plaintext, masterKey);
      expect(typeof result.encryptedData).toBe('string');
      expect(typeof result.iv).toBe('string');
      expect(typeof result.authTag).toBe('string');
      expect(typeof result.keyId).toBe('string');
      // Verify they are valid base64
      expect(() => Buffer.from(result.encryptedData, 'base64')).not.toThrow();
    });

    it('decryptFromDb recovers the original plaintext from the DB record', () => {
      const dbRecord = encryptToDb(plaintext, masterKey);
      const recovered = decryptFromDb(dbRecord, masterKey);
      expect(recovered.equals(plaintext)).toBe(true);
    });

    it('decryptFromDb throws when the master key is wrong', () => {
      const wrongKey = randomBytes(32);
      const dbRecord = encryptToDb(plaintext, masterKey);
      expect(() => decryptFromDb(dbRecord, wrongKey)).toThrow(AppError);
    });
  });

  describe('getMasterKey', () => {
    it('throws MISSING_ENCRYPTION_KEY when env var is absent', () => {
      const saved = process.env['CREDENTIAL_ENCRYPTION_KEY'];
      delete process.env['CREDENTIAL_ENCRYPTION_KEY'];
      let caught: unknown;
      try { getMasterKey(); } catch (e) { caught = e; }
      if (saved !== undefined) process.env['CREDENTIAL_ENCRYPTION_KEY'] = saved;
      expect(caught instanceof AppError).toBe(true);
      expect((caught as AppError).code).toBe('MISSING_ENCRYPTION_KEY');
    });

    it('throws INVALID_ENCRYPTION_KEY when env var is not 64 hex chars', () => {
      const saved = process.env['CREDENTIAL_ENCRYPTION_KEY'];
      process.env['CREDENTIAL_ENCRYPTION_KEY'] = 'tooshort';
      let caught: unknown;
      try { getMasterKey(); } catch (e) { caught = e; }
      if (saved !== undefined) {
        process.env['CREDENTIAL_ENCRYPTION_KEY'] = saved;
      } else {
        delete process.env['CREDENTIAL_ENCRYPTION_KEY'];
      }
      expect(caught instanceof AppError).toBe(true);
      expect((caught as AppError).code).toBe('INVALID_ENCRYPTION_KEY');
    });

    it('returns a 32-byte Buffer for a valid 64-char hex key', () => {
      const saved = process.env['CREDENTIAL_ENCRYPTION_KEY'];
      process.env['CREDENTIAL_ENCRYPTION_KEY'] = randomBytes(32).toString('hex');
      try {
        const key = getMasterKey();
        expect(Buffer.isBuffer(key)).toBe(true);
        expect(key.length).toBe(32);
      } finally {
        if (saved !== undefined) {
          process.env['CREDENTIAL_ENCRYPTION_KEY'] = saved;
        } else {
          delete process.env['CREDENTIAL_ENCRYPTION_KEY'];
        }
      }
    });
  });
});
