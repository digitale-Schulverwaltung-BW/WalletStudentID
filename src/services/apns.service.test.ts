import { describe, it, expect, vi, beforeEach } from 'vitest';

// ---------------------------------------------------------------------------
// Hoist mock factories so they are available at module evaluation time
// ---------------------------------------------------------------------------

const { mockSend, mockShutdown, MockProvider, MockNotification, providerInstances, noteInstances } = vi.hoisted(() => {
  const mockSend = vi.fn();
  const mockShutdown = vi.fn();
  const providerInstances: Array<{ _opts: unknown; send: ReturnType<typeof vi.fn>; shutdown: ReturnType<typeof vi.fn> }> = [];
  const noteInstances: Array<{ topic: string; rawPayload: object }> = [];

  // Must use actual classes to support `new apn.Provider(...)` in the implementation
  class MockProviderClass {
    _opts: unknown;
    send: ReturnType<typeof vi.fn>;
    shutdown: ReturnType<typeof vi.fn>;
    constructor(opts: unknown) {
      this._opts = opts;
      this.send = mockSend;
      this.shutdown = mockShutdown;
      providerInstances.push(this);
    }
  }

  class MockNotificationClass {
    topic = '';
    rawPayload: object = {};
    constructor() {
      noteInstances.push(this);
    }
  }

  // Spy wrappers that track call count — extend the class so instanceof works
  const MockProvider = vi.fn(function(this: unknown, opts: unknown) {
    return new MockProviderClass(opts);
  });

  const MockNotification = vi.fn(function(this: unknown) {
    return new MockNotificationClass();
  });

  return { mockSend, mockShutdown, MockProvider, MockNotification, providerInstances, noteInstances };
});

vi.mock('@parse/node-apn', () => ({
  default: {
    Provider: MockProvider,
    Notification: MockNotification,
  },
}));

import { ApnsService } from './apns.service.js';

// ---------------------------------------------------------------------------
// DB mock helpers
// ---------------------------------------------------------------------------

function buildMockDb(opts: {
  registrations: Array<{ id: string; pushToken: string; passTypeIdentifier: string }>;
}) {
  const deleteFn = vi.fn().mockReturnValue({
    where: vi.fn().mockResolvedValue([]),
  });

  const mockDb = {
    select: vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue(opts.registrations),
      }),
    }),
    delete: deleteFn,
  };

  return { mockDb, deleteFn };
}

// ---------------------------------------------------------------------------
// ACALL-06: ApnsService behavioral tests
// ---------------------------------------------------------------------------

describe('ApnsService.getProvider — ACALL-06 (production: true)', () => {
  beforeEach(() => {
    MockProvider.mockClear();
  });

  it('creates a Provider with production: true', () => {
    const service = new ApnsService();
    const p8Key = Buffer.from('fake-p8-key');
    service.getProvider('tenant-1', p8Key, 'KEYID12345', 'TEAMID1234');

    expect(MockProvider).toHaveBeenCalledOnce();
    const providerOpts = MockProvider.mock.calls[0][0] as {
      production: boolean;
      token: { key: Buffer; keyId: string; teamId: string };
    };
    expect(providerOpts.production).toBe(true);
  });

  it('never uses sandbox (production must always be true)', () => {
    const service = new ApnsService();
    service.getProvider('tenant-2', Buffer.from('key'), 'KEYID12345', 'TEAMID1234');
    const providerOpts = MockProvider.mock.calls[0][0] as { production: boolean };
    expect(providerOpts.production).not.toBe(false);
    expect(providerOpts.production).not.toBeUndefined();
  });

  it('caches the provider for the same tenantId', () => {
    const service = new ApnsService();
    const p8Key = Buffer.from('fake-p8-key');
    const p1 = service.getProvider('tenant-cache', p8Key, 'KID', 'TID');
    const p2 = service.getProvider('tenant-cache', p8Key, 'KID', 'TID');
    expect(p1).toBe(p2);
    expect(MockProvider).toHaveBeenCalledOnce();
  });

  it('creates separate providers for different tenantIds', () => {
    const service = new ApnsService();
    const p8Key = Buffer.from('fake-p8-key');
    const p1 = service.getProvider('tenant-A', p8Key, 'KID', 'TID');
    const p2 = service.getProvider('tenant-B', p8Key, 'KID', 'TID');
    expect(p1).not.toBe(p2);
    expect(MockProvider).toHaveBeenCalledTimes(2);
  });
});

describe('ApnsService.sendPassUpdate — ACALL-06 (success/failure detection)', () => {
  beforeEach(() => {
    mockSend.mockReset();
    MockProvider.mockClear();
    MockNotification.mockClear();
  });

  it('returns success: true when APNs accepts the notification', async () => {
    mockSend.mockResolvedValue({ sent: ['fake-device-token'], failed: [] });
    const service = new ApnsService();
    const provider = service.getProvider('t1', Buffer.from('k'), 'KID', 'TID');
    const result = await service.sendPassUpdate(provider, 'token', 'pass.com.test');
    expect(result.success).toBe(true);
    expect(result.shouldDeregister).toBe(false);
  });

  it('returns shouldDeregister: true when APNs responds with BadDeviceToken', async () => {
    mockSend.mockResolvedValue({
      sent: [],
      failed: [{ device: 'bad-token', response: { reason: 'BadDeviceToken' } }],
    });
    const service = new ApnsService();
    const provider = service.getProvider('t2', Buffer.from('k'), 'KID', 'TID');
    const result = await service.sendPassUpdate(provider, 'bad-token', 'pass.com.test');
    expect(result.shouldDeregister).toBe(true);
    expect(result.success).toBe(false);
  });

  it('returns shouldDeregister: true when APNs responds with Unregistered', async () => {
    mockSend.mockResolvedValue({
      sent: [],
      failed: [{ device: 'old-token', response: { reason: 'Unregistered' } }],
    });
    const service = new ApnsService();
    const provider = service.getProvider('t3', Buffer.from('k'), 'KID', 'TID');
    const result = await service.sendPassUpdate(provider, 'old-token', 'pass.com.test');
    expect(result.shouldDeregister).toBe(true);
  });

  it('returns shouldDeregister: false for transient errors (e.g. IdleTimeout)', async () => {
    mockSend.mockResolvedValue({
      sent: [],
      failed: [{ device: 'token', response: { reason: 'IdleTimeout' } }],
    });
    const service = new ApnsService();
    const provider = service.getProvider('t4', Buffer.from('k'), 'KID', 'TID');
    const result = await service.sendPassUpdate(provider, 'token', 'pass.com.test');
    expect(result.shouldDeregister).toBe(false);
  });

  it('sends notification with empty rawPayload and passTypeIdentifier as topic', async () => {
    mockSend.mockResolvedValue({ sent: ['device'], failed: [] });
    const passTypeId = 'pass.com.example.student';
    const service = new ApnsService();
    const provider = service.getProvider('t5', Buffer.from('k'), 'KID', 'TID');
    await service.sendPassUpdate(provider, 'device-token', passTypeId);

    const noteInstance = MockNotification.mock.results[0]?.value as {
      topic: string;
      rawPayload: object;
    };
    expect(noteInstance.topic).toBe(passTypeId);
    expect(noteInstance.rawPayload).toEqual({});
  });
});

describe('ApnsService.sendPassUpdatesToAllDevices — ACALL-06 (auto-deregister)', () => {
  beforeEach(() => {
    mockSend.mockReset();
    MockProvider.mockClear();
  });

  it('does nothing when no devices are registered for the pass', async () => {
    mockSend.mockResolvedValue({ sent: [], failed: [] });
    const { mockDb, deleteFn } = buildMockDb({ registrations: [] });
    const service = new ApnsService();
    await service.sendPassUpdatesToAllDevices(
      mockDb as never,
      'pass-id',
      'tenant-id',
      Buffer.from('k'),
      'KID',
      'TID',
    );
    expect(mockSend).not.toHaveBeenCalled();
    expect(deleteFn).not.toHaveBeenCalled();
  });

  it('sends notifications to all registered devices', async () => {
    mockSend.mockResolvedValue({ sent: ['device'], failed: [] });
    const { mockDb } = buildMockDb({
      registrations: [
        { id: 'reg-1', pushToken: 'token-A', passTypeIdentifier: 'pass.com.test' },
        { id: 'reg-2', pushToken: 'token-B', passTypeIdentifier: 'pass.com.test' },
      ],
    });
    const service = new ApnsService();
    await service.sendPassUpdatesToAllDevices(
      mockDb as never,
      'pass-id',
      'tenant-id',
      Buffer.from('k'),
      'KID',
      'TID',
    );
    expect(mockSend).toHaveBeenCalledTimes(2);
  });

  it('auto-deregisters devices that return BadDeviceToken', async () => {
    mockSend
      .mockResolvedValueOnce({ sent: ['good'], failed: [] })
      .mockResolvedValueOnce({
        sent: [],
        failed: [{ device: 'bad', response: { reason: 'BadDeviceToken' } }],
      });

    const { mockDb, deleteFn } = buildMockDb({
      registrations: [
        { id: 'reg-good', pushToken: 'good-token', passTypeIdentifier: 'pass.com.test' },
        { id: 'reg-bad', pushToken: 'bad-token', passTypeIdentifier: 'pass.com.test' },
      ],
    });

    const service = new ApnsService();
    await service.sendPassUpdatesToAllDevices(
      mockDb as never,
      'pass-id',
      'tenant-id',
      Buffer.from('k'),
      'KID',
      'TID',
    );
    // delete called once for the bad registration
    expect(deleteFn).toHaveBeenCalledOnce();
  });

  it('auto-deregisters devices that return Unregistered', async () => {
    mockSend.mockResolvedValue({
      sent: [],
      failed: [{ device: 'stale', response: { reason: 'Unregistered' } }],
    });

    const { mockDb, deleteFn } = buildMockDb({
      registrations: [
        { id: 'reg-stale', pushToken: 'stale-token', passTypeIdentifier: 'pass.com.test' },
      ],
    });

    const service = new ApnsService();
    await service.sendPassUpdatesToAllDevices(
      mockDb as never,
      'pass-id',
      'tenant-id',
      Buffer.from('k'),
      'KID',
      'TID',
    );
    expect(deleteFn).toHaveBeenCalledOnce();
  });

  it('does not deregister devices with transient send errors', async () => {
    mockSend.mockResolvedValue({
      sent: [],
      failed: [{ device: 'token', response: { reason: 'ServiceUnavailable' } }],
    });

    const { mockDb, deleteFn } = buildMockDb({
      registrations: [
        { id: 'reg-1', pushToken: 'token', passTypeIdentifier: 'pass.com.test' },
      ],
    });

    const service = new ApnsService();
    await service.sendPassUpdatesToAllDevices(
      mockDb as never,
      'pass-id',
      'tenant-id',
      Buffer.from('k'),
      'KID',
      'TID',
    );
    expect(deleteFn).not.toHaveBeenCalled();
  });
});

describe('ApnsService.shutdown — clears all providers', () => {
  beforeEach(() => {
    mockShutdown.mockReset();
    MockProvider.mockClear();
  });

  it('calls shutdown on all providers and clears the cache', async () => {
    const service = new ApnsService();
    service.getProvider('tenant-A', Buffer.from('k'), 'KID', 'TID');
    service.getProvider('tenant-B', Buffer.from('k'), 'KID', 'TID');

    await service.shutdown();

    expect(mockShutdown).toHaveBeenCalledTimes(2);

    // After shutdown, a new provider should be created (cache cleared)
    service.getProvider('tenant-A', Buffer.from('k'), 'KID', 'TID');
    expect(MockProvider).toHaveBeenCalledTimes(3);
  });
});
