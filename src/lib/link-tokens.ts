import { createHmac, timingSafeEqual } from 'node:crypto';

export const LINK_TTL_SECONDS = 900; // 15 minutes

/**
 * Generates a time-limited HMAC-SHA256 download token for a pass.
 *
 * The token encodes { passId, expiresAt, sig } as a base64url string.
 * TTL is 15 minutes from the time of generation.
 *
 * @param passId  - The pass UUID to embed in the token
 * @param secret  - HMAC signing secret (caller supplies from env)
 * @returns base64url-encoded token string
 */
export function generateDownloadToken(passId: string, secret: string): string {
  const expiresAt = Math.floor(Date.now() / 1000) + LINK_TTL_SECONDS;
  const sig = createHmac('sha256', secret)
    .update(`${passId}:${expiresAt}`)
    .digest('hex');
  return Buffer.from(JSON.stringify({ passId, expiresAt, sig })).toString('base64url');
}

/**
 * Verifies a download token and returns its validity status.
 *
 * Uses timingSafeEqual with a length guard (per Phase 1 decision) to prevent
 * timing attacks. Returns expired: true when the token is structurally valid
 * but past its TTL.
 *
 * @param token   - base64url token produced by generateDownloadToken
 * @param secret  - HMAC signing secret (caller supplies from env)
 * @returns { passId, valid, expired }
 */
export function verifyDownloadToken(
  token: string,
  secret: string,
): { passId: string; valid: boolean; expired: boolean } {
  try {
    const decoded = JSON.parse(Buffer.from(token, 'base64url').toString('utf8')) as {
      passId: string;
      expiresAt: number;
      sig: string;
    };

    const { passId, expiresAt, sig } = decoded;

    // Check expiry before doing any crypto
    if (Math.floor(Date.now() / 1000) > expiresAt) {
      return { passId, valid: false, expired: true };
    }

    // Recompute expected HMAC
    const expected = createHmac('sha256', secret)
      .update(`${passId}:${expiresAt}`)
      .digest('hex');

    // Length guard: timingSafeEqual throws if buffers differ in length
    const sigBuf = Buffer.from(sig, 'hex');
    const expectedBuf = Buffer.from(expected, 'hex');
    if (sigBuf.length !== expectedBuf.length) {
      return { passId: '', valid: false, expired: false };
    }

    if (!timingSafeEqual(sigBuf, expectedBuf)) {
      return { passId: '', valid: false, expired: false };
    }

    return { passId, valid: true, expired: false };
  } catch {
    return { passId: '', valid: false, expired: false };
  }
}

/**
 * Builds the Apple pass download URL with an embedded HMAC token.
 *
 * @param passId  - The pass UUID
 * @param baseUrl - Base URL of the API server (e.g. "https://api.example.com")
 * @param secret  - HMAC signing secret (caller supplies from env)
 * @returns Full download URL with token query parameter
 */
export function buildAppleDownloadUrl(passId: string, baseUrl: string, secret: string): string {
  const token = generateDownloadToken(passId, secret);
  return `${baseUrl}/v1/passes/${passId}/apple.pkpass?token=${token}`;
}
