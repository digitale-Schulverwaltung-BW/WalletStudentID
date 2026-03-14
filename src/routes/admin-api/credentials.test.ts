import { describe, it, expect, vi, beforeEach } from 'vitest';
import Fastify from 'fastify';
import fp from 'fastify-plugin';
import { errorHandlerPlugin } from '../../plugins/error-handler.js';
import { adminApiCredentialsRoutes } from './credentials.js';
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

const TENANT_ID = 'tenant-uuid-1234-5678-abcd';
const CREDENTIAL_ID = 'cred-uuid-5678';

const mockCredential = {
  id: 'cred-uuid-1234',
  tenantId: TENANT_ID,
  platform: 'apple',
  status: 'pending',
  metadata: {},
};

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

function buildApp(role: 'platform_admin' | 'tenant_admin' = 'platform_admin') {
  return async () => {
    const app = Fastify({ logger: false });

    await app.register(
      fp(
        async (fastify) => {
          fastify.decorate('db', {} as never);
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
    await app.register(adminApiCredentialsRoutes, { prefix: '/admin/api' });
    await app.ready();
    return app;
  };
}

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
    vi.mocked(deactivateCredential).mockResolvedValue(undefined as never);

    const build = buildApp();
    const app = await build();

    const res = await app.inject({
      method: 'PATCH',
      url: `/admin/api/tenants/${TENANT_ID}/credentials/${CREDENTIAL_ID}`,
      payload: { action: 'deactivate' },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as { message: string };
    expect(body.message).toBe('deactivated');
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
