import type { FastifyInstance } from 'fastify';
import { createVerify } from 'node:crypto';
import { eq, and, isNull } from 'drizzle-orm';
import { passes } from '../../../db/schema.js';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface GoogleCallbackBody {
  signature: string;
  intermediateSigningKey: {
    signedKey: string;
    signatures: string[];
  };
  protocolVersion: 'ECv2SigningOnly';
  signedMessage: string;
}

interface GoogleSignedKey {
  keyValue: string;       // base64 SPKI DER (may be 65-byte raw EC point or 91-byte SPKI)
  keyExpiration: string;  // ms timestamp as string
}

interface GoogleCallbackSignedMessage {
  classId: string;       // "{issuerId}.{tenantId}.{themeId}"
  objectId: string;      // "{issuerId}.{tenantId}_{passUuid}"
  eventType: 'save' | 'del';
  nonce: string;
  expTimeMillis: number; // ms since epoch
}

interface GoogleRootKey {
  keyValue: string;
  protocolVersion: string;
}

// ---------------------------------------------------------------------------
// Root key cache (module-level, ~1 hour TTL)
// ---------------------------------------------------------------------------

let cachedKeys: GoogleRootKey[] = [];
let keysCachedAt = 0;
const KEY_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour
const GOOGLE_KEYS_URL = 'https://pay.google.com/gp/m/issuer/keys';
const SENDER_ID = 'GooglePayPasses';

// Exported for test cache invalidation
export function _resetKeyCache(): void {
  cachedKeys = [];
  keysCachedAt = 0;
}

async function getRootKeys(): Promise<GoogleRootKey[]> {
  if (Date.now() - keysCachedAt < KEY_CACHE_TTL_MS && cachedKeys.length > 0) {
    return cachedKeys;
  }
  const res = await fetch(GOOGLE_KEYS_URL);
  const data = (await res.json()) as { keys: GoogleRootKey[] };
  cachedKeys = data.keys.filter((k) => k.protocolVersion === 'ECv2SigningOnly');
  keysCachedAt = Date.now();
  return cachedKeys;
}

// ---------------------------------------------------------------------------
// Signed string builder (ECv2SigningOnly protocol)
// ---------------------------------------------------------------------------

function buildSignedString(...parts: string[]): Buffer {
  const buffers: Buffer[] = [];
  for (const part of parts) {
    const encoded = Buffer.from(part, 'utf8');
    const len = Buffer.alloc(4);
    len.writeUInt32LE(encoded.length, 0);
    buffers.push(len, encoded);
  }
  return Buffer.concat(buffers);
}

// ---------------------------------------------------------------------------
// SPKI envelope for raw EC point (uncompressed 04||x||y, 65 bytes)
// ---------------------------------------------------------------------------

// secp256r1 (prime256v1) SPKI header — wraps a raw 65-byte uncompressed EC point
const EC_P256_SPKI_HEADER = Buffer.from(
  '3059301306072a8648ce3d020106082a8648ce3d030107034200',
  'hex',
);

function toSpkiDer(keyValueBase64: string): Buffer {
  const raw = Buffer.from(keyValueBase64, 'base64');
  if (raw.length === 65) {
    // Raw uncompressed EC point — wrap in SPKI envelope
    return Buffer.concat([EC_P256_SPKI_HEADER, raw]);
  }
  // Already SPKI-wrapped (91 bytes) — use directly
  return raw;
}

// ---------------------------------------------------------------------------
// ECv2SigningOnly verification
// ---------------------------------------------------------------------------

async function verifyECv2SigningOnly(
  body: GoogleCallbackBody,
  issuerId: string,
): Promise<boolean> {
  // Step 1: Fetch root keys
  const rootKeys = await getRootKeys();
  if (rootKeys.length === 0) {
    return false;
  }

  // Step 2: Build the message that was signed by the root key over the intermediate key
  const intermediateMsg = buildSignedString(SENDER_ID, 'ECv2SigningOnly', body.intermediateSigningKey.signedKey);

  // Step 3: Verify intermediate key against at least one root key
  let intermediateKeyValid = false;
  for (const rootKey of rootKeys) {
    const rootKeyDer = toSpkiDer(rootKey.keyValue);
    for (const sigBase64 of body.intermediateSigningKey.signatures) {
      try {
        const verifier = createVerify('SHA256');
        verifier.update(intermediateMsg);
        const sigBuf = Buffer.from(sigBase64, 'base64');
        const rootCryptoKey = { key: rootKeyDer, format: 'der' as const, type: 'spki' as const };
        const ok = verifier.verify(rootCryptoKey, sigBuf);
        if (ok) {
          intermediateKeyValid = true;
          break;
        }
      } catch {
        // Try next key
      }
    }
    if (intermediateKeyValid) break;
  }

  if (!intermediateKeyValid) {
    return false;
  }

  // Step 4: Parse the intermediate signing key
  const signedKeyObj = JSON.parse(body.intermediateSigningKey.signedKey) as GoogleSignedKey;
  const intermediateKeyDer = toSpkiDer(signedKeyObj.keyValue);

  // Step 5: Build the message that was signed by the intermediate key over the signed message
  const messagePayload = buildSignedString(SENDER_ID, issuerId, 'ECv2SigningOnly', body.signedMessage);

  // Step 6: Verify the signature with the intermediate key
  try {
    const verifier = createVerify('SHA256');
    verifier.update(messagePayload);
    const sigBuf = Buffer.from(body.signature, 'base64');
    const intCryptoKey = { key: intermediateKeyDer, format: 'der' as const, type: 'spki' as const };
    return verifier.verify(intCryptoKey, sigBuf);
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// objectId parser
// ---------------------------------------------------------------------------

function parseObjectId(objectId: string): { tenantId: string; passUuid: string } | null {
  // format: "{issuerId}.{tenantId}_{passUuid}"
  const dotIdx = objectId.indexOf('.');
  if (dotIdx === -1) return null;
  const rest = objectId.slice(dotIdx + 1); // "{tenantId}_{passUuid}"
  const underscoreIdx = rest.indexOf('_');
  if (underscoreIdx === -1) return null;
  return { tenantId: rest.slice(0, underscoreIdx), passUuid: rest.slice(underscoreIdx + 1) };
}

// ---------------------------------------------------------------------------
// Route handler
// ---------------------------------------------------------------------------

async function googleCallbackRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.post<{ Body: GoogleCallbackBody }>(
    '/google-wallet/v1/callbacks',
    {
      schema: {
        tags: ['Google Wallet Callbacks'],
        body: {
          type: 'object',
          required: ['signature', 'intermediateSigningKey', 'protocolVersion', 'signedMessage'],
          properties: {
            signature: { type: 'string' },
            intermediateSigningKey: {
              type: 'object',
              required: ['signedKey', 'signatures'],
              properties: {
                signedKey: { type: 'string' },
                signatures: {
                  type: 'array',
                  items: { type: 'string' },
                },
              },
            },
            protocolVersion: { type: 'string' },
            signedMessage: { type: 'string' },
          },
        },
      },
    },
    async (request, reply) => {
      const ISSUER_ID = fastify.config.GOOGLE_WALLET_ISSUER_ID;

      // Verify ECv2SigningOnly signature
      let valid: boolean;
      try {
        valid = await verifyECv2SigningOnly(request.body, ISSUER_ID);
      } catch {
        return reply.code(400).send({
          error: { code: 'VERIFICATION_ERROR', message: 'Callback verification failed' },
        });
      }

      if (!valid) {
        return reply.code(400).send({
          error: { code: 'INVALID_SIGNATURE', message: 'Invalid callback signature' },
        });
      }

      // Parse and validate the signed message
      let msg: GoogleCallbackSignedMessage;
      try {
        msg = JSON.parse(request.body.signedMessage) as GoogleCallbackSignedMessage;
      } catch {
        return reply.code(400).send({
          error: { code: 'INVALID_MESSAGE', message: 'Invalid signedMessage JSON' },
        });
      }

      // Check expiry
      if (Date.now() > msg.expTimeMillis) {
        return reply.code(400).send({
          error: { code: 'EXPIRED_CALLBACK', message: 'Callback has expired' },
        });
      }

      // Parse objectId to extract passUuid (no DB lookup for tenantId needed)
      const parsed = parseObjectId(msg.objectId);
      if (!parsed) {
        // Silently ignore malformed objectIds
        request.log.warn({ objectId: msg.objectId }, 'Google callback: could not parse objectId');
        return reply.code(200).send();
      }

      const { passUuid, tenantId } = parsed;
      request.log.info({ passUuid, tenantId, eventType: msg.eventType }, 'Google wallet callback');

      if (msg.eventType === 'save') {
        // Idempotent: only set if currently NULL
        await fastify.db
          .update(passes)
          .set({ googleInstalledAt: new Date() })
          .where(and(eq(passes.id, passUuid), isNull(passes.googleInstalledAt)));
      } else if (msg.eventType === 'del') {
        // Record removal timestamp
        await fastify.db
          .update(passes)
          .set({ googleRemovedAt: new Date() })
          .where(eq(passes.id, passUuid));
      } else {
        request.log.warn({ eventType: msg.eventType }, 'Google callback: unknown eventType, ignoring');
      }

      return reply.code(200).send();
    },
  );
}

export const googleCallbackRoutesPlugin = googleCallbackRoutes;
