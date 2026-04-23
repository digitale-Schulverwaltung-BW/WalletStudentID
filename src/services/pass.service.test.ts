import { describe, it, expect, vi, beforeEach } from 'vitest';

// ---------------------------------------------------------------------------
// Module mocks — hoisted before any imports
// ---------------------------------------------------------------------------

vi.mock('../lib/signers/google.signer.js', () => ({
  walletPatch: vi.fn().mockResolvedValue(200),
  createGooglePass: vi.fn().mockResolvedValue({ objectId: 'google-obj-id', saveUrl: 'https://pay.google.com/save/fake' }),
  buildClassTemplateInfo: vi.fn().mockReturnValue(undefined),
}));

vi.mock('../lib/signers/apple.signer.js', () => ({
  generateApplePkpass: vi.fn().mockResolvedValue(Buffer.from('fake-pkpass')),
}));

vi.mock('../lib/wwdr.js', () => ({
  loadWwdrPem: vi.fn().mockReturnValue('fake-pem'),
}));

vi.mock('../config.js', () => ({
  appleWebServiceURL: vi.fn().mockReturnValue('https://example.com/apple-wallet/'),
  googleCallbackURL: vi.fn().mockReturnValue('https://example.com/google-wallet/v1/callbacks'),
}));

vi.mock('../lib/date-utils.js', () => ({
  formatDateMmYyyy:   vi.fn().mockReturnValue('01/2024'),
  formatDateDdMmYyyy: vi.fn().mockReturnValue('01.01.2024'),
}));

vi.mock('../services/apns.service.js', () => ({
  apnsService: {
    sendPassUpdatesToAllDevices: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('../plugins/database.js', () => ({
  withTenant: vi.fn(),
}));

const { decryptFromDbMock } = vi.hoisted(() => ({
  decryptFromDbMock: vi.fn(),
}));
vi.mock('../lib/encryption.js', () => ({
  decryptFromDb: decryptFromDbMock,
}));

vi.mock('../db/schema.js', () => ({
  passes: { id: 'id', tenantId: 'tenantId', status: 'status', voidedAt: 'voidedAt', studentData: 'studentData', updatedAt: 'updatedAt' },
  tenantCredentials: { tenantId: 'tenantId', platform: 'platform', status: 'status' },
}));

vi.mock('../lib/link-tokens.js', () => ({
  buildAppleDownloadUrl: vi.fn().mockReturnValue('https://example.com/apple.pkpass?token=xxx'),
  LINK_TTL_SECONDS: 86400,
}));

vi.mock('../services/theme.service.js', () => ({
  getTheme: vi.fn().mockResolvedValue({
    id: 'theme-uuid',
    config: {
      positions: {
        secondary: [{ field: 'first_name' }],
        auxiliary: [{ field: 'last_name' }],
        back: [],
      },
      colors: { background: '#ffffff', foreground: '#000000', label: '#aaaaaa' },
    },
  }),
}));

vi.mock('jsonwebtoken', () => ({
  default: {
    sign: vi.fn().mockReturnValue('fake.jwt.token'),
  },
}));

vi.mock('google-auth-library', () => {
  class MockJWT {
    credentials = { access_token: 'fake-access-token' };
    authorize = vi.fn().mockResolvedValue(undefined);
  }
  return { JWT: MockJWT };
});

// Import mocked modules
import { walletPatch } from '../lib/signers/google.signer.js';
import { apnsService } from '../services/apns.service.js';
import { withTenant } from '../plugins/database.js';

// Import under test (after mocks)
import { createPass, getPass, updatePass, voidPass, pushPassToDevices } from './pass.service.js';

// ---------------------------------------------------------------------------
// Shared fixtures
// ---------------------------------------------------------------------------

const PASS_ID = '11111111-1111-1111-1111-111111111111';
const TENANT_ID = '22222222-2222-2222-2222-222222222222';
const GOOGLE_OBJECT_ID = '3388000000023079735.22222222-2222-2222-2222-222222222222_11111111-1111-1111-1111-111111111111';

const STUDENT_DATA = {
  first_name: 'Jane',
  last_name: 'Doe',
  student_shortcode: 'jdoe',
  short_id: 'JD001',
  birthdate: '2000-01-01',
  valid_from: '2024-01-01T00:00:00Z',
  valid_until: '2025-01-01T00:00:00Z',
  school_name: 'Test School',
  school_url: 'https://school.example.com',
  verification_url: 'https://verify.example.com',
};

const ACTIVE_PASS = {
  id: PASS_ID,
  tenantId: TENANT_ID,
  externalId: 'ext-123',
  themeId: 'theme-uuid',
  status: 'active',
  appleStatus: 'success',
  googleStatus: 'success',
  googleObjectId: GOOGLE_OBJECT_ID,
  linksExpireAt: new Date(Date.now() + 86400 * 1000),
  updatedAt: new Date(),
  voidedAt: null,
  studentData: {
    ...STUDENT_DATA,
    authToken: 'auth-token-123',
    logo_url: 'https://cdn.example.com/logo.png',
  },
  appleError: null,
  googleError: null,
};

const VOIDED_PASS = { ...ACTIVE_PASS, status: 'voided', voidedAt: new Date() };

const APPLE_APNS_CRED = {
  id: 'cred-apns',
  platform: 'apple-apns',
  status: 'active',
  encryptedData: 'enc',
  iv: 'iv',
  authTag: 'tag',
  keyId: 'v1',
  metadata: { keyId: 'APNSKEYID1', teamId: 'TEAMID0001' },
};

const GOOGLE_CRED = {
  id: 'cred-google',
  platform: 'google',
  status: 'active',
  encryptedData: 'enc',
  iv: 'iv',
  authTag: 'tag',
  keyId: 'v1',
  metadata: {},
};

function buildMockDb(passRow: object | null, additionalCredRows: object[] = []) {
  const withTenantMock = withTenant as ReturnType<typeof vi.fn>;

  withTenantMock.mockImplementation(async (_db: unknown, _tenantId: unknown, fn: (tx: unknown) => Promise<unknown>) => {
    // Build a chainable mock that returns appropriate rows
    const makeTx = (rows: unknown[]) => ({
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue(rows),
          }),
        }),
      }),
      update: vi.fn().mockReturnValue({
        set: vi.fn().mockReturnValue({
          where: vi.fn().mockResolvedValue([]),
        }),
      }),
    });

    // Return the pass row for the first call, then cred rows
    const tx = makeTx(passRow ? [passRow] : []);
    return fn(tx);
  });

  // The actual db passed to updatePass/voidPass — withTenant intercepts all calls
  const mockDb = {
    select: vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue(additionalCredRows),
        }),
      }),
    }),
  };

  return mockDb;
}

const MOCK_CONFIG = {
  DOWNLOAD_URL: 'https://api.example.com',
  STATUS_URL: 'https://api.example.com',
  LINK_SIGNING_SECRET: 'secret',
  GOOGLE_WALLET_ISSUER_ID: '3388000000023079735',
  CREDENTIAL_ENCRYPTION_KEY: 'test-key',
  VERIFICATION_ID_FIELD: 'external_id',
  WALLET_BASE_URL: 'https://example.com/',
} as never;

const APPLE_CRED = {
  id: 'cred-apple',
  platform: 'apple',
  status: 'active',
  metadata: { passTypeId: 'pass.com.example', teamId: 'TEAMID0001' },
};

const CREATE_INPUT = {
  themeId: 'theme-uuid',
  externalId: 'ext-123',
  student: { ...STUDENT_DATA },
};

const THEME_CONFIG = {
  positions: {
    secondary: [{ field: 'first_name' as const }],
    auxiliary: [{ field: 'last_name' as const }],
    back: [] as { field: string }[],
  },
  colors: { background: '#ffffff', foreground: '#000000', label: '#aaaaaa' },
};

// ---------------------------------------------------------------------------
// updatePass tests
// ---------------------------------------------------------------------------

describe('updatePass', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    decryptFromDbMock.mockReturnValue(
      Buffer.from(JSON.stringify({
        client_email: 'svc@project.iam.gserviceaccount.com',
        private_key: '-----BEGIN RSA PRIVATE KEY-----\nfake\n-----END RSA PRIVATE KEY-----',
      })),
    );
  });

  it('LIFE-02: returns fresh links with updated student data', async () => {
    const withTenantMock = withTenant as ReturnType<typeof vi.fn>;
    let callCount = 0;
    withTenantMock.mockImplementation(async (_db: unknown, _tenantId: unknown, fn: (tx: unknown) => Promise<unknown>) => {
      callCount++;
      if (callCount === 1) {
        // Pass lookup
        const tx = {
          select: vi.fn().mockReturnValue({
            from: vi.fn().mockReturnValue({
              where: vi.fn().mockReturnValue({
                limit: vi.fn().mockResolvedValue([ACTIVE_PASS]),
              }),
            }),
          }),
        };
        return fn(tx);
      }
      if (callCount === 2) {
        // DB update
        const tx = {
          update: vi.fn().mockReturnValue({
            set: vi.fn().mockReturnValue({
              where: vi.fn().mockResolvedValue([]),
            }),
          }),
        };
        return fn(tx);
      }
      // loadGoogleCredentials withTenant call
      const tx = {
        select: vi.fn().mockReturnValue({
          from: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({
              limit: vi.fn().mockResolvedValue([GOOGLE_CRED]),
            }),
          }),
        }),
      };
      return fn(tx);
    });

    const db = {} as never;
    const result = await updatePass(db, PASS_ID, TENANT_ID, MOCK_CONFIG, STUDENT_DATA);

    expect(result).toMatchObject({
      id: PASS_ID,
      external_id: 'ext-123',
      status: 'active',
    });
    expect(result.apple_pass_url).toBeTruthy();
  });

  it('LIFE-05: returns 409 PASS_VOIDED when patch called on voided pass', async () => {
    const withTenantMock = withTenant as ReturnType<typeof vi.fn>;
    withTenantMock.mockImplementation(async (_db: unknown, _tenantId: unknown, fn: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        select: vi.fn().mockReturnValue({
          from: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({
              limit: vi.fn().mockResolvedValue([VOIDED_PASS]),
            }),
          }),
        }),
      };
      return fn(tx);
    });

    const db = {} as never;
    await expect(updatePass(db, PASS_ID, TENANT_ID, MOCK_CONFIG, STUDENT_DATA))
      .rejects.toMatchObject({ code: 'PASS_VOIDED', statusCode: 409 });
  });

  it('LIFE-03: calls sendPassUpdatesToAllDevices for apple-success passes (fire-and-forget)', async () => {
    const withTenantMock = withTenant as ReturnType<typeof vi.fn>;
    let callCount = 0;
    withTenantMock.mockImplementation(async (_db: unknown, _tenantId: unknown, fn: (tx: unknown) => Promise<unknown>) => {
      callCount++;
      if (callCount === 1) {
        const tx = {
          select: vi.fn().mockReturnValue({
            from: vi.fn().mockReturnValue({
              where: vi.fn().mockReturnValue({
                limit: vi.fn().mockResolvedValue([ACTIVE_PASS]),
              }),
            }),
          }),
        };
        return fn(tx);
      }
      if (callCount === 2) {
        const tx = {
          update: vi.fn().mockReturnValue({
            set: vi.fn().mockReturnValue({
              where: vi.fn().mockResolvedValue([]),
            }),
          }),
        };
        return fn(tx);
      }
      // loadGoogleCredentials
      const tx = {
        select: vi.fn().mockReturnValue({
          from: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({
              limit: vi.fn().mockResolvedValue([GOOGLE_CRED]),
            }),
          }),
        }),
      };
      return fn(tx);
    });

    // APNs cred loaded via direct db.select
    const mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([APPLE_APNS_CRED]),
          }),
        }),
      }),
    } as never;

    await updatePass(mockDb, PASS_ID, TENANT_ID, MOCK_CONFIG, STUDENT_DATA);

    // Wait for any pending microtasks (fire-and-forget)
    await new Promise((r) => setTimeout(r, 10));

    expect(apnsService.sendPassUpdatesToAllDevices).toHaveBeenCalled();
  });

  it('LIFE-04: calls walletPatch with rebuilt textModulesData for google-success passes (fire-and-forget)', async () => {
    const withTenantMock = withTenant as ReturnType<typeof vi.fn>;
    let callCount = 0;
    withTenantMock.mockImplementation(async (_db: unknown, _tenantId: unknown, fn: (tx: unknown) => Promise<unknown>) => {
      callCount++;
      if (callCount === 1) {
        const tx = {
          select: vi.fn().mockReturnValue({
            from: vi.fn().mockReturnValue({
              where: vi.fn().mockReturnValue({
                limit: vi.fn().mockResolvedValue([ACTIVE_PASS]),
              }),
            }),
          }),
        };
        return fn(tx);
      }
      if (callCount === 2) {
        const tx = {
          update: vi.fn().mockReturnValue({
            set: vi.fn().mockReturnValue({
              where: vi.fn().mockResolvedValue([]),
            }),
          }),
        };
        return fn(tx);
      }
      // loadGoogleCredentials
      const tx = {
        select: vi.fn().mockReturnValue({
          from: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({
              limit: vi.fn().mockResolvedValue([GOOGLE_CRED]),
            }),
          }),
        }),
      };
      return fn(tx);
    });

    const mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([APPLE_APNS_CRED]),
          }),
        }),
      }),
    } as never;

    await updatePass(mockDb, PASS_ID, TENANT_ID, MOCK_CONFIG, STUDENT_DATA);

    // Wait for fire-and-forget
    await new Promise((r) => setTimeout(r, 10));

    expect(walletPatch).toHaveBeenCalledWith(
      expect.stringContaining('/genericObject/'),
      expect.any(String),
      expect.objectContaining({ textModulesData: expect.any(Array) }),
    );
  });
});

// ---------------------------------------------------------------------------
// voidPass tests
// ---------------------------------------------------------------------------

describe('voidPass', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('LIFE-05: marks pass status=voided with voided_at timestamp', async () => {
    const withTenantMock = withTenant as ReturnType<typeof vi.fn>;
    const updateSetMock = vi.fn().mockReturnValue({
      where: vi.fn().mockResolvedValue([]),
    });
    let callCount = 0;
    withTenantMock.mockImplementation(async (_db: unknown, _tenantId: unknown, fn: (tx: unknown) => Promise<unknown>) => {
      callCount++;
      if (callCount === 1) {
        const tx = {
          select: vi.fn().mockReturnValue({
            from: vi.fn().mockReturnValue({
              where: vi.fn().mockReturnValue({
                limit: vi.fn().mockResolvedValue([ACTIVE_PASS]),
              }),
            }),
          }),
        };
        return fn(tx);
      }
      // DB update call
      const tx = {
        update: vi.fn().mockReturnValue({
          set: updateSetMock,
        }),
      };
      return fn(tx);
    });

    const db = {} as never;
    await voidPass(db, PASS_ID, TENANT_ID, MOCK_CONFIG);

    expect(updateSetMock).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'voided', voidedAt: expect.any(Date) }),
    );
  });

  it('LIFE-05: calls walletPatch state=INACTIVE for google-success passes (fire-and-forget)', async () => {
    const withTenantMock = withTenant as ReturnType<typeof vi.fn>;
    let callCount = 0;
    withTenantMock.mockImplementation(async (_db: unknown, _tenantId: unknown, fn: (tx: unknown) => Promise<unknown>) => {
      callCount++;
      if (callCount === 1) {
        const tx = {
          select: vi.fn().mockReturnValue({
            from: vi.fn().mockReturnValue({
              where: vi.fn().mockReturnValue({
                limit: vi.fn().mockResolvedValue([ACTIVE_PASS]),
              }),
            }),
          }),
        };
        return fn(tx);
      }
      if (callCount === 2) {
        const tx = {
          update: vi.fn().mockReturnValue({
            set: vi.fn().mockReturnValue({
              where: vi.fn().mockResolvedValue([]),
            }),
          }),
        };
        return fn(tx);
      }
      // loadGoogleCredentials
      const tx = {
        select: vi.fn().mockReturnValue({
          from: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({
              limit: vi.fn().mockResolvedValue([GOOGLE_CRED]),
            }),
          }),
        }),
      };
      return fn(tx);
    });

    const db = {} as never;
    await voidPass(db, PASS_ID, TENANT_ID, MOCK_CONFIG);

    // Wait for fire-and-forget
    await new Promise((r) => setTimeout(r, 10));

    expect(walletPatch).toHaveBeenCalledWith(
      expect.stringContaining('/genericObject/'),
      expect.any(String),
      expect.objectContaining({ state: 'INACTIVE' }),
    );
  });
});

// ---------------------------------------------------------------------------
// pushPassToDevices tests
// ---------------------------------------------------------------------------

describe('pushPassToDevices', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('throws PASS_VOIDED for voided passes', async () => {
    const db = {} as never;
    await expect(pushPassToDevices(db, VOIDED_PASS as never, TENANT_ID, MOCK_CONFIG, THEME_CONFIG as never))
      .rejects.toMatchObject({ code: 'PASS_VOIDED', statusCode: 409 });
  });

  it('calls walletPatch for google-success passes', async () => {
    const withTenantMock = withTenant as ReturnType<typeof vi.fn>;
    withTenantMock.mockImplementation(async (_db: unknown, _tenantId: unknown, fn: (tx: unknown) => Promise<unknown>) => {
      // loadGoogleCredentials
      const tx = {
        select: vi.fn().mockReturnValue({
          from: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({
              limit: vi.fn().mockResolvedValue([GOOGLE_CRED]),
            }),
          }),
        }),
        update: vi.fn().mockReturnValue({
          set: vi.fn().mockReturnValue({
            where: vi.fn().mockResolvedValue([]),
          }),
        }),
      };
      return fn(tx);
    });

    const noApplePass = { ...ACTIVE_PASS, appleStatus: 'failed' } as never;
    const db = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([]),
          }),
        }),
      }),
    } as never;

    await pushPassToDevices(db, noApplePass, TENANT_ID, MOCK_CONFIG, THEME_CONFIG as never);

    expect(walletPatch).toHaveBeenCalledWith(
      expect.stringContaining('/genericObject/'),
      expect.any(String),
      expect.objectContaining({ textModulesData: expect.any(Array) }),
    );
  });

  it('calls APNs for apple-success passes', async () => {
    const withTenantMock = withTenant as ReturnType<typeof vi.fn>;
    withTenantMock.mockImplementation(async (_db: unknown, _tenantId: unknown, fn: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        update: vi.fn().mockReturnValue({
          set: vi.fn().mockReturnValue({
            where: vi.fn().mockResolvedValue([]),
          }),
        }),
      };
      return fn(tx);
    });

    const noGooglePass = { ...ACTIVE_PASS, googleStatus: 'failed', googleObjectId: null } as never;
    const db = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([APPLE_APNS_CRED]),
          }),
        }),
      }),
    } as never;

    await pushPassToDevices(db, noGooglePass, TENANT_ID, MOCK_CONFIG, THEME_CONFIG as never);

    expect(apnsService.sendPassUpdatesToAllDevices).toHaveBeenCalled();
  });

  it('skips push when neither platform has success', async () => {
    const failedPass = { ...ACTIVE_PASS, appleStatus: 'failed', googleStatus: 'failed', googleObjectId: null } as never;
    const db = {} as never;

    await pushPassToDevices(db, failedPass, TENANT_ID, MOCK_CONFIG, THEME_CONFIG as never);

    expect(walletPatch).not.toHaveBeenCalled();
    expect(apnsService.sendPassUpdatesToAllDevices).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// createPass tests
// ---------------------------------------------------------------------------

describe('createPass', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Apple p12 decrypt (called first)
    decryptFromDbMock
      .mockReturnValueOnce(Buffer.from(JSON.stringify({ p12: 'base64p12', passphrase: 'pass' })))
      // Google service account decrypt (called second)
      .mockReturnValueOnce(Buffer.from(JSON.stringify({
        client_email: 'svc@project.iam.gserviceaccount.com',
        private_key: '-----BEGIN RSA PRIVATE KEY-----\nfake\n-----END RSA PRIVATE KEY-----',
      })));
  });

  it('IDEMPOTENT: returns existing pass with fresh links when externalId already exists', async () => {
    const withTenantMock = withTenant as ReturnType<typeof vi.fn>;
    let callCount = 0;
    withTenantMock.mockImplementation(async (_db: unknown, _tenantId: unknown, fn: (tx: unknown) => Promise<unknown>) => {
      callCount++;
      if (callCount === 1) {
        // Idempotency check — return existing pass
        const tx = {
          select: vi.fn().mockReturnValue({
            from: vi.fn().mockReturnValue({
              where: vi.fn().mockReturnValue({
                limit: vi.fn().mockResolvedValue([ACTIVE_PASS]),
              }),
            }),
          }),
        };
        return fn(tx);
      }
      // loadGoogleCredentials
      if (callCount === 2) {
        const tx = {
          select: vi.fn().mockReturnValue({
            from: vi.fn().mockReturnValue({
              where: vi.fn().mockReturnValue({
                limit: vi.fn().mockResolvedValue([GOOGLE_CRED]),
              }),
            }),
          }),
        };
        return fn(tx);
      }
      // Update linksExpireAt
      const tx = {
        update: vi.fn().mockReturnValue({
          set: vi.fn().mockReturnValue({
            where: vi.fn().mockResolvedValue([]),
          }),
        }),
      };
      return fn(tx);
    });

    const db = {} as never;
    const result = await createPass(db, MOCK_CONFIG, CREATE_INPUT, TENANT_ID);

    expect(result.id).toBe(PASS_ID);
    expect(result.external_id).toBe('ext-123');
    expect(result.apple_pass_url).toBeTruthy();
    expect(result.google_save_url).toContain('https://pay.google.com/gp/v/save/');
    expect(result.status).toBe('active');
  });

  it('IDEMPOTENT: includes warnings when student data differs', async () => {
    const withTenantMock = withTenant as ReturnType<typeof vi.fn>;
    const differentStudentPass = {
      ...ACTIVE_PASS,
      studentData: { ...ACTIVE_PASS.studentData, first_name: 'OldName' },
    };
    let callCount = 0;
    withTenantMock.mockImplementation(async (_db: unknown, _tenantId: unknown, fn: (tx: unknown) => Promise<unknown>) => {
      callCount++;
      if (callCount === 1) {
        const tx = {
          select: vi.fn().mockReturnValue({
            from: vi.fn().mockReturnValue({
              where: vi.fn().mockReturnValue({
                limit: vi.fn().mockResolvedValue([differentStudentPass]),
              }),
            }),
          }),
        };
        return fn(tx);
      }
      if (callCount === 2) {
        const tx = {
          select: vi.fn().mockReturnValue({
            from: vi.fn().mockReturnValue({
              where: vi.fn().mockReturnValue({
                limit: vi.fn().mockResolvedValue([GOOGLE_CRED]),
              }),
            }),
          }),
        };
        return fn(tx);
      }
      const tx = {
        update: vi.fn().mockReturnValue({
          set: vi.fn().mockReturnValue({
            where: vi.fn().mockResolvedValue([]),
          }),
        }),
      };
      return fn(tx);
    });

    const db = {} as never;
    const result = await createPass(db, MOCK_CONFIG, CREATE_INPUT, TENANT_ID);

    expect(result.warnings).toBeDefined();
    expect(result.warnings![0]).toContain('Student data in request differs');
  });

  it('creates new pass when no existing pass found', async () => {
    const withTenantMock = withTenant as ReturnType<typeof vi.fn>;
    let callCount = 0;
    withTenantMock.mockImplementation(async (_db: unknown, _tenantId: unknown, fn: (tx: unknown) => Promise<unknown>) => {
      callCount++;
      if (callCount === 1) {
        // Idempotency check — no existing pass
        const tx = {
          select: vi.fn().mockReturnValue({
            from: vi.fn().mockReturnValue({
              where: vi.fn().mockReturnValue({
                limit: vi.fn().mockResolvedValue([]),
              }),
            }),
          }),
        };
        return fn(tx);
      }
      if (callCount === 2 || callCount === 3) {
        // Load apple/google credentials
        const credRow = callCount === 2 ? APPLE_CRED : GOOGLE_CRED;
        const tx = {
          select: vi.fn().mockReturnValue({
            from: vi.fn().mockReturnValue({
              where: vi.fn().mockReturnValue({
                limit: vi.fn().mockResolvedValue([credRow]),
              }),
            }),
          }),
        };
        return fn(tx);
      }
      // Insert pass
      const tx = {
        insert: vi.fn().mockReturnValue({
          values: vi.fn().mockResolvedValue([]),
        }),
      };
      return fn(tx);
    });

    const db = {} as never;
    const result = await createPass(db, MOCK_CONFIG, CREATE_INPUT, TENANT_ID);

    expect(result.external_id).toBe('ext-123');
    expect(result.apple_pass_url).toBeTruthy();
    expect(result.google_save_url).toBeTruthy();
    expect(result.status).toBe('active');
  });

  it('throws APPLE_CREDENTIAL_NOT_FOUND when no apple credential', async () => {
    const withTenantMock = withTenant as ReturnType<typeof vi.fn>;
    let callCount = 0;
    withTenantMock.mockImplementation(async (_db: unknown, _tenantId: unknown, fn: (tx: unknown) => Promise<unknown>) => {
      callCount++;
      if (callCount === 1) {
        // No existing pass
        const tx = {
          select: vi.fn().mockReturnValue({
            from: vi.fn().mockReturnValue({
              where: vi.fn().mockReturnValue({
                limit: vi.fn().mockResolvedValue([]),
              }),
            }),
          }),
        };
        return fn(tx);
      }
      // No apple credential
      const tx = {
        select: vi.fn().mockReturnValue({
          from: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({
              limit: vi.fn().mockResolvedValue([]),
            }),
          }),
        }),
      };
      return fn(tx);
    });

    const db = {} as never;
    await expect(createPass(db, MOCK_CONFIG, CREATE_INPUT, TENANT_ID))
      .rejects.toMatchObject({ code: 'APPLE_CREDENTIAL_NOT_FOUND' });
  });
});

// ---------------------------------------------------------------------------
// getPass tests
// ---------------------------------------------------------------------------

describe('getPass', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    decryptFromDbMock.mockReturnValue(
      Buffer.from(JSON.stringify({
        client_email: 'svc@project.iam.gserviceaccount.com',
        private_key: '-----BEGIN RSA PRIVATE KEY-----\nfake\n-----END RSA PRIVATE KEY-----',
      })),
    );
  });

  it('returns pass with fresh links', async () => {
    const withTenantMock = withTenant as ReturnType<typeof vi.fn>;
    let callCount = 0;
    withTenantMock.mockImplementation(async (_db: unknown, _tenantId: unknown, fn: (tx: unknown) => Promise<unknown>) => {
      callCount++;
      if (callCount === 1) {
        // Pass lookup
        const tx = {
          select: vi.fn().mockReturnValue({
            from: vi.fn().mockReturnValue({
              where: vi.fn().mockReturnValue({
                limit: vi.fn().mockResolvedValue([ACTIVE_PASS]),
              }),
            }),
          }),
        };
        return fn(tx);
      }
      if (callCount === 2) {
        // loadGoogleCredentials
        const tx = {
          select: vi.fn().mockReturnValue({
            from: vi.fn().mockReturnValue({
              where: vi.fn().mockReturnValue({
                limit: vi.fn().mockResolvedValue([GOOGLE_CRED]),
              }),
            }),
          }),
        };
        return fn(tx);
      }
      // Update linksExpireAt
      const tx = {
        update: vi.fn().mockReturnValue({
          set: vi.fn().mockReturnValue({
            where: vi.fn().mockResolvedValue([]),
          }),
        }),
      };
      return fn(tx);
    });

    const db = {} as never;
    const result = await getPass(db, PASS_ID, TENANT_ID, MOCK_CONFIG);

    expect(result.id).toBe(PASS_ID);
    expect(result.apple_pass_url).toBeTruthy();
    expect(result.google_save_url).toContain('https://pay.google.com/gp/v/save/');
  });

  it('throws PASS_NOT_FOUND when pass does not exist', async () => {
    const withTenantMock = withTenant as ReturnType<typeof vi.fn>;
    withTenantMock.mockImplementation(async (_db: unknown, _tenantId: unknown, fn: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        select: vi.fn().mockReturnValue({
          from: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({
              limit: vi.fn().mockResolvedValue([]),
            }),
          }),
        }),
      };
      return fn(tx);
    });

    const db = {} as never;
    await expect(getPass(db, 'missing', TENANT_ID, MOCK_CONFIG))
      .rejects.toMatchObject({ code: 'PASS_NOT_FOUND' });
  });
});

