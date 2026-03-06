import apn from '@parse/node-apn';
import { eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type * as schema from '../db/schema.js';
import { deviceRegistrations } from '../db/schema.js';

// ---------------------------------------------------------------------------
// ApnsService — per-tenant APNs Provider lifecycle and pass update pushes
// ---------------------------------------------------------------------------

/**
 * Manages a lazy-initialized map of APNs Providers keyed by tenantId.
 * Each provider uses token-based auth (p8 key) with production: true.
 *
 * CRITICAL: Apple Wallet pass update pushes ONLY work via the production APNs
 * endpoint. The sandbox endpoint does not deliver wallet pass notifications.
 */
export class ApnsService {
  private providers = new Map<string, apn.Provider>();

  /**
   * Return a cached APNs Provider for the tenant, creating it on first call.
   * Subsequent calls with the same tenantId return the cached provider.
   */
  getProvider(
    tenantId: string,
    p8Key: Buffer,
    keyId: string,
    teamId: string,
  ): apn.Provider {
    const cached = this.providers.get(tenantId);
    if (cached) return cached;

    const provider = new apn.Provider({
      token: { key: p8Key, keyId, teamId },
      production: true, // CRITICAL: wallet pass pushes ONLY work via production APNs
    });

    this.providers.set(tenantId, provider);
    return provider;
  }

  /**
   * Send a wallet pass update notification to a single device.
   * Wallet passes require an empty payload -- only the topic (passTypeIdentifier) matters.
   *
   * @returns success: true if APNs accepted; shouldDeregister: true if token is invalid/stale
   */
  async sendPassUpdate(
    provider: apn.Provider,
    pushToken: string,
    passTypeIdentifier: string,
  ): Promise<{ success: boolean; shouldDeregister: boolean }> {
    const note = new apn.Notification();
    note.topic = passTypeIdentifier; // pass type ID as topic for token-based auth
    note.rawPayload = {};            // wallet passes require empty payload

    const result = await provider.send(note, pushToken);

    const failed = result.failed?.[0];
    const shouldDeregister =
      failed?.response?.reason === 'BadDeviceToken' ||
      failed?.response?.reason === 'Unregistered';

    return { success: (result.sent?.length ?? 0) > 0, shouldDeregister };
  }

  /**
   * Send pass update notifications to all registered devices for a pass.
   * Automatically deregisters devices that return BadDeviceToken or Unregistered.
   */
  async sendPassUpdatesToAllDevices(
    db: NodePgDatabase<typeof schema>,
    passId: string,
    tenantId: string,
    p8Key: Buffer,
    keyId: string,
    teamId: string,
  ): Promise<void> {
    const registrations = await db
      .select()
      .from(deviceRegistrations)
      .where(eq(deviceRegistrations.passId, passId));

    if (registrations.length === 0) return;

    const provider = this.getProvider(tenantId, p8Key, keyId, teamId);

    const deregisterIds: string[] = [];

    await Promise.allSettled(
      registrations.map(async (reg) => {
        const { shouldDeregister } = await this.sendPassUpdate(
          provider,
          reg.pushToken,
          reg.passTypeIdentifier,
        );
        if (shouldDeregister) {
          deregisterIds.push(reg.id);
        }
      }),
    );

    // Remove stale registrations (BadDeviceToken / Unregistered)
    for (const id of deregisterIds) {
      await db
        .delete(deviceRegistrations)
        .where(eq(deviceRegistrations.id, id));
    }
  }

  /**
   * Shut down all active APNs providers and clear the provider cache.
   * Call this during graceful shutdown to drain pending APNs connections.
   */
  async shutdown(): Promise<void> {
    for (const provider of this.providers.values()) {
      provider.shutdown();
    }
    this.providers.clear();
  }
}

// Singleton instance for Phase 5 integration
export const apnsService = new ApnsService();
