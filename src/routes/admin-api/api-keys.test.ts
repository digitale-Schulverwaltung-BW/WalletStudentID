import { describe, it, expect, vi, beforeEach } from 'vitest';

// ---------------------------------------------------------------------------
// KEYS-01: List API keys (masked)
// KEYS-02: Create API key (raw key in response)
// KEYS-03: Revoke API key
// ---------------------------------------------------------------------------

vi.mock('../../services/api-key.service.js', () => ({
  listApiKeys: vi.fn(),
  createApiKey: vi.fn(),
  revokeApiKey: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe('GET /admin/api/tenants/:tenantId/api-keys', () => {
  it('KEYS-01: returns masked key list', () => {
    expect(true).toBe(false); // TODO: implement
  });
});

describe('POST /admin/api/tenants/:tenantId/api-keys', () => {
  it('KEYS-02: returns full raw key in response', () => {
    expect(true).toBe(false); // TODO: implement
  });

  it('KEYS-02: response includes keyLast4 for masking display', () => {
    expect(true).toBe(false); // TODO: implement
  });
});

describe('DELETE /admin/api/tenants/:tenantId/api-keys/:keyId', () => {
  it('KEYS-03: revokes key, returns 200', () => {
    expect(true).toBe(false); // TODO: implement
  });
});
