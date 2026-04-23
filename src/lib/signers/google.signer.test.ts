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

  it('throws when PATCH response is not ok', async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      status: 500,
      text: vi.fn().mockResolvedValue('Internal Server Error'),
    });

    await expect(walletPatch('/genericObject/test-id', 'token', {}))
      .rejects.toThrow('Wallet API PATCH');
  });
});

// ---------------------------------------------------------------------------
// createGooglePass tests
// ---------------------------------------------------------------------------

describe('createGooglePass', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function mockClassExistsObjectCreated() {
    mockFetch
      .mockResolvedValueOnce({ ok: true, status: 200, text: vi.fn().mockResolvedValue('') })  // GET class → 200
      .mockResolvedValueOnce({ ok: true, status: 200, text: vi.fn().mockResolvedValue('') })  // PATCH class callback
      .mockResolvedValueOnce({ ok: true, status: 200, text: vi.fn().mockResolvedValue('') }); // POST object → 200
  }

  it('LIFE-07: includes validTimeInterval.end.date in genericObject payload', async () => {
    mockClassExistsObjectCreated();

    await createGooglePass({ ...SIGNER_INPUT, callbackUrl: 'https://example.com/callback' });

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

  it('returns objectId and saveUrl', async () => {
    mockClassExistsObjectCreated();

    const result = await createGooglePass({ ...SIGNER_INPUT, callbackUrl: 'https://example.com/callback' });

    expect(result.objectId).toContain(SIGNER_INPUT.issuerId);
    expect(result.saveUrl).toContain('https://pay.google.com/gp/v/save/');
  });

  it('creates class when GET returns 404', async () => {
    mockFetch
      .mockResolvedValueOnce({ ok: false, status: 404, text: vi.fn().mockResolvedValue('') }) // GET class → 404
      .mockResolvedValueOnce({ ok: true, status: 200, text: vi.fn().mockResolvedValue('') })  // POST class → 200
      .mockResolvedValueOnce({ ok: true, status: 200, text: vi.fn().mockResolvedValue('') }); // POST object → 200

    const result = await createGooglePass(SIGNER_INPUT);
    expect(result.objectId).toBeDefined();

    // Verify POST /genericClass was called
    const classPostCall = mockFetch.mock.calls.find(
      (args: unknown[]) => {
        const url = args[0] as string;
        const opts = args[1] as Record<string, unknown>;
        return url?.includes('/genericClass') && opts?.method === 'POST';
      },
    );
    expect(classPostCall).toBeDefined();
  });

  it('patches existing object on 409 conflict', async () => {
    mockFetch
      .mockResolvedValueOnce({ ok: true, status: 200, text: vi.fn().mockResolvedValue('') })  // GET class → 200
      .mockResolvedValueOnce({ ok: true, status: 200, text: vi.fn().mockResolvedValue('') })  // PATCH class callback
      .mockResolvedValueOnce({ ok: false, status: 409, text: vi.fn().mockResolvedValue('') }) // POST object → 409
      .mockResolvedValueOnce({ ok: true, status: 200, text: vi.fn().mockResolvedValue('') }); // PATCH object → 200

    // callbackUrl ensures ensureGoogleClass PATCHes the class so all 4 mocks are consumed
    const result = await createGooglePass({ ...SIGNER_INPUT, callbackUrl: 'https://example.com/callback' });
    expect(result.objectId).toBeDefined();

    const patchCall = mockFetch.mock.calls.find(
      (args: unknown[]) => {
        const url = args[0] as string;
        const opts = args[1] as Record<string, unknown>;
        return url?.includes('/genericObject/') && opts?.method === 'PATCH';
      },
    );
    expect(patchCall).toBeDefined();
    const patchBody = JSON.parse((patchCall![1] as Record<string, unknown>).body as string) as Record<string, unknown>;
    expect(patchBody.id).toBeUndefined();
    expect(patchBody.classId).toBeUndefined();
    expect(patchBody.state).toBe('ACTIVE');
  });

  it('includes logo when images.icon is set', async () => {
    mockClassExistsObjectCreated();

    const inputWithImages = {
      ...SIGNER_INPUT,
      callbackUrl: 'https://example.com/callback',
      themeConfig: {
        ...THEME_CONFIG,
        images: { icon: 'https://cdn.example.com/icon.png' },
      },
    };

    await createGooglePass(inputWithImages);

    const postCall = mockFetch.mock.calls.find(
      (args: unknown[]) => {
        const url = args[0] as string;
        return url?.includes('/genericObject') && !url.includes('genericClass');
      },
    );
    const body = JSON.parse((postCall![1] as Record<string, unknown>).body as string) as Record<string, unknown>;
    expect(body.logo).toMatchObject({
      sourceUri: { uri: 'https://cdn.example.com/icon.png' },
    });
  });

  it('includes heroImage when images.hero is set', async () => {
    mockClassExistsObjectCreated();

    const inputWithHero = {
      ...SIGNER_INPUT,
      callbackUrl: 'https://example.com/callback',
      themeConfig: {
        ...THEME_CONFIG,
        images: { hero: 'https://cdn.example.com/hero.png' },
      },
    };

    await createGooglePass(inputWithHero);

    const postCall = mockFetch.mock.calls.find(
      (args: unknown[]) => {
        const url = args[0] as string;
        return url?.includes('/genericObject') && !url.includes('genericClass');
      },
    );
    const body = JSON.parse((postCall![1] as Record<string, unknown>).body as string) as Record<string, unknown>;
    expect(body.heroImage).toMatchObject({
      sourceUri: { uri: 'https://cdn.example.com/hero.png' },
    });
  });

  it('uses card_title from themeConfig when provided', async () => {
    mockClassExistsObjectCreated();

    const inputWithTitle = {
      ...SIGNER_INPUT,
      callbackUrl: 'https://example.com/callback',
      themeConfig: { ...THEME_CONFIG, card_title: 'Teacher Pass' },
    };

    await createGooglePass(inputWithTitle);

    const postCall = mockFetch.mock.calls.find(
      (args: unknown[]) => {
        const url = args[0] as string;
        return url?.includes('/genericObject') && !url.includes('genericClass');
      },
    );
    const body = JSON.parse((postCall![1] as Record<string, unknown>).body as string) as Record<string, unknown>;
    expect(body.cardTitle).toMatchObject({
      defaultValue: { value: 'Teacher Pass' },
    });
  });

  it('throws GOOGLE_WALLET_FAILED when object insert fails with non-409 error', async () => {
    mockFetch
      .mockResolvedValueOnce({ ok: true, status: 200, text: vi.fn().mockResolvedValue('') })  // GET class
      .mockResolvedValueOnce({ ok: false, status: 500, text: vi.fn().mockResolvedValue('Server Error') }); // POST object → 500

    await expect(createGooglePass(SIGNER_INPUT))
      .rejects.toMatchObject({ code: 'GOOGLE_WALLET_FAILED' });
  });
});
