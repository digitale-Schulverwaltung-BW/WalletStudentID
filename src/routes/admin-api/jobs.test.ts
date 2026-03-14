import { describe, it, expect, vi, beforeEach } from 'vitest';

// ---------------------------------------------------------------------------
// JOBS-01: List bulk jobs (platform admin only)
// ---------------------------------------------------------------------------

vi.mock('../../db/schema.js', () => ({
  bulkJobs: {},
  tenants: {},
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe('GET /admin/api/jobs', () => {
  it('JOBS-01: returns last 50 jobs newest first, includes tenantName', () => {
    expect(true).toBe(false); // TODO: implement
  });

  it('JOBS-01: returns 403 for tenant_admin role', () => {
    expect(true).toBe(false); // TODO: implement
  });
});
