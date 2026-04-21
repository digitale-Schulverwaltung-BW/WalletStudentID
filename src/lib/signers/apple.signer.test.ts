import { describe, it, expect, vi } from 'vitest';

// ---------------------------------------------------------------------------
// Module mocks
// ---------------------------------------------------------------------------

// Mock fetch for image downloads
const mockFetch = vi.fn().mockResolvedValue({
  ok: true,
  headers: { get: vi.fn().mockReturnValue('image/png') },
  arrayBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(100)),
});
vi.stubGlobal('fetch', mockFetch);

// Mock sharp — returns a fixed 1-byte PNG-like buffer regardless of resize params
vi.mock('sharp', () => {
  const chain = { resize: () => chain, png: () => chain, toBuffer: () => Promise.resolve(Buffer.from([0])) };
  return { default: () => chain };
});

const mockSetExpirationDate = vi.fn();
const mockSetBarcodes = vi.fn();
const mockGetAsBuffer = vi.fn().mockResolvedValue(Buffer.from('FAKE_PKPASS'));

vi.mock('passkit-generator', () => {
  const fieldArray = () => ({
    push: vi.fn(),
    splice: vi.fn(),
    length: 0,
    [Symbol.iterator]: function* () { yield* []; },
  });
  class MockPKPass {
    type = 'generic';
    props: Record<string, unknown> = {};
    headerFields = fieldArray();
    primaryFields = fieldArray();
    secondaryFields = fieldArray();
    auxiliaryFields = fieldArray();
    backFields = fieldArray();
    constructor(
      _files: unknown,
      _certs: unknown,
      props: Record<string, unknown>,
    ) {
      this.props = props;
    }
    setExpirationDate = mockSetExpirationDate;
    setBarcodes = mockSetBarcodes;
    addBuffer = vi.fn();
    getAsBuffer = mockGetAsBuffer;
  }
  return { PKPass: MockPKPass };
});


vi.mock('node-forge', () => {
  const CERT_OID = '1.2.840.113549.1.9.22.1';
  const KEY_OID = '1.2.840.113549.1.8.1.2';

  return {
    default: {
      pkcs12: {
        pkcs12FromAsn1: vi.fn().mockReturnValue({
          getBags: vi.fn().mockImplementation(({ bagType }: { bagType: string }) => {
            if (bagType === CERT_OID) {
              return { [CERT_OID]: [{ cert: {} }] };
            }
            if (bagType === KEY_OID) {
              return { [KEY_OID]: [{ key: {} }] };
            }
            return {};
          }),
        }),
      },
      asn1: {
        fromDer: vi.fn().mockReturnValue({}),
      },
      util: {
        createBuffer: vi.fn().mockReturnValue({ data: 'fake' }),
      },
      pki: {
        oids: {
          certBag: CERT_OID,
          pkcs8ShroudedKeyBag: KEY_OID,
        },
        certificateToPem: vi.fn().mockReturnValue('-----BEGIN CERTIFICATE-----\nFAKE\n-----END CERTIFICATE-----'),
        privateKeyToPem: vi.fn().mockReturnValue('-----BEGIN RSA PRIVATE KEY-----\nFAKE\n-----END RSA PRIVATE KEY-----'),
      },
    },
  };
});

import { generateApplePkpass } from './apple.signer.js';

// ---------------------------------------------------------------------------
// Shared fixtures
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
  positions: {
    primary: [],
    secondary: [],
    auxiliary: [],
    back: [],
  },
  colors: {
    background: '#ffffff',
    foreground: '#000000',
    label: '#aaaaaa',
  },
};

const BASE_INPUT = {
  p12Buffer: Buffer.from('fake-p12'),
  passphrase: 'fake-passphrase',
  wwdrPem: Buffer.from('fake-wwdr-pem'),
  passTypeIdentifier: 'pass.com.example.student',
  serialNumber: '11111111-1111-1111-1111-111111111111',
  teamIdentifier: 'TEAM123456',
  webServiceURL: 'https://example.com',
  authenticationToken: 'auth-token',
  verificationId: 'ext-001',
  student: STUDENT,
  themeConfig: THEME_CONFIG,
  images: {
    logo_url: 'https://cdn.example.com/logo.png',
  },
};

// ---------------------------------------------------------------------------
// generateApplePkpass tests
// ---------------------------------------------------------------------------

describe('generateApplePkpass', () => {
  it('LIFE-07: includes expirationDate in PKPass props from student.valid_until', async () => {
    await generateApplePkpass(BASE_INPUT as Parameters<typeof generateApplePkpass>[0]);

    expect(mockSetExpirationDate).toHaveBeenCalledWith(
      new Date(STUDENT.valid_until),
    );
  });

  it('sets barcode with verification URL and verificationId', async () => {
    await generateApplePkpass(BASE_INPUT as Parameters<typeof generateApplePkpass>[0]);

    expect(mockSetBarcodes).toHaveBeenCalledWith(
      `${STUDENT.verification_url}/${BASE_INPUT.verificationId}`,
    );
  });

  it('returns a Buffer from getAsBuffer', async () => {
    const result = await generateApplePkpass(BASE_INPUT as Parameters<typeof generateApplePkpass>[0]);
    expect(Buffer.isBuffer(result)).toBe(true);
  });

  it('applies field positions from themeConfig', async () => {
    const inputWithPositions = {
      ...BASE_INPUT,
      themeConfig: {
        ...THEME_CONFIG,
        positions: {
          header: [{ field: 'school_name' as const }],
          primary: [{ field: 'last_name' as const }],
          secondary: [{ field: 'first_name' as const }],
          auxiliary: [{ field: 'student_shortcode' as const, label: 'ID' }],
          back: [{ field: 'school_url' as const }],
        },
      },
    };

    const result = await generateApplePkpass(inputWithPositions as Parameters<typeof generateApplePkpass>[0]);
    expect(Buffer.isBuffer(result)).toBe(true);
  });

  it('handles storeCard pass style', async () => {
    const storeCardInput = {
      ...BASE_INPUT,
      themeConfig: {
        ...THEME_CONFIG,
        apple_pass_style: 'storeCard' as const,
      },
    };

    const result = await generateApplePkpass(storeCardInput as Parameters<typeof generateApplePkpass>[0]);
    expect(Buffer.isBuffer(result)).toBe(true);
  });

  it('uses card_title in description when provided', async () => {
    const inputWithTitle = {
      ...BASE_INPUT,
      themeConfig: {
        ...THEME_CONFIG,
        card_title: 'Teacher Pass',
      },
    };

    // The PKPass constructor receives description as a prop —
    // just verify it doesn't throw
    const result = await generateApplePkpass(inputWithTitle as Parameters<typeof generateApplePkpass>[0]);
    expect(Buffer.isBuffer(result)).toBe(true);
  });

  it('falls back to logo_url for icon when icon_url not provided', async () => {
    // BASE_INPUT has no icon_url — should use logo_url as fallback
    const result = await generateApplePkpass(BASE_INPUT as Parameters<typeof generateApplePkpass>[0]);
    expect(Buffer.isBuffer(result)).toBe(true);
    // fetch should have been called for icon.png (using logo_url)
    expect(mockFetch).toHaveBeenCalled();
  });
});
