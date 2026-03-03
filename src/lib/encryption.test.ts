/**
 * Inline smoke test for encryption round-trip.
 * Run with: npx tsx src/lib/encryption.test.ts
 */
import { randomBytes } from 'node:crypto';
import { encrypt, decrypt, encryptToDb, decryptFromDb } from './encryption.js';

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`FAIL: ${message}`);
  }
  console.log(`PASS: ${message}`);
}

// Test 1: Round-trip encrypt/decrypt
const masterKey = randomBytes(32);
const plaintext = Buffer.from('Hello, World! This is a test credential.');

const payload = encrypt(plaintext, masterKey, 'v1');
assert(payload.iv.length === 12, 'IV is 12 bytes');
assert(payload.authTag.length === 16, 'Auth tag is 16 bytes');
assert(payload.keyId === 'v1', 'Key ID is v1');

const decrypted = decrypt(payload, masterKey);
assert(plaintext.equals(decrypted), 'Decrypted plaintext matches original');

// Test 2: Wrong key throws error
const wrongKey = randomBytes(32);
try {
  decrypt(payload, wrongKey);
  throw new Error('FAIL: Wrong key should have thrown');
} catch (err) {
  if (err instanceof Error && err.message.startsWith('FAIL:')) throw err;
  assert(true, 'Wrong key throws DECRYPTION_FAILED error');
}

// Test 3: encryptToDb / decryptFromDb round-trip
const dbPayload = encryptToDb(plaintext, masterKey);
assert(typeof dbPayload.encryptedData === 'string', 'encryptedData is a string');
assert(typeof dbPayload.iv === 'string', 'iv is a string');
assert(typeof dbPayload.authTag === 'string', 'authTag is a string');

const dbDecrypted = decryptFromDb(dbPayload, masterKey);
assert(plaintext.equals(dbDecrypted), 'DB round-trip matches original');

// Test 4: Empty plaintext throws
try {
  encrypt(Buffer.alloc(0), masterKey);
  throw new Error('FAIL: Empty plaintext should have thrown');
} catch (err) {
  if (err instanceof Error && err.message.startsWith('FAIL:')) throw err;
  assert(true, 'Empty plaintext throws error');
}

// Test 5: Wrong key size throws
try {
  encrypt(plaintext, Buffer.alloc(16)); // 16 bytes instead of 32
  throw new Error('FAIL: Wrong key size should have thrown');
} catch (err) {
  if (err instanceof Error && err.message.startsWith('FAIL:')) throw err;
  assert(true, 'Wrong key size throws error');
}

console.log('\nAll encryption tests passed.');
