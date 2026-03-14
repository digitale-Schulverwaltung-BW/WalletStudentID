import { describe, it, expect, vi, beforeEach } from 'vitest';

// ---------------------------------------------------------------------------
// CRED-01: Upload Apple p12 credential
// CRED-02: Upload Google SA JSON credential
// CRED-03: Activate / deactivate credential
// ---------------------------------------------------------------------------

vi.mock('../../services/credential.service.js', () => ({
  uploadAppleCredential: vi.fn(),
  uploadGoogleCredential: vi.fn(),
  activatePendingCredential: vi.fn(),
  deactivateCredential: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe('POST /admin/api/tenants/:tenantId/credentials', () => {
  it('CRED-01: apple p12 upload calls uploadAppleCredential', () => {
    expect(true).toBe(false); // TODO: implement
  });

  it('CRED-02: google SA JSON upload calls uploadGoogleCredential', () => {
    expect(true).toBe(false); // TODO: implement
  });

  it('returns 400 for missing platform field', () => {
    expect(true).toBe(false); // TODO: implement
  });
});

describe('PATCH /admin/api/tenants/:tenantId/credentials/:credentialId', () => {
  it('CRED-03: activate sets status active', () => {
    expect(true).toBe(false); // TODO: implement
  });

  it('CRED-03: deactivate sets status previous', () => {
    expect(true).toBe(false); // TODO: implement
  });
});
