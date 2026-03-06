-- Phase 4: Device registration and Apple diagnostic log tables

CREATE TABLE IF NOT EXISTS device_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  device_library_identifier TEXT NOT NULL,
  push_token TEXT NOT NULL,
  pass_type_identifier TEXT NOT NULL,
  pass_id UUID NOT NULL REFERENCES passes(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Unique: one registration per device+pass combination (handles Apple retry idempotency)
CREATE UNIQUE INDEX IF NOT EXISTS idx_device_registrations_unique
  ON device_registrations(device_library_identifier, pass_id);

-- Lookup: all devices registered for a pass (for APNs push broadcast)
CREATE INDEX IF NOT EXISTS idx_device_registrations_pass
  ON device_registrations(pass_id);

-- Lookup: all passes for a device under a pass type (for GET changed-passes)
CREATE INDEX IF NOT EXISTS idx_device_registrations_device_type
  ON device_registrations(device_library_identifier, pass_type_identifier);

CREATE TABLE IF NOT EXISTS device_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  logs JSONB NOT NULL,
  ip TEXT,
  user_agent TEXT,
  auth_token TEXT,
  pass_id UUID,
  tenant_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for admin query filtering (by pass, tenant) and cleanup (by date)
CREATE INDEX IF NOT EXISTS idx_device_logs_pass ON device_logs(pass_id);
CREATE INDEX IF NOT EXISTS idx_device_logs_tenant ON device_logs(tenant_id);
CREATE INDEX IF NOT EXISTS idx_device_logs_created ON device_logs(created_at);
