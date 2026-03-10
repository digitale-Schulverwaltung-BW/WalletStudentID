import { describe, it, expect, vi, beforeEach } from 'vitest';

// ---------------------------------------------------------------------------
// Module mocks — hoisted before any imports
// ---------------------------------------------------------------------------

vi.mock('nodemailer', () => ({
  default: {
    createTransport: vi.fn(() => ({
      sendMail: vi.fn().mockResolvedValue({ messageId: 'test-msg-id' }),
    })),
  },
  createTransport: vi.fn(() => ({
    sendMail: vi.fn().mockResolvedValue({ messageId: 'test-msg-id' }),
  })),
}));

vi.mock('../db/schema.js', () => ({
  tenantCredentials: {},
  tenants: {},
}));

vi.mock('drizzle-orm', async (importOriginal) => {
  const actual = await importOriginal<typeof import('drizzle-orm')>();
  return {
    ...actual,
    eq: vi.fn(actual.eq),
    and: vi.fn(actual.and),
  };
});

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

async function makeFastify(
  overrides: {
    dbRows?: object[];
    smtpHost?: string;
    certAlertEmail?: string;
    sendMailMock?: ReturnType<typeof vi.fn>;
  } = {},
) {
  const dbRows = overrides.dbRows ?? [];
  const smtpHost = 'smtpHost' in overrides ? overrides.smtpHost : 'smtp.example.com';
  const certAlertEmail = overrides.certAlertEmail ?? 'admin@example.com';
  const sendMailMock = overrides.sendMailMock ?? vi.fn().mockResolvedValue({ messageId: 'id' });

  const updateWhereMock = vi.fn().mockResolvedValue([]);
  const setMock = vi.fn().mockReturnValue({ where: updateWhereMock });
  const updateMock = vi.fn().mockReturnValue({ set: setMock });

  const whereMock = vi.fn().mockResolvedValue(dbRows);
  const innerJoinMock = vi.fn().mockReturnValue({ where: whereMock });
  const fromMock = vi.fn().mockReturnValue({ innerJoin: innerJoinMock });
  const selectMock = vi.fn().mockReturnValue({ from: fromMock });

  const fastify = {
    db: {
      select: selectMock,
      update: updateMock,
    },
    config: {
      SMTP_HOST: smtpHost,
      SMTP_PORT: '587',
      SMTP_USER: 'user@example.com',
      SMTP_PASS: 'secret',
      SMTP_FROM: 'noreply@example.com',
      CERT_ALERT_EMAIL: certAlertEmail,
    },
    log: {
      warn: vi.fn(),
    },
    _sendMailMock: sendMailMock,
    _updateWhereMock: updateWhereMock,
    _setMock: setMock,
  };

  // Replace the nodemailer mock's sendMail with the test-specific one
  const nodemailer = vi.mocked(await import('nodemailer'));
  (nodemailer.createTransport as ReturnType<typeof vi.fn>).mockReturnValue({
    sendMail: sendMailMock,
  });

  return fastify;
}

// ---------------------------------------------------------------------------
// Cert alert service tests (CERT-01, CERT-02, CERT-04)
// ---------------------------------------------------------------------------

describe('checkCertificates', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('sends alert when daysRemaining <= threshold and threshold not yet sent', async () => {
    // TODO: implement
    const { checkCertificates } = await import('./cert-alert.service.js');

    // Cert expiring in 25 days — should trigger the 30-day threshold
    const expiresAt = new Date(Date.now() + 25 * 24 * 60 * 60 * 1000).toISOString();
    const sendMailMock = vi.fn().mockResolvedValue({ messageId: 'msg-1' });

    const fastify = await makeFastify({
      dbRows: [
        {
          id: 'cred-1',
          tenantId: 'tenant-1',
          tenantName: 'School A',
          metadata: {
            passTypeId: 'pass.com.example.student',
            expiresAt,
            cert_alerts_sent: [],
          },
        },
      ],
      sendMailMock,
    });

    await checkCertificates(fastify as never);

    // Should have sent at least one email (for 30-day threshold and possibly 7-day)
    expect(sendMailMock).toHaveBeenCalled();
    // Metadata should have been updated
    expect(fastify._setMock).toHaveBeenCalled();
  });

  it('deduplication: does not send alert when threshold already in cert_alerts_sent', async () => {
    // TODO: implement
    const { checkCertificates } = await import('./cert-alert.service.js');

    // Cert expiring in 25 days — 30-day threshold already fired
    const expiresAt = new Date(Date.now() + 25 * 24 * 60 * 60 * 1000).toISOString();
    const sendMailMock = vi.fn().mockResolvedValue({ messageId: 'msg-2' });

    const fastify = await makeFastify({
      dbRows: [
        {
          id: 'cred-1',
          tenantId: 'tenant-1',
          tenantName: 'School A',
          metadata: {
            passTypeId: 'pass.com.example.student',
            expiresAt,
            cert_alerts_sent: [30], // 30-day already sent
          },
        },
      ],
      sendMailMock,
    });

    await checkCertificates(fastify as never);

    // 30-day threshold already fired → should NOT send for 30
    // 25 days > 7 → should NOT send for 7 either
    // So sendMail should only be called for 7-day since 25 > 7... wait, 25 > 7, so no 7-day alert.
    // Net: no emails should be sent
    expect(sendMailMock).not.toHaveBeenCalled();
  });

  it('catch-up: fires multiple thresholds in same run when server was down', async () => {
    // TODO: implement
    const { checkCertificates } = await import('./cert-alert.service.js');

    // Cert expiring in 5 days — 60, 30, and 7-day thresholds all unfired
    const expiresAt = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString();
    const sendMailMock = vi.fn().mockResolvedValue({ messageId: 'msg-3' });

    const fastify = await makeFastify({
      dbRows: [
        {
          id: 'cred-1',
          tenantId: 'tenant-1',
          tenantName: 'School A',
          metadata: {
            passTypeId: 'pass.com.example.student',
            expiresAt,
            cert_alerts_sent: [], // none fired
          },
        },
      ],
      sendMailMock,
    });

    await checkCertificates(fastify as never);

    // All three thresholds (60, 30, 7) should fire
    expect(sendMailMock).toHaveBeenCalledTimes(3);
  });

  it('fallback: calls log.warn when SMTP not configured, does not throw', async () => {
    // TODO: implement
    const { checkCertificates } = await import('./cert-alert.service.js');

    // Cert expiring in 5 days — all thresholds should fire via log.warn
    const expiresAt = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString();
    const sendMailMock = vi.fn();

    const fastify = await makeFastify({
      dbRows: [
        {
          id: 'cred-1',
          tenantId: 'tenant-1',
          tenantName: 'School A',
          metadata: {
            passTypeId: 'pass.com.example.student',
            expiresAt,
            cert_alerts_sent: [],
          },
        },
      ],
      smtpHost: undefined, // No SMTP configured
      sendMailMock,
    });

    // Should not throw even without SMTP
    await expect(checkCertificates(fastify as never)).resolves.toBeUndefined();

    // log.warn should be called for each threshold
    expect(fastify.log.warn).toHaveBeenCalled();
    // sendMail should NOT be called
    expect(sendMailMock).not.toHaveBeenCalled();
  });
});
