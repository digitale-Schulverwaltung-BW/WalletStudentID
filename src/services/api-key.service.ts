import { createHash } from 'node:crypto';
import { hash as argon2Hash, verify as argon2Verify } from '@node-rs/argon2';
import { customAlphabet } from 'nanoid';
import { eq, and, desc } from 'drizzle-orm';
import { apiKeys, tenants } from '../db/schema.js';
import { NotFoundError, ForbiddenError } from '../lib/errors.js';
import type { Database } from '../plugins/database.js';

// ---------------------------------------------------------------------------
// Key generation
// ---------------------------------------------------------------------------

const nanoid = customAlphabet('abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789', 32);

/**
 * Generate a raw API key with the wsi_live_ prefix.
 * Format: wsi_live_{32 alphanumeric chars}
 */
export function generateApiKey(): string {
  return `wsi_live_${nanoid()}`;
}

// ---------------------------------------------------------------------------
// LRU cache for tenant resolution
// ---------------------------------------------------------------------------

interface CacheEntry {
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  verifiedAt: number; // epoch ms
}

const CACHE_TTL_MS = 60 * 1000; // 60 seconds
const CACHE_MAX_ENTRIES = 1000;

// Map preserves insertion order -- we use this for LRU eviction
const tenantCache = new Map<string, CacheEntry>();

function getCacheEntry(lookupHash: string): CacheEntry | null {
  const entry = tenantCache.get(lookupHash);
  if (!entry) return null;

  const age = Date.now() - entry.verifiedAt;
  if (age > CACHE_TTL_MS) {
    tenantCache.delete(lookupHash);
    return null;
  }

  // Refresh entry position (LRU: move to end)
  tenantCache.delete(lookupHash);
  tenantCache.set(lookupHash, entry);
  return entry;
}

function setCacheEntry(lookupHash: string, entry: CacheEntry): void {
  // Evict oldest entry if at capacity
  if (tenantCache.size >= CACHE_MAX_ENTRIES) {
    const oldestKey = tenantCache.keys().next().value;
    if (oldestKey !== undefined) {
      tenantCache.delete(oldestKey);
    }
  }
  tenantCache.set(lookupHash, entry);
}

/**
 * Clear one or all cache entries.
 * Pass a lookupHash for targeted invalidation (e.g., on key revocation).
 * Pass no argument to flush the entire cache.
 */
export function clearTenantCache(lookupHash?: string): void {
  if (lookupHash !== undefined) {
    tenantCache.delete(lookupHash);
  } else {
    tenantCache.clear();
  }
}

// ---------------------------------------------------------------------------
// Service functions
// ---------------------------------------------------------------------------

export interface CreateApiKeyResult {
  id: string;
  tenantId: string;
  name: string;
  keyPrefix: string;
  keyLast4: string;
  rawKey: string;
  createdAt: Date;
}

/**
 * Create and store a new API key for a tenant.
 *
 * The raw key is returned ONLY in this call and is never retrievable again.
 * Two hashes are stored:
 *   - lookupHash (SHA-256): for O(1) indexed DB lookup
 *   - keyHash (Argon2): for secure verification
 */
export async function createApiKey(
  db: Database,
  tenantId: string,
  name: string,
): Promise<CreateApiKeyResult> {
  const rawKey = generateApiKey();
  const keyPrefix = rawKey.slice(0, 12); // e.g. "wsi_live_abc"
  const keyLast4 = rawKey.slice(-4);

  const lookupHash = createHash('sha256').update(rawKey).digest('hex');
  const keyHash = await argon2Hash(rawKey);

  const [row] = await db
    .insert(apiKeys)
    .values({
      tenantId,
      name,
      keyPrefix,
      keyLast4,
      lookupHash,
      keyHash,
      status: 'active',
    })
    .returning({
      id: apiKeys.id,
      tenantId: apiKeys.tenantId,
      name: apiKeys.name,
      keyPrefix: apiKeys.keyPrefix,
      keyLast4: apiKeys.keyLast4,
      createdAt: apiKeys.createdAt,
    });

  return {
    id: row.id,
    tenantId: row.tenantId,
    name: row.name,
    keyPrefix: row.keyPrefix,
    keyLast4: row.keyLast4,
    rawKey, // shown exactly once -- caller must relay this to the operator
    createdAt: row.createdAt,
  };
}

export interface TenantIdentity {
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
}

/**
 * Resolve a tenant from a raw API key.
 *
 * Resolution steps:
 *   1. SHA-256 lookup hash -> O(1) indexed DB query
 *   2. Check LRU cache first; skip DB+Argon2 if TTL valid
 *   3. Verify Argon2 hash
 *   4. Check tenant status
 *
 * Security contract:
 *   - Returns null for not-found, revoked, and Argon2-mismatch (same response, no disclosure)
 *   - Throws ForbiddenError only when the key is valid but the tenant is inactive
 */
export async function verifyApiKey(
  db: Database,
  rawKey: string,
): Promise<TenantIdentity | null> {
  const lookupHash = createHash('sha256').update(rawKey).digest('hex');

  // Check LRU cache -- skip DB+Argon2 on cache hit within TTL
  const cached = getCacheEntry(lookupHash);
  if (cached) {
    return {
      tenantId: cached.tenantId,
      tenantName: cached.tenantName,
      tenantSlug: cached.tenantSlug,
    };
  }

  // Query api_keys joined with tenants to get tenant status in one round-trip
  const rows = await db
    .select({
      keyId: apiKeys.id,
      keyHash: apiKeys.keyHash,
      keyStatus: apiKeys.status,
      tenantId: tenants.id,
      tenantName: tenants.name,
      tenantSlug: tenants.slug,
      tenantStatus: tenants.status,
    })
    .from(apiKeys)
    .innerJoin(tenants, eq(apiKeys.tenantId, tenants.id))
    .where(eq(apiKeys.lookupHash, lookupHash))
    .limit(1);

  const row = rows[0];

  // No key found
  if (!row) return null;

  // Key is revoked -- return null (same as not found, no existence disclosure)
  if (row.keyStatus === 'revoked') return null;

  // Verify the Argon2 hash -- expensive but necessary for security
  let verified: boolean;
  try {
    verified = await argon2Verify(row.keyHash, rawKey);
  } catch {
    verified = false;
  }

  if (!verified) return null;

  // Key is valid; check tenant status
  if (row.tenantStatus === 'inactive') {
    throw new ForbiddenError('TENANT_INACTIVE', 'Tenant is inactive');
  }

  const identity: TenantIdentity = {
    tenantId: row.tenantId,
    tenantName: row.tenantName,
    tenantSlug: row.tenantSlug,
  };

  // Cache the resolved identity (fire-and-set)
  setCacheEntry(lookupHash, {
    ...identity,
    verifiedAt: Date.now(),
  });

  // Update lastUsedAt asynchronously -- do not block the response
  void db
    .update(apiKeys)
    .set({ lastUsedAt: new Date() })
    .where(eq(apiKeys.id, row.keyId))
    .catch(() => {
      // Best-effort; non-critical
    });

  return identity;
}

export interface RevokedApiKey {
  id: string;
  keyPrefix: string;
  revokedAt: Date;
}

/**
 * Revoke an API key.
 * Clears the LRU cache entry so the next request will do a fresh DB check.
 * Throws NotFoundError if the key does not belong to the specified tenant.
 */
export async function revokeApiKey(
  db: Database,
  tenantId: string,
  keyId: string,
): Promise<RevokedApiKey> {
  const now = new Date();

  const updated = await db
    .update(apiKeys)
    .set({ status: 'revoked', revokedAt: now })
    .where(and(eq(apiKeys.id, keyId), eq(apiKeys.tenantId, tenantId)))
    .returning({
      id: apiKeys.id,
      keyPrefix: apiKeys.keyPrefix,
      lookupHash: apiKeys.lookupHash,
      revokedAt: apiKeys.revokedAt,
    });

  if (updated.length === 0) {
    throw new NotFoundError('API_KEY_NOT_FOUND', 'API key not found');
  }

  const revoked = updated[0];

  // Invalidate cache entry for this key
  clearTenantCache(revoked.lookupHash);

  return {
    id: revoked.id,
    keyPrefix: revoked.keyPrefix,
    revokedAt: revoked.revokedAt ?? now,
  };
}

export interface ApiKeyListItem {
  id: string;
  name: string;
  keyPrefix: string;
  keyLast4: string;
  status: 'active' | 'revoked';
  lastUsedAt: Date | null;
  createdAt: Date;
  revokedAt: Date | null;
}

/**
 * List all API keys for a tenant.
 * Never returns lookupHash or keyHash -- only safe metadata.
 */
export async function listApiKeys(
  db: Database,
  tenantId: string,
): Promise<ApiKeyListItem[]> {
  const rows = await db
    .select({
      id: apiKeys.id,
      name: apiKeys.name,
      keyPrefix: apiKeys.keyPrefix,
      keyLast4: apiKeys.keyLast4,
      status: apiKeys.status,
      lastUsedAt: apiKeys.lastUsedAt,
      createdAt: apiKeys.createdAt,
      revokedAt: apiKeys.revokedAt,
    })
    .from(apiKeys)
    .where(eq(apiKeys.tenantId, tenantId))
    .orderBy(desc(apiKeys.createdAt));

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    keyPrefix: row.keyPrefix,
    keyLast4: row.keyLast4,
    status: row.status as 'active' | 'revoked',
    lastUsedAt: row.lastUsedAt,
    createdAt: row.createdAt,
    revokedAt: row.revokedAt,
  }));
}
