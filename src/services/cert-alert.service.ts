import { createTransport } from 'nodemailer';
import type { Transporter } from 'nodemailer';
import { eq, and } from 'drizzle-orm';
import { tenantCredentials, tenants } from '../db/schema.js';
import type { FastifyInstance } from 'fastify';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface AppleCredentialMeta {
  passTypeId: string;
  teamId: string;
  expiresAt: Date; // CAUTION: serialized as ISO string after DB round-trip
  commonName: string;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const THRESHOLDS = [60, 30, 7] as const;

// ---------------------------------------------------------------------------
// Private helpers
// ---------------------------------------------------------------------------

function createTransporter(cfg: {
  host: string | undefined;
  port: string | undefined;
  user: string | undefined;
  pass: string | undefined;
}): Transporter | null {
  if (!cfg.host || !cfg.port || !cfg.user || !cfg.pass) {
    return null;
  }

  const port = parseInt(cfg.port, 10);

  return createTransport({
    host: cfg.host,
    port,
    secure: port === 465,
    auth: {
      user: cfg.user,
      pass: cfg.pass,
    },
  });
}

async function sendOrWarn(
  fastify: FastifyInstance,
  transporter: Transporter | null,
  opts: { to: string; subject: string; text: string },
): Promise<void> {
  if (transporter === null) {
    fastify.log.warn({ subject: opts.subject }, 'SMTP not configured — cert alert suppressed');
    return;
  }

  await transporter.sendMail({
    from: fastify.config.SMTP_FROM,
    ...opts,
  });
}

// ---------------------------------------------------------------------------
// Exported function
// ---------------------------------------------------------------------------

/**
 * Check all active Apple credentials across all tenants and send expiration
 * alerts when a threshold has not yet been fired.
 *
 * Called by the cron plugin (Plan 04). Does NOT use withTenant — it needs
 * cross-tenant access to all credentials.
 */
export async function checkCertificates(fastify: FastifyInstance): Promise<void> {
  const cfg = fastify.config;

  // Create transporter once per invocation
  const transporter = createTransporter({
    host: cfg.SMTP_HOST,
    port: cfg.SMTP_PORT,
    user: cfg.SMTP_USER,
    pass: cfg.SMTP_PASS,
  });

  const certAlertEmail = cfg.CERT_ALERT_EMAIL;

  // Query all active Apple credentials cross-tenant (admin query, no withTenant)
  const rows = await fastify.db
    .select({
      id: tenantCredentials.id,
      tenantId: tenantCredentials.tenantId,
      tenantName: tenants.name,
      metadata: tenantCredentials.metadata,
    })
    .from(tenantCredentials)
    .innerJoin(tenants, eq(tenantCredentials.tenantId, tenants.id))
    .where(
      and(
        eq(tenantCredentials.platform, 'apple'),
        eq(tenantCredentials.status, 'active'),
      ),
    );

  for (const row of rows) {
    const meta = row.metadata as AppleCredentialMeta & { cert_alerts_sent?: number[] };

    // Always construct Date from string — JSONB round-trip returns ISO string
    const expiresAt = new Date(meta.expiresAt);
    const daysRemaining = Math.ceil((expiresAt.getTime() - Date.now()) / (1000 * 60 * 60 * 24));

    // Local copy so subsequent threshold iterations in same run see updated state
    const alertsSent = meta.cert_alerts_sent ?? [];

    for (const threshold of THRESHOLDS) {
      if (daysRemaining <= threshold && !alertsSent.some((sent)=>sent<=threshold)) {
        const subject = `[WalletStudentID] Apple cert expiring in ${daysRemaining} days — ${meta.passTypeId} (${row.tenantName})`;
        const text = [
          `Tenant: ${row.tenantName}`,
          `Pass Type ID: ${meta.passTypeId}`,
          `Expires At: ${expiresAt.toISOString()}`,
          `Days Remaining: ${daysRemaining}`,
          `Threshold Triggered: ${threshold} days`,
        ].join('\n');

        await sendOrWarn(fastify, transporter, {
          to: certAlertEmail ?? '',
          subject,
          text,
        });

        // Update metadata in DB — always spread full meta to avoid data loss
        await fastify.db
          .update(tenantCredentials)
          .set({
            metadata: { ...meta, cert_alerts_sent: [...alertsSent, threshold] },
            updatedAt: new Date(),
          })
          .where(eq(tenantCredentials.id, row.id));

        // Update local copy so next threshold in this iteration sees updated state
        alertsSent.push(threshold);
      }
    }
  }
}
