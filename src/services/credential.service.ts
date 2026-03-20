import { eq, and, lt } from 'drizzle-orm';
import { GoogleAuth } from 'google-auth-library';
import { tenantCredentials } from '../db/schema.js';
import { encryptToDb } from '../lib/encryption.js';
import { validateAppleP12 } from '../lib/validators/apple-certificate.js';
import { validateGoogleServiceAccount } from '../lib/validators/google-service-account.js';
import { NotFoundError, ValidationError } from '../lib/errors.js';
import type { Database } from '../plugins/database.js';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface AppleCredentialMeta {
  passTypeId: string;
  teamId: string;
  expiresAt: Date;
  commonName: string;
}

interface GoogleCredentialMeta {
  clientEmail: string;
  projectId: string;
}

interface ApnsCredentialMeta {
  keyId: string;
  teamId: string;
}

export interface CredentialResponse {
  id: string;
  platform: 'apple' | 'google' | 'apple-apns';
  status: 'active' | 'pending' | 'previous';
  metadata: AppleCredentialMeta | GoogleCredentialMeta | ApnsCredentialMeta;
  createdAt: Date;
  updatedAt: Date;
}

// ---------------------------------------------------------------------------
// Upload Apple credential
// ---------------------------------------------------------------------------

/**
 * Validate an Apple .p12 certificate, encrypt it, and store it for a tenant.
 *
 * If an active credential already exists for this tenant, the new credential
 * is stored as 'pending'. The operator must explicitly activate it, which will
 * promote the current active to 'previous'.
 */
export async function uploadAppleCredential(
  db: Database,
  tenantId: string,
  p12Buffer: Buffer,
  passphrase: string,
): Promise<CredentialResponse> {
  // Step 1: Validate the .p12 -- throws on any validation failure
  const certMeta = validateAppleP12(p12Buffer, passphrase);

  // Step 2: Encrypt the combined payload (p12 + passphrase) as one blob
  // The passphrase is needed later when signing passes, so we store it encrypted alongside the cert.
  const payload = JSON.stringify({
    p12: p12Buffer.toString('base64'),
    passphrase,
  });
  const encrypted = encryptToDb(Buffer.from(payload, 'utf8'));

  // Step 3: Determine status based on whether an active credential already exists
  const existingActive = await db
    .select({ id: tenantCredentials.id })
    .from(tenantCredentials)
    .where(
      and(
        eq(tenantCredentials.tenantId, tenantId),
        eq(tenantCredentials.platform, 'apple'),
        eq(tenantCredentials.status, 'active'),
      ),
    )
    .limit(1);

  const status: 'active' | 'pending' = existingActive.length > 0 ? 'pending' : 'active';

  // Step 4: Insert credential with encrypted data and unencrypted metadata
  const metadata: AppleCredentialMeta = {
    passTypeId: certMeta.passTypeId,
    teamId: certMeta.teamId,
    expiresAt: certMeta.expiresAt,
    commonName: certMeta.commonName,
  };

  const [credential] = await db
    .insert(tenantCredentials)
    .values({
      tenantId,
      platform: 'apple',
      status,
      encryptedData: encrypted.encryptedData,
      iv: encrypted.iv,
      authTag: encrypted.authTag,
      keyId: encrypted.keyId,
      metadata,
    })
    .returning();

  // Step 5: Return metadata only -- never encrypted data or raw credential
  return {
    id: credential.id,
    platform: 'apple',
    status: credential.status as 'active' | 'pending' | 'previous',
    metadata,
    createdAt: credential.createdAt,
    updatedAt: credential.updatedAt,
  };
}

// ---------------------------------------------------------------------------
// Upload Google credential
// ---------------------------------------------------------------------------

/**
 * Validate a Google service account JSON, perform a dry-run auth check,
 * encrypt the JSON, and store it for a tenant.
 *
 * Rotation logic is identical to Apple: if an active credential exists,
 * the new one is stored as 'pending'.
 */
export async function uploadGoogleCredential(
  db: Database,
  tenantId: string,
  jsonContent: string,
): Promise<CredentialResponse> {
  // Step 1: Validate the JSON structure -- throws on validation failure
  const credMeta = validateGoogleServiceAccount(jsonContent);

  // Step 2: Dry-run Google API auth check
  // Obtain an access token to verify the credentials are active and valid.
  try {
    const parsedKey = JSON.parse(jsonContent) as Record<string, unknown>;
    const auth = new GoogleAuth({
      credentials: parsedKey,
      scopes: ['https://www.googleapis.com/auth/cloud-platform'],
    });
    await auth.getAccessToken();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new ValidationError(
      'GOOGLE_AUTH_FAILED',
      `Google API authentication dry-run failed: ${message}. Verify the service account is active and has the Wallet API enabled.`,
    );
  }

  // Step 3: Encrypt the JSON credential blob
  const encrypted = encryptToDb(Buffer.from(jsonContent, 'utf8'));

  // Step 4: Determine status based on existing active credential
  const existingActive = await db
    .select({ id: tenantCredentials.id })
    .from(tenantCredentials)
    .where(
      and(
        eq(tenantCredentials.tenantId, tenantId),
        eq(tenantCredentials.platform, 'google'),
        eq(tenantCredentials.status, 'active'),
      ),
    )
    .limit(1);

  const status: 'active' | 'pending' = existingActive.length > 0 ? 'pending' : 'active';

  // Step 5: Insert credential
  const metadata: GoogleCredentialMeta = {
    clientEmail: credMeta.clientEmail,
    projectId: credMeta.projectId,
  };

  const [credential] = await db
    .insert(tenantCredentials)
    .values({
      tenantId,
      platform: 'google',
      status,
      encryptedData: encrypted.encryptedData,
      iv: encrypted.iv,
      authTag: encrypted.authTag,
      keyId: encrypted.keyId,
      metadata,
    })
    .returning();

  return {
    id: credential.id,
    platform: 'google',
    status: credential.status as 'active' | 'pending' | 'previous',
    metadata,
    createdAt: credential.createdAt,
    updatedAt: credential.updatedAt,
  };
}

// ---------------------------------------------------------------------------
// Get credential status
// ---------------------------------------------------------------------------

/**
 * Retrieve credential status for all platforms for a tenant.
 * Returns metadata only -- never encrypted data or raw credentials.
 */
export async function getCredentialStatus(
  db: Database,
  tenantId: string,
): Promise<{ apple: CredentialResponse[]; google: CredentialResponse[] }> {
  const rows = await db
    .select({
      id: tenantCredentials.id,
      platform: tenantCredentials.platform,
      status: tenantCredentials.status,
      metadata: tenantCredentials.metadata,
      createdAt: tenantCredentials.createdAt,
      updatedAt: tenantCredentials.updatedAt,
    })
    .from(tenantCredentials)
    .where(eq(tenantCredentials.tenantId, tenantId));

  const apple: CredentialResponse[] = [];
  const google: CredentialResponse[] = [];

  for (const row of rows) {
    const item: CredentialResponse = {
      id: row.id,
      platform: row.platform as 'apple' | 'google',
      status: row.status as 'active' | 'pending' | 'previous',
      metadata: row.metadata as AppleCredentialMeta | GoogleCredentialMeta,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };

    if (row.platform === 'apple') {
      apple.push(item);
    } else {
      google.push(item);
    }
  }

  return { apple, google };
}

// ---------------------------------------------------------------------------
// Activate pending credential
// ---------------------------------------------------------------------------

/**
 * Promote a pending credential to active.
 *
 * In a transaction:
 * 1. The current 'active' credential (same platform) is set to 'previous'
 * 2. The specified 'pending' credential is set to 'active'
 *
 * Throws NotFoundError if the credential does not exist or is not pending.
 */
export async function activatePendingCredential(
  db: Database,
  tenantId: string,
  credentialId: string,
): Promise<CredentialResponse> {
  // Find the pending credential
  const [pending] = await db
    .select()
    .from(tenantCredentials)
    .where(
      and(
        eq(tenantCredentials.id, credentialId),
        eq(tenantCredentials.tenantId, tenantId),
        eq(tenantCredentials.status, 'pending'),
      ),
    )
    .limit(1);

  if (!pending) {
    throw new NotFoundError(
      'CREDENTIAL_NOT_FOUND',
      'Pending credential not found. Only credentials in pending status can be activated.',
    );
  }

  const platform = pending.platform;
  const now = new Date();

  // Run activation in a transaction
  await db.transaction(async (tx) => {
    // Demote current active to previous
    await tx
      .update(tenantCredentials)
      .set({ status: 'previous', updatedAt: now })
      .where(
        and(
          eq(tenantCredentials.tenantId, tenantId),
          eq(tenantCredentials.platform, platform),
          eq(tenantCredentials.status, 'active'),
        ),
      );

    // Promote pending to active
    await tx
      .update(tenantCredentials)
      .set({ status: 'active', updatedAt: now })
      .where(eq(tenantCredentials.id, credentialId));
  });

  return {
    id: pending.id,
    platform: platform as 'apple' | 'google',
    status: 'active',
    metadata: pending.metadata as AppleCredentialMeta | GoogleCredentialMeta,
    createdAt: pending.createdAt,
    updatedAt: now,
  };
}

// ---------------------------------------------------------------------------
// Deactivate credential
// ---------------------------------------------------------------------------

/**
 * Deactivate an active or pending credential by setting its status to 'previous'.
 * No error is thrown if the credential does not exist (idempotent).
 */
export async function deactivateCredential(
  db: Database,
  tenantId: string,
  credentialId: string,
): Promise<CredentialResponse> {
  const [updated] = await db
    .update(tenantCredentials)
    .set({ status: 'previous' })
    .where(
      and(
        eq(tenantCredentials.id, credentialId),
        eq(tenantCredentials.tenantId, tenantId),
      ),
    )
    .returning({
      id: tenantCredentials.id,
      platform: tenantCredentials.platform,
      status: tenantCredentials.status,
      metadata: tenantCredentials.metadata,
      createdAt: tenantCredentials.createdAt,
      updatedAt: tenantCredentials.updatedAt,
    });

  return {
    id: updated.id,
    platform: updated.platform as CredentialResponse['platform'],
    status: updated.status as CredentialResponse['status'],
    metadata: updated.metadata as CredentialResponse['metadata'],
    createdAt: updated.createdAt,
    updatedAt: updated.updatedAt,
  };
}

// ---------------------------------------------------------------------------
// Upload APNs credential (p8 push key)
// ---------------------------------------------------------------------------

/**
 * Encrypt an APNs p8 push key and store it for a tenant.
 *
 * The p8 key is stored encrypted (base64 payload). keyId and teamId are stored
 * unencrypted in the metadata JSONB column for display purposes.
 *
 * Follows the same pending→activate flow as apple and google credentials:
 * the new credential is always stored as 'pending'. The operator must call
 * POST /v1/tenants/:tenantId/credentials/:credentialId/activate to go live.
 */
export async function uploadApnsCredential(
  db: Database,
  tenantId: string,
  p8Buffer: Buffer,
  keyId: string,
  teamId: string,
): Promise<CredentialResponse> {
  // Encrypt the raw p8 bytes as base64 string (same pattern as apple p12)
  const payload = p8Buffer.toString('base64');
  const encrypted = encryptToDb(Buffer.from(payload, 'utf8'));

  // New apple-apns credential is always pending (operator activates explicitly)
  const metadata: ApnsCredentialMeta = { keyId, teamId };

  const [credential] = await db
    .insert(tenantCredentials)
    .values({
      tenantId,
      platform: 'apple-apns',
      status: 'pending',
      encryptedData: encrypted.encryptedData,
      iv: encrypted.iv,
      authTag: encrypted.authTag,
      keyId: encrypted.keyId,
      metadata,
    })
    .returning();

  // Return metadata only -- never encrypted data or raw key bytes
  return {
    id: credential.id,
    platform: 'apple-apns',
    status: 'pending',
    metadata,
    createdAt: credential.createdAt,
    updatedAt: credential.updatedAt,
  };
}

// ---------------------------------------------------------------------------
// Delete previous credentials (optional cleanup)
// ---------------------------------------------------------------------------

/**
 * Delete credentials in 'previous' status older than 7 days.
 * Safe to call from a cron job or manually after confirming the new active credential works.
 */
export async function deletePreviousCredentials(
  db: Database,
  tenantId: string,
): Promise<{ deleted: number }> {
  const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  const deleted = await db
    .delete(tenantCredentials)
    .where(
      and(
        eq(tenantCredentials.tenantId, tenantId),
        eq(tenantCredentials.status, 'previous'),
        lt(tenantCredentials.updatedAt, cutoff),
      ),
    )
    .returning({ id: tenantCredentials.id });

  return { deleted: deleted.length };
}
