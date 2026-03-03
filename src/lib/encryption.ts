import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from 'node:crypto';
import { AppError } from './errors.js';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface EncryptedPayload {
  encryptedData: Buffer;
  iv: Buffer;
  authTag: Buffer;
  keyId: string;
}

/**
 * Database-serializable form of EncryptedPayload.
 * Buffers are base64-encoded strings for storage as TEXT columns.
 */
export interface EncryptedPayloadDb {
  encryptedData: string;
  iv: string;
  authTag: string;
  keyId: string;
}

// ---------------------------------------------------------------------------
// Core encrypt / decrypt
// ---------------------------------------------------------------------------

/**
 * Encrypt plaintext using AES-256-GCM.
 *
 * @param plaintext - Data to encrypt (must be non-empty)
 * @param masterKey - 32-byte (256-bit) encryption key
 * @param keyId - Key version identifier for future rotation support
 * @returns EncryptedPayload with ciphertext, IV, auth tag, and key ID
 */
export function encrypt(
  plaintext: Buffer,
  masterKey: Buffer,
  keyId = 'v1',
): EncryptedPayload {
  if (plaintext.length === 0) {
    throw new AppError(
      'ENCRYPTION_FAILED',
      'Plaintext must not be empty',
      400,
    );
  }

  validateMasterKey(masterKey);

  // 96-bit (12-byte) IV is the recommended size for GCM
  const iv = randomBytes(12);

  const cipher = createCipheriv('aes-256-gcm', masterKey, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext),
    cipher.final(),
  ]);

  // GCM auth tag is 16 bytes by default
  const authTag = cipher.getAuthTag();

  return {
    encryptedData: encrypted,
    iv,
    authTag,
    keyId,
  };
}

/**
 * Decrypt an AES-256-GCM encrypted payload.
 * Verifies the GCM authentication tag before returning plaintext.
 *
 * @param payload - Encrypted payload with ciphertext, IV, and auth tag
 * @param masterKey - 32-byte (256-bit) encryption key
 * @returns Decrypted plaintext Buffer
 * @throws AppError if auth tag verification fails (key mismatch or tampering)
 */
export function decrypt(payload: EncryptedPayload, masterKey: Buffer): Buffer {
  validateMasterKey(masterKey);

  try {
    const decipher = createDecipheriv(
      'aes-256-gcm',
      masterKey,
      payload.iv,
    );
    decipher.setAuthTag(payload.authTag);

    const decrypted = Buffer.concat([
      decipher.update(payload.encryptedData),
      decipher.final(),
    ]);

    return decrypted;
  } catch {
    throw new AppError(
      'DECRYPTION_FAILED',
      'Credential decryption failed -- possible key mismatch or data tampering',
      500,
    );
  }
}

// ---------------------------------------------------------------------------
// Database serialization helpers
// ---------------------------------------------------------------------------

/**
 * Encrypt plaintext and return base64-encoded strings suitable for
 * storage in TEXT database columns.
 *
 * @param plaintext - Data to encrypt
 * @param masterKey - Optional master key (defaults to getMasterKey())
 * @param keyId - Key version identifier
 */
export function encryptToDb(
  plaintext: Buffer,
  masterKey?: Buffer,
  keyId = 'v1',
): EncryptedPayloadDb {
  const key = masterKey ?? getMasterKey();
  const payload = encrypt(plaintext, key, keyId);

  return {
    encryptedData: payload.encryptedData.toString('base64'),
    iv: payload.iv.toString('base64'),
    authTag: payload.authTag.toString('base64'),
    keyId: payload.keyId,
  };
}

/**
 * Decrypt base64-encoded database fields back to a Buffer.
 *
 * @param record - Database record with base64-encoded encrypted fields
 * @param masterKey - Optional master key (defaults to getMasterKey())
 */
export function decryptFromDb(
  record: { encryptedData: string; iv: string; authTag: string },
  masterKey?: Buffer,
): Buffer {
  const key = masterKey ?? getMasterKey();

  const payload: EncryptedPayload = {
    encryptedData: Buffer.from(record.encryptedData, 'base64'),
    iv: Buffer.from(record.iv, 'base64'),
    authTag: Buffer.from(record.authTag, 'base64'),
    keyId: 'v1',
  };

  return decrypt(payload, key);
}

// ---------------------------------------------------------------------------
// Master key management
// ---------------------------------------------------------------------------

/**
 * Read and validate the master encryption key from the environment.
 *
 * @returns 32-byte Buffer parsed from the hex CREDENTIAL_ENCRYPTION_KEY env var
 * @throws Error if the env var is missing or not exactly 64 hex characters (32 bytes)
 */
export function getMasterKey(): Buffer {
  const hexKey = process.env['CREDENTIAL_ENCRYPTION_KEY'];

  if (!hexKey) {
    throw new AppError(
      'MISSING_ENCRYPTION_KEY',
      'CREDENTIAL_ENCRYPTION_KEY environment variable is not set',
      500,
    );
  }

  if (hexKey.length !== 64) {
    throw new AppError(
      'INVALID_ENCRYPTION_KEY',
      `CREDENTIAL_ENCRYPTION_KEY must be exactly 64 hex characters (32 bytes), got ${hexKey.length}`,
      500,
    );
  }

  const keyBuffer = Buffer.from(hexKey, 'hex');

  if (keyBuffer.length !== 32) {
    throw new AppError(
      'INVALID_ENCRYPTION_KEY',
      'CREDENTIAL_ENCRYPTION_KEY produced an invalid 32-byte key after hex decoding',
      500,
    );
  }

  return keyBuffer;
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function validateMasterKey(masterKey: Buffer): void {
  if (!masterKey || masterKey.length !== 32) {
    throw new AppError(
      'INVALID_ENCRYPTION_KEY',
      `Master key must be exactly 32 bytes for AES-256-GCM, got ${masterKey?.length ?? 0}`,
      500,
    );
  }
}
