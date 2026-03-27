import { describe, it, expect, vi, beforeEach } from 'vitest';
import Fastify from 'fastify';
import fp from 'fastify-plugin';
import { createSign, generateKeyPairSync } from 'node:crypto';
import { errorHandlerPlugin } from '../../../plugins/error-handler.js';

// ---------------------------------------------------------------------------
// Module-level mock for fetch — must be declared before imports that use it
// ---------------------------------------------------------------------------

vi.mock('node:crypto', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:crypto')>();
  return actual; // use real crypto — we build real signatures in tests
});

// ---------------------------------------------------------------------------
// Test helpers: generate EC key pairs and sign payloads
// ---------------------------------------------------------------------------

function buildSignedStringBuffer(...parts: string[]): Buffer {
  const buffers: Buffer[] = [];
  for (const part of parts) {
    const encoded = Buffer.from(part, 'utf8');
    const len = Buffer.alloc(4);
    len.writeUInt32LE(encoded.length, 0);
    buffers.push(len, encoded);
  }
  return Buffer.concat(buffers);
}

const SENDER_ID = 'GooglePayPasses';

/**
 * Generate a valid ECv2SigningOnly payload for testing.
 * Returns the payload + root key public key (DER SPKI) for mocking Google's key endpoint.
 */
function buildValidPayload(opts: {
  issuerId: string;
  objectId: string;
  eventType: 'save' | 'del';
  expTimeMillis?: number;
}): {
  body: {
    signature: string;
    intermediateSigningKey: {
      signedKey: string;
      signatures: string[];
    };
    protocolVersion: string;
    signedMessage: string;
  };
  rootPublicKeyDer: string; // base64 DER SPKI
} {
  const expTimeMillis = opts.expTimeMillis ?? Date.now() + 60_000;

  // 1. Generate root key pair (EC prime256v1)
  const { privateKey: rootPriv, publicKey: rootPub } = generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
  });

  // 2. Generate intermediate key pair
  const { privateKey: intPriv, publicKey: intPub } = generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
  });

  // 3. Export intermediate public key as base64 SPKI DER
  const intPubDer = intPub.export({ type: 'spki', format: 'der' }) as Buffer;
  const keyExpiration = String(expTimeMillis + 3_600_000); // key expires 1hr after message

  const signedKeyObj = { keyValue: intPubDer.toString('base64'), keyExpiration };
  const signedKeyStr = JSON.stringify(signedKeyObj);

  // 4. Root signs the intermediate key
  const intermediateMsg = buildSignedStringBuffer(SENDER_ID, 'ECv2SigningOnly', signedKeyStr);
  const intSig = createSign('SHA256').update(intermediateMsg).sign(rootPriv);

  // 5. Build signed message
  const nonce = 'test-nonce-12345';
  const signedMsgObj = {
    classId: `${opts.issuerId}.test-tenant.test-theme`,
    objectId: opts.objectId,
    eventType: opts.eventType,
    nonce,
    expTimeMillis,
  };
  const signedMessage = JSON.stringify(signedMsgObj);

  // 6. Intermediate key signs the signed message
  const messagePayload = buildSignedStringBuffer(SENDER_ID, opts.issuerId, 'ECv2SigningOnly', signedMessage);
  const msgSig = createSign('SHA256').update(messagePayload).sign(intPriv);

  // 7. Export root public key as DER SPKI (base64)
  const rootPubDer = rootPub.export({ type: 'spki', format: 'der' }) as Buffer;

  return {
    body: {
      signature: msgSig.toString('base64'),
      intermediateSigningKey: {
        signedKey: signedKeyStr,
        signatures: [intSig.toString('base64')],
      },
      protocolVersion: 'ECv2SigningOnly',
      signedMessage,
    },
    rootPublicKeyDer: rootPubDer.toString('base64'),
  };
}

// ---------------------------------------------------------------------------
// Imports after helper setup
// ---------------------------------------------------------------------------

import { googleCallbackRoutesPlugin, _resetKeyCache } from './callbacks.js';

// ---------------------------------------------------------------------------
// App builder
// ---------------------------------------------------------------------------

const ISSUER_ID = '3388000000023079735';
const PASS_UUID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const TENANT_ID = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const OBJECT_ID = `${ISSUER_ID}.${TENANT_ID}_${PASS_UUID}`;

async function buildCallbackApp(opts: { mockFetch?: typeof fetch; mockDb?: object } = {}) {
  const app = Fastify({ logger: false });

  if (opts.mockFetch) {
    vi.stubGlobal('fetch', opts.mockFetch);
  }

  await app.register(
    fp(
      async (fastify) => {
        fastify.decorate('db', (opts.mockDb ?? {}) as never);
        fastify.decorate('sql', {} as never);
        fastify.decorate('config', {
          GOOGLE_WALLET_ISSUER_ID: ISSUER_ID,
        } as never);
      },
      { name: 'database' },
    ),
  );

  await app.register(errorHandlerPlugin);
  await app.register(googleCallbackRoutesPlugin);
  await app.ready();
  return app;
}

function buildMockDb(opts: {
  updateRows?: number;
} = {}) {
  const updateChain = {
    set: vi.fn().mockReturnThis(),
    where: vi.fn().mockResolvedValue({ rowCount: opts.updateRows ?? 1 }),
  };
  return {
    update: vi.fn().mockReturnValue(updateChain),
    _updateChain: updateChain,
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('POST /google-wallet/v1/callbacks', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    // Reset module-level key cache so each test uses its own generated keys
    _resetKeyCache();
  });

  // -------------------------------------------------------------------------
  // GCALL-01: Invalid / expired callbacks return 400
  // -------------------------------------------------------------------------

  it('GCALL-01: returns 400 for missing required fields (malformed body)', async () => {
    const mockDb = buildMockDb();
    const app = await buildCallbackApp({ mockDb });

    const res = await app.inject({
      method: 'POST',
      url: '/google-wallet/v1/callbacks',
      payload: { notAValidBody: true },
    });

    expect(res.statusCode).toBe(400);
  });

  it('GCALL-01: returns 400 when root key verification fails (invalid signature)', async () => {
    // Build a valid payload then tamper with it
    const { body, rootPublicKeyDer } = buildValidPayload({
      issuerId: ISSUER_ID,
      objectId: OBJECT_ID,
      eventType: 'save',
    });

    // Tamper with the signature
    const tamperedBody = {
      ...body,
      signature: Buffer.from('not-a-valid-signature').toString('base64'),
    };

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        keys: [{ keyValue: rootPublicKeyDer, protocolVersion: 'ECv2SigningOnly' }],
      }),
    } as Response);

    const mockDb = buildMockDb();
    const app = await buildCallbackApp({ mockFetch, mockDb });

    const res = await app.inject({
      method: 'POST',
      url: '/google-wallet/v1/callbacks',
      payload: tamperedBody,
    });

    expect(res.statusCode).toBe(400);
    const json = res.json<{ error: { code: string } }>();
    expect(json.error.code).toMatch(/INVALID_SIGNATURE|VERIFICATION_ERROR/);
  });

  it('GCALL-01: returns 400 when callback has expired (expTimeMillis in past)', async () => {
    const expiredExpTime = Date.now() - 10_000; // 10 seconds in the past

    const { body, rootPublicKeyDer } = buildValidPayload({
      issuerId: ISSUER_ID,
      objectId: OBJECT_ID,
      eventType: 'save',
      expTimeMillis: expiredExpTime,
    });

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        keys: [{ keyValue: rootPublicKeyDer, protocolVersion: 'ECv2SigningOnly' }],
      }),
    } as Response);

    const mockDb = buildMockDb();
    const app = await buildCallbackApp({ mockFetch, mockDb });

    const res = await app.inject({
      method: 'POST',
      url: '/google-wallet/v1/callbacks',
      payload: body,
    });

    expect(res.statusCode).toBe(400);
    const json = res.json<{ error: { code: string } }>();
    expect(json.error.code).toBe('EXPIRED_CALLBACK');
  });

  // -------------------------------------------------------------------------
  // GCALL-02: Valid OBJECT_SAVE sets google_installed_at
  // -------------------------------------------------------------------------

  it('GCALL-02: OBJECT_SAVE sets google_installed_at on pass (returns 200)', async () => {
    const { body, rootPublicKeyDer } = buildValidPayload({
      issuerId: ISSUER_ID,
      objectId: OBJECT_ID,
      eventType: 'save',
    });

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        keys: [{ keyValue: rootPublicKeyDer, protocolVersion: 'ECv2SigningOnly' }],
      }),
    } as Response);

    const mockDb = buildMockDb();
    const app = await buildCallbackApp({ mockFetch, mockDb });

    const res = await app.inject({
      method: 'POST',
      url: '/google-wallet/v1/callbacks',
      payload: body,
    });

    expect(res.statusCode).toBe(200);
    expect(mockDb.update).toHaveBeenCalledOnce();
    const setArg = mockDb._updateChain.set.mock.calls[0]?.[0];
    expect(setArg).toHaveProperty('googleInstalledAt');
    expect(setArg.googleInstalledAt).toBeInstanceOf(Date);
  });

  it('GCALL-02: OBJECT_SAVE is idempotent (only sets if NULL — WHERE isNull check)', async () => {
    const { body, rootPublicKeyDer } = buildValidPayload({
      issuerId: ISSUER_ID,
      objectId: OBJECT_ID,
      eventType: 'save',
    });

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        keys: [{ keyValue: rootPublicKeyDer, protocolVersion: 'ECv2SigningOnly' }],
      }),
    } as Response);

    const mockDb = buildMockDb();
    const app = await buildCallbackApp({ mockFetch, mockDb });

    const res = await app.inject({
      method: 'POST',
      url: '/google-wallet/v1/callbacks',
      payload: body,
    });

    expect(res.statusCode).toBe(200);
    // The WHERE clause should include isNull check — verify update was called with where
    expect(mockDb._updateChain.where).toHaveBeenCalled();
  });

  // -------------------------------------------------------------------------
  // GCALL-02: Valid OBJECT_DELETE sets google_removed_at
  // -------------------------------------------------------------------------

  it('GCALL-02: OBJECT_DELETE sets google_removed_at on pass (returns 200)', async () => {
    const { body, rootPublicKeyDer } = buildValidPayload({
      issuerId: ISSUER_ID,
      objectId: OBJECT_ID,
      eventType: 'del',
    });

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        keys: [{ keyValue: rootPublicKeyDer, protocolVersion: 'ECv2SigningOnly' }],
      }),
    } as Response);

    const mockDb = buildMockDb();
    const app = await buildCallbackApp({ mockFetch, mockDb });

    const res = await app.inject({
      method: 'POST',
      url: '/google-wallet/v1/callbacks',
      payload: body,
    });

    expect(res.statusCode).toBe(200);
    expect(mockDb.update).toHaveBeenCalledOnce();
    const setArg = mockDb._updateChain.set.mock.calls[0]?.[0];
    expect(setArg).toHaveProperty('googleRemovedAt');
    expect(setArg.googleRemovedAt).toBeInstanceOf(Date);
  });

  // -------------------------------------------------------------------------
  // Robustness: unknown objectId silently returns 200
  // -------------------------------------------------------------------------

  it('returns 200 even when objectId format is unparseable (malformed objectId)', async () => {
    const { body, rootPublicKeyDer } = buildValidPayload({
      issuerId: ISSUER_ID,
      objectId: 'not-a-valid-object-id',
      eventType: 'save',
    });

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        keys: [{ keyValue: rootPublicKeyDer, protocolVersion: 'ECv2SigningOnly' }],
      }),
    } as Response);

    const mockDb = buildMockDb();
    const app = await buildCallbackApp({ mockFetch, mockDb });

    const res = await app.inject({
      method: 'POST',
      url: '/google-wallet/v1/callbacks',
      payload: body,
    });

    expect(res.statusCode).toBe(200);
    // No DB update should have been attempted
    expect(mockDb.update).not.toHaveBeenCalled();
  });

  it('returns 200 even when pass UUID is not found in DB (idempotent)', async () => {
    const { body, rootPublicKeyDer } = buildValidPayload({
      issuerId: ISSUER_ID,
      objectId: OBJECT_ID,
      eventType: 'save',
    });

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        keys: [{ keyValue: rootPublicKeyDer, protocolVersion: 'ECv2SigningOnly' }],
      }),
    } as Response);

    // DB update affects 0 rows (pass not found) — still succeeds
    const mockDb = buildMockDb({ updateRows: 0 });
    const app = await buildCallbackApp({ mockFetch, mockDb });

    const res = await app.inject({
      method: 'POST',
      url: '/google-wallet/v1/callbacks',
      payload: body,
    });

    expect(res.statusCode).toBe(200);
  });

  // -------------------------------------------------------------------------
  // Branch coverage: unknown eventType returns 200, no DB update
  // -------------------------------------------------------------------------

  it('returns 200 and skips DB update for unknown eventType', async () => {
    const { body, rootPublicKeyDer } = buildValidPayload({
      issuerId: ISSUER_ID,
      objectId: OBJECT_ID,
      eventType: 'unknown' as 'save', // cast to bypass type restriction
    });

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        keys: [{ keyValue: rootPublicKeyDer, protocolVersion: 'ECv2SigningOnly' }],
      }),
    } as Response);

    const mockDb = buildMockDb();
    const app = await buildCallbackApp({ mockFetch, mockDb });

    const res = await app.inject({
      method: 'POST',
      url: '/google-wallet/v1/callbacks',
      payload: body,
    });

    expect(res.statusCode).toBe(200);
    // No DB update should have been attempted for an unknown eventType
    expect(mockDb.update).not.toHaveBeenCalled();
  });
});
