import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  LINK_TTL_SECONDS,
  generateDownloadToken,
  verifyDownloadToken,
  buildAppleDownloadUrl,
} from './link-tokens.js';
import { createHmac } from 'node:crypto';

// ---------------------------------------------------------------------------
// Gap PASS-11 (03-01): HMAC download token module
// ---------------------------------------------------------------------------

const SECRET = 'test-secret-key';
const PASS_ID = 'abc123-pass-uuid';

afterEach(() => {
  vi.useRealTimers();
});

describe('LINK_TTL_SECONDS constant', () => {
  it('equals 900 seconds (15 minutes)', () => {
    expect(LINK_TTL_SECONDS).toBe(900);
  });
});

describe('generateDownloadToken', () => {
  it('returns a base64url string that decodes to JSON with passId, expiresAt, and sig', () => {
    const token = generateDownloadToken(PASS_ID, SECRET);
    const decoded = JSON.parse(Buffer.from(token, 'base64url').toString('utf8'));

    expect(decoded.passId).toBe(PASS_ID);
    expect(typeof decoded.expiresAt).toBe('number');
    expect(typeof decoded.sig).toBe('string');
  });

  it('expiresAt is approximately Date.now()/1000 + 900', () => {
    const before = Math.floor(Date.now() / 1000) + 900;
    const token = generateDownloadToken(PASS_ID, SECRET);
    const after = Math.floor(Date.now() / 1000) + 900;

    const decoded = JSON.parse(Buffer.from(token, 'base64url').toString('utf8'));
    expect(decoded.expiresAt).toBeGreaterThanOrEqual(before);
    expect(decoded.expiresAt).toBeLessThanOrEqual(after);
  });

  it('sig is a hex string matching HMAC-SHA256 of "passId:expiresAt"', () => {
    const token = generateDownloadToken(PASS_ID, SECRET);
    const decoded = JSON.parse(Buffer.from(token, 'base64url').toString('utf8'));

    const expectedSig = createHmac('sha256', SECRET)
      .update(`${decoded.passId}:${decoded.expiresAt}`)
      .digest('hex');

    expect(decoded.sig).toBe(expectedSig);
    // Hex string: only 0-9a-f characters
    expect(decoded.sig).toMatch(/^[0-9a-f]+$/);
  });

  it('different secrets produce different tokens for the same passId', () => {
    const token1 = generateDownloadToken(PASS_ID, 'secret-one');
    const token2 = generateDownloadToken(PASS_ID, 'secret-two');
    expect(token1).not.toBe(token2);
  });
});

describe('verifyDownloadToken — valid token', () => {
  it('returns { passId, valid: true, expired: false }', () => {
    const token = generateDownloadToken(PASS_ID, SECRET);
    const result = verifyDownloadToken(token, SECRET);

    expect(result.valid).toBe(true);
    expect(result.expired).toBe(false);
    expect(result.passId).toBe(PASS_ID);
  });
});

describe('verifyDownloadToken — wrong secret', () => {
  it('returns { passId: "", valid: false, expired: false }', () => {
    const token = generateDownloadToken(PASS_ID, SECRET);
    const result = verifyDownloadToken(token, 'wrong-secret');

    expect(result.valid).toBe(false);
    expect(result.expired).toBe(false);
    expect(result.passId).toBe('');
  });
});

describe('verifyDownloadToken — expired token', () => {
  it('returns { passId, valid: false, expired: true }', () => {
    // Generate token at a time far in the past so it is already expired
    vi.useFakeTimers();
    vi.setSystemTime(new Date(Date.now() - (LINK_TTL_SECONDS + 10) * 1000));
    const token = generateDownloadToken(PASS_ID, SECRET);
    vi.useRealTimers();

    const result = verifyDownloadToken(token, SECRET);

    expect(result.valid).toBe(false);
    expect(result.expired).toBe(true);
    expect(result.passId).toBe(PASS_ID);
  });
});

describe('verifyDownloadToken — tampered token (modified sig)', () => {
  it('returns { passId: "", valid: false, expired: false }', () => {
    const token = generateDownloadToken(PASS_ID, SECRET);
    const decoded = JSON.parse(Buffer.from(token, 'base64url').toString('utf8'));

    // Flip a character in the sig
    decoded.sig = decoded.sig.replace(/[0-9a-f]/, (c: string) =>
      c === 'f' ? '0' : String.fromCharCode(c.charCodeAt(0) + 1),
    );

    const tampered = Buffer.from(JSON.stringify(decoded)).toString('base64url');
    const result = verifyDownloadToken(tampered, SECRET);

    expect(result.valid).toBe(false);
    expect(result.expired).toBe(false);
    expect(result.passId).toBe('');
  });
});

describe('verifyDownloadToken — garbage input', () => {
  it('returns { passId: "", valid: false, expired: false } for random string', () => {
    const result = verifyDownloadToken('not-a-valid-token!!!', SECRET);
    expect(result.valid).toBe(false);
    expect(result.expired).toBe(false);
    expect(result.passId).toBe('');
  });

  it('returns { passId: "", valid: false, expired: false } for empty string', () => {
    const result = verifyDownloadToken('', SECRET);
    expect(result.valid).toBe(false);
    expect(result.expired).toBe(false);
    expect(result.passId).toBe('');
  });
});

describe('buildAppleDownloadUrl', () => {
  it('returns a URL containing baseUrl + /v1/passes/ + passId + /apple.pkpass?token=', () => {
    const baseUrl = 'https://api.example.com';
    const url = buildAppleDownloadUrl(PASS_ID, baseUrl, SECRET);

    expect(url).toContain(baseUrl);
    expect(url).toContain(`/v1/passes/${PASS_ID}/apple.pkpass?token=`);
  });

  it('embedded token is valid when verified with the same secret', () => {
    const baseUrl = 'https://api.example.com';
    const url = buildAppleDownloadUrl(PASS_ID, baseUrl, SECRET);
    const token = new URL(url).searchParams.get('token')!;

    const result = verifyDownloadToken(token, SECRET);
    expect(result.valid).toBe(true);
    expect(result.passId).toBe(PASS_ID);
  });
});

describe('round-trip: generate then verify with same secret', () => {
  it('returns valid: true', () => {
    const token = generateDownloadToken(PASS_ID, SECRET);
    const result = verifyDownloadToken(token, SECRET);
    expect(result.valid).toBe(true);
    expect(result.passId).toBe(PASS_ID);
  });
});

describe('timing: generated token expiresAt is in the future', () => {
  it('expiresAt is within the next 1000 seconds from now', () => {
    const now = Math.floor(Date.now() / 1000);
    const token = generateDownloadToken(PASS_ID, SECRET);
    const decoded = JSON.parse(Buffer.from(token, 'base64url').toString('utf8'));

    expect(decoded.expiresAt).toBeGreaterThan(now);
    expect(decoded.expiresAt).toBeLessThanOrEqual(now + 1000);
  });
});
