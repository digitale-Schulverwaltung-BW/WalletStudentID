import { describe, it, expect, vi, beforeEach } from 'vitest';
import Fastify from 'fastify';

vi.mock('../../services/credential.service.js', () => ({
  uploadAppleCredential: vi.fn(),
  uploadGoogleCredential: vi.fn(),
  uploadApnsCredential: vi.fn(),
  getCredentialStatus: vi.fn(),
  activatePendingCredential: vi.fn(),
}));

import {
  uploadAppleCredential,
  uploadGoogleCredential,
  uploadApnsCredential,
  getCredentialStatus,
  activatePendingCredential,
} from '../../services/credential.service.js';
import { credentialRoutesPlugin } from './credentials.js';
import { responseSchemasPlugin } from '../../schemas/index.js';
import { errorHandlerPlugin } from '../../plugins/error-handler.js';

const TENANT_ID = '11111111-1111-1111-1111-111111111111';
const CRED_ID = '22222222-2222-2222-2222-222222222222';
const NOW = new Date().toISOString();

const CRED_RESPONSE = {
  id: CRED_ID,
  platform: 'google',
  status: 'active',
  metadata: { clientEmail: 'svc@test.iam.gserviceaccount.com', projectId: 'test' },
  createdAt: NOW,
  updatedAt: NOW,
};

async function buildApp() {
  const app = Fastify();
  app.decorate('db', {} as never);
  await app.register(responseSchemasPlugin);
  await app.register(errorHandlerPlugin);
  await app.register(credentialRoutesPlugin, { prefix: '/v1' });
  return app;
}

// ---------------------------------------------------------------------------
// Multipart helpers -- builds raw multipart/form-data payloads for inject()
// ---------------------------------------------------------------------------
const BOUNDARY = '----TestBoundary7MA4YWxkTrZu0gW';

function multipartField(name: string, value: string): string {
  return `--${BOUNDARY}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`;
}

function multipartFile(fieldname: string, filename: string, content: Buffer): Buffer {
  const header =
    `--${BOUNDARY}\r\n` +
    `Content-Disposition: form-data; name="${fieldname}"; filename="${filename}"\r\n` +
    `Content-Type: application/octet-stream\r\n\r\n`;
  const footer = Buffer.from('\r\n');
  return Buffer.concat([Buffer.from(header), content, footer]);
}

function multipartEnd(): string {
  return `--${BOUNDARY}--\r\n`;
}

function buildMultipartPayload(parts: Array<{ type: 'field'; name: string; value: string } | { type: 'file'; fieldname: string; filename: string; content: Buffer }>): { payload: Buffer; headers: Record<string, string> } {
  const buffers: Buffer[] = [];
  for (const part of parts) {
    if (part.type === 'field') {
      buffers.push(Buffer.from(multipartField(part.name, part.value)));
    } else {
      buffers.push(multipartFile(part.fieldname, part.filename, part.content));
    }
  }
  buffers.push(Buffer.from(multipartEnd()));
  return {
    payload: Buffer.concat(buffers),
    headers: { 'content-type': `multipart/form-data; boundary=${BOUNDARY}` },
  };
}

beforeEach(() => vi.clearAllMocks());

describe('POST /v1/tenants/:tenantId/credentials/google', () => {
  it('returns 201 with credential response', async () => {
    vi.mocked(uploadGoogleCredential).mockResolvedValue(CRED_RESPONSE as never);
    const app = await buildApp();

    const res = await app.inject({
      method: 'POST',
      url: `/v1/tenants/${TENANT_ID}/credentials/google`,
      payload: {
        credentials: {
          type: 'service_account',
          project_id: 'test',
          client_email: 'svc@test.iam.gserviceaccount.com',
          private_key: 'key',
          private_key_id: 'kid',
        },
      },
    });

    expect(res.statusCode).toBe(201);
    expect(JSON.parse(res.body)).toMatchObject({ platform: 'google' });
  });

  it('returns 400 when credentials field is missing', async () => {
    const app = await buildApp();

    const res = await app.inject({
      method: 'POST',
      url: `/v1/tenants/${TENANT_ID}/credentials/google`,
      payload: {},
    });

    expect(res.statusCode).toBe(400);
  });
});

describe('GET /v1/tenants/:tenantId/credentials', () => {
  it('returns 200 with credential status by platform', async () => {
    vi.mocked(getCredentialStatus).mockResolvedValue({
      apple: [{ ...CRED_RESPONSE, platform: 'apple' }],
      google: [CRED_RESPONSE],
    } as never);
    const app = await buildApp();

    const res = await app.inject({
      method: 'GET',
      url: `/v1/tenants/${TENANT_ID}/credentials`,
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.apple).toHaveLength(1);
    expect(body.google).toHaveLength(1);
  });
});

describe('POST /v1/tenants/:tenantId/credentials/:credentialId/activate', () => {
  it('returns 200 with activated credential', async () => {
    vi.mocked(activatePendingCredential).mockResolvedValue({
      ...CRED_RESPONSE,
      status: 'active',
    } as never);
    const app = await buildApp();

    const res = await app.inject({
      method: 'POST',
      url: `/v1/tenants/${TENANT_ID}/credentials/${CRED_ID}/activate`,
    });

    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body)).toMatchObject({ status: 'active' });
  });

  it('returns 404 when credential not found', async () => {
    const { NotFoundError } = await import('../../lib/errors.js');
    vi.mocked(activatePendingCredential).mockRejectedValue(
      new NotFoundError('CREDENTIAL_NOT_FOUND', 'Not found'),
    );
    const app = await buildApp();

    const res = await app.inject({
      method: 'POST',
      url: `/v1/tenants/${TENANT_ID}/credentials/${CRED_ID}/activate`,
    });

    expect(res.statusCode).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// Apple p12 upload (multipart)
// ---------------------------------------------------------------------------
describe('POST /v1/tenants/:tenantId/credentials/apple', () => {
  const url = `/v1/tenants/${TENANT_ID}/credentials/apple`;
  const fakeP12 = Buffer.from('fake-p12-content');
  const APPLE_CRED = { ...CRED_RESPONSE, platform: 'apple' };

  it('returns 201 on successful upload', async () => {
    vi.mocked(uploadAppleCredential).mockResolvedValue(APPLE_CRED as never);
    const app = await buildApp();

    const { payload, headers } = buildMultipartPayload([
      { type: 'file', fieldname: 'file', filename: 'cert.p12', content: fakeP12 },
      { type: 'field', name: 'passphrase', value: 'my-secret' },
    ]);

    const res = await app.inject({
      method: 'POST',
      url,
      payload,
      headers,
    });

    expect(res.statusCode).toBe(201);
    expect(JSON.parse(res.body)).toMatchObject({ platform: 'apple' });
    expect(uploadAppleCredential).toHaveBeenCalledOnce();
    expect(uploadAppleCredential).toHaveBeenCalledWith(
      expect.anything(), // db
      TENANT_ID,
      expect.any(Buffer),
      'my-secret',
    );
  });

  it('returns 400 MISSING_FILE when no file provided', async () => {
    const app = await buildApp();

    const { payload, headers } = buildMultipartPayload([
      { type: 'field', name: 'passphrase', value: 'my-secret' },
    ]);

    const res = await app.inject({
      method: 'POST',
      url,
      payload,
      headers,
    });

    expect(res.statusCode).toBe(400);
    const body = JSON.parse(res.body);
    expect(body.error.code).toBe('MISSING_FILE');
  });

  it('returns 400 MISSING_PASSPHRASE when no passphrase provided', async () => {
    const app = await buildApp();

    const { payload, headers } = buildMultipartPayload([
      { type: 'file', fieldname: 'file', filename: 'cert.p12', content: fakeP12 },
    ]);

    const res = await app.inject({
      method: 'POST',
      url,
      payload,
      headers,
    });

    expect(res.statusCode).toBe(400);
    const body = JSON.parse(res.body);
    expect(body.error.code).toBe('MISSING_PASSPHRASE');
  });
});

// ---------------------------------------------------------------------------
// APNs p8 upload (multipart)
// ---------------------------------------------------------------------------
describe('POST /v1/tenants/:tenantId/credentials/apple-apns', () => {
  const url = `/v1/tenants/${TENANT_ID}/credentials/apple-apns`;
  const fakeP8 = Buffer.from('-----BEGIN PRIVATE KEY-----\nfake\n-----END PRIVATE KEY-----');
  const VALID_KEY_ID = 'ABCDE12345'; // exactly 10 chars
  const VALID_TEAM_ID = 'TEAM123456'; // exactly 10 chars
  const APNS_CRED = { ...CRED_RESPONSE, platform: 'apple-apns' };

  it('returns 201 on successful upload', async () => {
    vi.mocked(uploadApnsCredential).mockResolvedValue(APNS_CRED as never);
    const app = await buildApp();

    const { payload, headers } = buildMultipartPayload([
      { type: 'file', fieldname: 'file', filename: 'AuthKey.p8', content: fakeP8 },
      { type: 'field', name: 'keyId', value: VALID_KEY_ID },
      { type: 'field', name: 'teamId', value: VALID_TEAM_ID },
    ]);

    const res = await app.inject({
      method: 'POST',
      url,
      payload,
      headers,
    });

    expect(res.statusCode).toBe(201);
    expect(JSON.parse(res.body)).toMatchObject({ platform: 'apple-apns' });
    expect(uploadApnsCredential).toHaveBeenCalledOnce();
    expect(uploadApnsCredential).toHaveBeenCalledWith(
      expect.anything(), // db
      TENANT_ID,
      expect.any(Buffer),
      VALID_KEY_ID,
      VALID_TEAM_ID,
    );
  });

  it('returns 400 MISSING_FILE when no file provided', async () => {
    const app = await buildApp();

    const { payload, headers } = buildMultipartPayload([
      { type: 'field', name: 'keyId', value: VALID_KEY_ID },
      { type: 'field', name: 'teamId', value: VALID_TEAM_ID },
    ]);

    const res = await app.inject({
      method: 'POST',
      url,
      payload,
      headers,
    });

    expect(res.statusCode).toBe(400);
    const body = JSON.parse(res.body);
    expect(body.error.code).toBe('MISSING_FILE');
  });

  it('returns 400 MISSING_KEY_ID when keyId is missing', async () => {
    const app = await buildApp();

    const { payload, headers } = buildMultipartPayload([
      { type: 'file', fieldname: 'file', filename: 'AuthKey.p8', content: fakeP8 },
      { type: 'field', name: 'teamId', value: VALID_TEAM_ID },
    ]);

    const res = await app.inject({
      method: 'POST',
      url,
      payload,
      headers,
    });

    expect(res.statusCode).toBe(400);
    const body = JSON.parse(res.body);
    expect(body.error.code).toBe('MISSING_KEY_ID');
  });

  it('returns 400 MISSING_KEY_ID when keyId is not 10 characters', async () => {
    const app = await buildApp();

    const { payload, headers } = buildMultipartPayload([
      { type: 'file', fieldname: 'file', filename: 'AuthKey.p8', content: fakeP8 },
      { type: 'field', name: 'keyId', value: 'SHORT' },
      { type: 'field', name: 'teamId', value: VALID_TEAM_ID },
    ]);

    const res = await app.inject({
      method: 'POST',
      url,
      payload,
      headers,
    });

    expect(res.statusCode).toBe(400);
    const body = JSON.parse(res.body);
    expect(body.error.code).toBe('MISSING_KEY_ID');
  });

  it('returns 400 MISSING_TEAM_ID when teamId is missing', async () => {
    const app = await buildApp();

    const { payload, headers } = buildMultipartPayload([
      { type: 'file', fieldname: 'file', filename: 'AuthKey.p8', content: fakeP8 },
      { type: 'field', name: 'keyId', value: VALID_KEY_ID },
    ]);

    const res = await app.inject({
      method: 'POST',
      url,
      payload,
      headers,
    });

    expect(res.statusCode).toBe(400);
    const body = JSON.parse(res.body);
    expect(body.error.code).toBe('MISSING_TEAM_ID');
  });

  it('returns 400 MISSING_TEAM_ID when teamId is not 10 characters', async () => {
    const app = await buildApp();

    const { payload, headers } = buildMultipartPayload([
      { type: 'file', fieldname: 'file', filename: 'AuthKey.p8', content: fakeP8 },
      { type: 'field', name: 'keyId', value: VALID_KEY_ID },
      { type: 'field', name: 'teamId', value: 'AB' },
    ]);

    const res = await app.inject({
      method: 'POST',
      url,
      payload,
      headers,
    });

    expect(res.statusCode).toBe(400);
    const body = JSON.parse(res.body);
    expect(body.error.code).toBe('MISSING_TEAM_ID');
  });
});
