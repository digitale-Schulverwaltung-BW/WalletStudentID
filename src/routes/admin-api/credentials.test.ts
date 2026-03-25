import { describe, it, expect, vi, beforeEach } from 'vitest';
import Fastify from 'fastify';
import fp from 'fastify-plugin';
import { errorHandlerPlugin } from '../../plugins/error-handler.js';
import { adminApiCredentialsRoutes } from './credentials.js';
import { responseSchemasPlugin } from '../../schemas/index.js';
import {
  uploadAppleCredential,
  uploadGoogleCredential,
  activatePendingCredential,
  deactivateCredential,
} from '../../services/credential.service.js';

// ---------------------------------------------------------------------------
// CRED-01: Upload Apple p12 credential
// CRED-02: Upload Google SA JSON credential
// CRED-03: Activate / deactivate credential
// GET: List credentials for tenant
// ---------------------------------------------------------------------------

vi.mock('../../services/credential.service.js', () => ({
  uploadAppleCredential: vi.fn(),
  uploadGoogleCredential: vi.fn(),
  activatePendingCredential: vi.fn(),
  deactivateCredential: vi.fn(),
}));

vi.mock('../../db/schema.js', () => ({
  tenantCredentials: { tenantId: 'tenantId' },
}));

vi.mock('drizzle-orm', () => ({
  eq: vi.fn((field: unknown, val: unknown) => ({ field, val })),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

const TENANT_ID = 'tenant-uuid-1234-5678-abcd';
const CREDENTIAL_ID = 'cred-uuid-5678';

const mockCredential = {
  id: 'cred-uuid-1234',
  tenantId: TENANT_ID,
  platform: 'apple',
  status: 'pending',
  metadata: {},
};

// Credential as returned by GET (no encrypted fields)
const mockCredentialListItem = {
  id: 'cred-uuid-1234',
  platform: 'apple' as const,
  status: 'pending' as const,
  metadata: { teamId: 'ABCDE12345' },
  createdAt: new Date('2026-01-01'),
  updatedAt: new Date('2026-01-02'),
};

// ---------------------------------------------------------------------------
// Helper: build a db mock that returns credentials rows from a .where() chain
// ---------------------------------------------------------------------------
function makeDbMock(rows: unknown[]) {
  const resultPromise = Promise.resolve(rows);
  const chain = {
    from: vi.fn(() => chain),
    where: vi.fn(() => resultPromise),
    then: resultPromise.then.bind(resultPromise),
    catch: resultPromise.catch.bind(resultPromise),
    finally: resultPromise.finally.bind(resultPromise),
  };
  return {
    select: vi.fn(() => chain),
  };
}

/**
 * Build a multipart/form-data payload manually.
 * Returns { headers, payload } ready for app.inject.
 */
function buildMultipart(
  fields: Record<string, string>,
  file?: { fieldname: string; filename: string; content: Buffer; contentType: string },
): { headers: Record<string, string>; payload: Buffer } {
  const boundary = '----TestBoundary7MA4YWxkTrZu0gW';
  const CRLF = '\r\n';
  const parts: Buffer[] = [];

  for (const [name, value] of Object.entries(fields)) {
    parts.push(
      Buffer.from(
        `--${boundary}${CRLF}Content-Disposition: form-data; name="${name}"${CRLF}${CRLF}${value}${CRLF}`,
      ),
    );
  }

  if (file) {
    parts.push(
      Buffer.from(
        `--${boundary}${CRLF}Content-Disposition: form-data; name="${file.fieldname}"; filename="${file.filename}"${CRLF}Content-Type: ${file.contentType}${CRLF}${CRLF}`,
      ),
    );
    parts.push(file.content);
    parts.push(Buffer.from(CRLF));
  }

  parts.push(Buffer.from(`--${boundary}--${CRLF}`));

  const payload = Buffer.concat(parts);
  return {
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
    payload,
  };
}

function buildApp(
  role: 'platform_admin' | 'tenant_admin' = 'platform_admin',
  dbOverride?: ReturnType<typeof makeDbMock>,
) {
  return async () => {
    const app = Fastify({ logger: false });

    const db = dbOverride ?? ({} as ReturnType<typeof makeDbMock>);

    await app.register(
      fp(
        async (fastify) => {
          fastify.decorate('db', db as never);
          fastify.decorate('config', {} as never);
        },
        { name: 'database' },
      ),
    );

    // Inject adminSession before route hooks run
    app.addHook('onRequest', async (request) => {
      (request as unknown as { adminSession: { role: string } }).adminSession = { role };
    });

    await app.register(errorHandlerPlugin);
    await app.register(responseSchemasPlugin);
    await app.register(adminApiCredentialsRoutes, { prefix: '/admin/api' });
    await app.ready();
    return app;
  };
}

describe('GET /admin/api/tenants/:tenantId/credentials', () => {
  it('returns 200 with array of credentials (no encrypted fields)', async () => {
    const db = makeDbMock([mockCredentialListItem]);
    const build = buildApp('platform_admin', db);
    const app = await build();

    const res = await app.inject({
      method: 'GET',
      url: `/admin/api/tenants/${TENANT_ID}/credentials`,
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as { credentials: typeof mockCredentialListItem[] };
    expect(Array.isArray(body.credentials)).toBe(true);
    expect(body.credentials).toHaveLength(1);
    expect(body.credentials[0].id).toBe(mockCredentialListItem.id);
    expect(body.credentials[0].platform).toBe('apple');
    // Encrypted fields must NOT appear
    expect(JSON.stringify(body.credentials[0])).not.toContain('encryptedData');
    expect(JSON.stringify(body.credentials[0])).not.toContain('authTag');
    expect(JSON.stringify(body.credentials[0])).not.toContain('iv');
  });

  it('returns 200 with empty array when tenant has no credentials', async () => {
    const db = makeDbMock([]);
    const build = buildApp('platform_admin', db);
    const app = await build();

    const res = await app.inject({
      method: 'GET',
      url: `/admin/api/tenants/${TENANT_ID}/credentials`,
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as { credentials: unknown[] };
    expect(Array.isArray(body.credentials)).toBe(true);
    expect(body.credentials).toHaveLength(0);
  });

  it('returns 403 for tenant_admin role', async () => {
    const build = buildApp('tenant_admin');
    const app = await build();

    const res = await app.inject({
      method: 'GET',
      url: `/admin/api/tenants/${TENANT_ID}/credentials`,
    });

    expect(res.statusCode).toBe(403);
  });
});

describe('POST /admin/api/tenants/:tenantId/credentials', () => {
  it('CRED-01: apple p12 upload calls uploadAppleCredential', async () => {
    vi.mocked(uploadAppleCredential).mockResolvedValue(mockCredential as never);

    const build = buildApp();
    const app = await build();

    const { headers, payload } = buildMultipart(
      { platform: 'apple', passphrase: 'secret123' },
      { fieldname: 'file', filename: 'cert.p12', content: Buffer.from('fake-p12-data'), contentType: 'application/octet-stream' },
    );

    const res = await app.inject({
      method: 'POST',
      url: `/admin/api/tenants/${TENANT_ID}/credentials`,
      headers,
      payload,
    });

    expect(res.statusCode).toBe(201);
    const body = JSON.parse(res.body) as { credential: typeof mockCredential };
    expect(body.credential).toBeDefined();
    expect(uploadAppleCredential).toHaveBeenCalledOnce();
    const call = vi.mocked(uploadAppleCredential).mock.calls[0];
    expect(call[1]).toBe(TENANT_ID);
    expect(Buffer.isBuffer(call[2])).toBe(true);
    expect(call[3]).toBe('secret123');
  });

  it('CRED-02: google SA JSON upload calls uploadGoogleCredential', async () => {
    const googleCred = { ...mockCredential, platform: 'google' };
    vi.mocked(uploadGoogleCredential).mockResolvedValue(googleCred as never);

    const build = buildApp();
    const app = await build();

    const { headers, payload } = buildMultipart(
      { platform: 'google' },
      { fieldname: 'file', filename: 'sa.json', content: Buffer.from('{"type":"service_account"}'), contentType: 'application/json' },
    );

    const res = await app.inject({
      method: 'POST',
      url: `/admin/api/tenants/${TENANT_ID}/credentials`,
      headers,
      payload,
    });

    expect(res.statusCode).toBe(201);
    const body = JSON.parse(res.body) as { credential: typeof googleCred };
    expect(body.credential).toBeDefined();
    expect(uploadGoogleCredential).toHaveBeenCalledOnce();
    const call = vi.mocked(uploadGoogleCredential).mock.calls[0];
    expect(call[1]).toBe(TENANT_ID);
    expect(typeof call[2]).toBe('string');
  });

  it('returns 400 for missing platform field', async () => {
    const build = buildApp();
    const app = await build();

    const { headers, payload } = buildMultipart(
      {},
      { fieldname: 'file', filename: 'cert.p12', content: Buffer.from('fake-data'), contentType: 'application/octet-stream' },
    );

    const res = await app.inject({
      method: 'POST',
      url: `/admin/api/tenants/${TENANT_ID}/credentials`,
      headers,
      payload,
    });

    expect(res.statusCode).toBe(400);
    const body = JSON.parse(res.body) as { error: { code: string } };
    expect(body.error.code).toBeDefined();
  });

  it('returns 403 for tenant_admin role', async () => {
    const build = buildApp('tenant_admin');
    const app = await build();

    const { headers, payload } = buildMultipart(
      { platform: 'apple', passphrase: 'secret123' },
      { fieldname: 'file', filename: 'cert.p12', content: Buffer.from('fake-p12-data'), contentType: 'application/octet-stream' },
    );

    const res = await app.inject({
      method: 'POST',
      url: `/admin/api/tenants/${TENANT_ID}/credentials`,
      headers,
      payload,
    });

    expect(res.statusCode).toBe(403);
  });
});

describe('PATCH /admin/api/tenants/:tenantId/credentials/:credentialId', () => {
  it('CRED-03: activate sets status active', async () => {
    const activated = { ...mockCredential, status: 'active' };
    vi.mocked(activatePendingCredential).mockResolvedValue(activated as never);

    const build = buildApp();
    const app = await build();

    const res = await app.inject({
      method: 'PATCH',
      url: `/admin/api/tenants/${TENANT_ID}/credentials/${CREDENTIAL_ID}`,
      payload: { action: 'activate' },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as { credential: typeof activated };
    expect(body.credential).toBeDefined();
    expect(activatePendingCredential).toHaveBeenCalledWith(expect.anything(), TENANT_ID, CREDENTIAL_ID);
  });

  it('CRED-03: deactivate sets status previous', async () => {
    vi.mocked(deactivateCredential).mockResolvedValue({
      id: CREDENTIAL_ID,
      platform: 'apple' as const,
      status: 'previous' as const,
      metadata: { keyId: 'KEY1', teamId: 'TEAM1' },
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date('2026-01-02'),
    });

    const build = buildApp();
    const app = await build();

    const res = await app.inject({
      method: 'PATCH',
      url: `/admin/api/tenants/${TENANT_ID}/credentials/${CREDENTIAL_ID}`,
      payload: { action: 'deactivate' },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as { credential: { id: string; status: string } };
    expect(body.credential).toBeDefined();
    expect(body.credential.status).toBe('previous');
    expect(deactivateCredential).toHaveBeenCalledWith(expect.anything(), TENANT_ID, CREDENTIAL_ID);
  });

  it('returns 403 for tenant_admin role', async () => {
    const build = buildApp('tenant_admin');
    const app = await build();

    const res = await app.inject({
      method: 'PATCH',
      url: `/admin/api/tenants/${TENANT_ID}/credentials/${CREDENTIAL_ID}`,
      payload: { action: 'activate' },
    });

    expect(res.statusCode).toBe(403);
  });
});
