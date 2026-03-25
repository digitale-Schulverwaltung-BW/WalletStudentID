import { describe, it, expect, vi, beforeEach } from 'vitest';

// ---------------------------------------------------------------------------
// Module mocks
// ---------------------------------------------------------------------------

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

vi.mock('google-auth-library', () => {
  class MockJWT {
    credentials = { access_token: 'fake-access-token' };
    authorize = vi.fn().mockResolvedValue(undefined);
  }
  return { JWT: MockJWT };
});

vi.mock('jsonwebtoken', () => ({
  default: {
    sign: vi.fn().mockReturnValue('fake.jwt.token'),
  },
}));

import { walletPatch, createGooglePass } from './google.signer.js';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const STUDENT = {
  first_name: 'Jane',
  last_name: 'Doe',
  student_shortcode: 'jdoe',
  short_id: 'JD001',
  birthdate: '2000-01-01',
  valid_from: '2024-01-01T00:00:00Z',
  valid_until: '2025-06-30T00:00:00Z',
  school_name: 'Test School',
  school_url: 'https://school.example.com',
  verification_url: 'https://verify.example.com',
};

const THEME_CONFIG = {
  positions: { secondary: [], auxiliary: [], back: [] },
  colors: { background: '#ffffff', foreground: '#000000', label: '#aaaaaa' },
};

const SIGNER_INPUT = {
  serviceAccountEmail: 'svc@project.iam.gserviceaccount.com',
  serviceAccountPrivateKey: '-----BEGIN RSA PRIVATE KEY-----\nfake\n-----END RSA PRIVATE KEY-----',
  issuerId: '3388000000023079735',
  tenantId: '22222222-2222-2222-2222-222222222222',
  themeId: 'theme-uuid',
  passUuid: '11111111-1111-1111-1111-111111111111',
  verificationId: 'ext-001',
  student: STUDENT,
  themeConfig: THEME_CONFIG,
};

// ---------------------------------------------------------------------------
// walletPatch tests
// ---------------------------------------------------------------------------

describe('walletPatch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('LIFE-04: sends PATCH request with Authorization header and JSON body', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      text: vi.fn().mockResolvedValue(''),
    });

    const status = await walletPatch('/genericObject/test-id', 'my-access-token', { state: 'INACTIVE' });

    expect(status).toBe(200);
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/genericObject/test-id'),
      expect.objectContaining({
        method: 'PATCH',
        headers: expect.objectContaining({
          Authorization: 'Bearer my-access-token',
          'Content-Type': 'application/json',
        }),
        body: JSON.stringify({ state: 'INACTIVE' }),
      }),
    );
  });
});

// ---------------------------------------------------------------------------
// createGooglePass tests
// ---------------------------------------------------------------------------

describe('createGooglePass', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('LIFE-07: includes validTimeInterval.end.date in genericObject payload', async () => {
    // Mock: GET class → 200 (exists), POST object → 200
    mockFetch
      .mockResolvedValueOnce({ ok: true, status: 200, text: vi.fn().mockResolvedValue('') }) // GET class
      .mockResolvedValueOnce({ ok: true, status: 200, text: vi.fn().mockResolvedValue('') }); // POST object

    await createGooglePass(SIGNER_INPUT);

    // Find the POST /genericObject call
    const postCall = mockFetch.mock.calls.find(
      (args: unknown[]) => {
        const url = args[0] as string;
        return url && url.includes('/genericObject') && !url.includes('genericClass');
      },
    );
    expect(postCall).toBeDefined();

    const body = JSON.parse((postCall![1] as Record<string, unknown>).body as string) as Record<string, unknown>;
    expect(body.validTimeInterval).toMatchObject({
      end: { date: STUDENT.valid_until },
    });
  });
});
