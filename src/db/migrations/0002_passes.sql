-- Migration: 0002_passes.sql
-- Creates passes table with tenant isolation and idempotency index

CREATE TABLE IF NOT EXISTS passes (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  theme_id        UUID NOT NULL REFERENCES themes(id),
  external_id     TEXT NOT NULL,
  student_data    JSONB NOT NULL,
  apple_status    TEXT NOT NULL DEFAULT 'pending',
  google_status   TEXT NOT NULL DEFAULT 'pending',
  apple_error     JSONB,
  google_error    JSONB,
  google_object_id TEXT,
  links_expire_at TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Idempotency: one pass per external_id per tenant
CREATE UNIQUE INDEX idx_passes_tenant_external ON passes (tenant_id, external_id);

-- Active pass lookup by tenant (for status queries)
CREATE INDEX idx_passes_tenant ON passes (tenant_id)
  WHERE apple_status = 'success' OR google_status = 'success';

-- Row-Level Security (same pattern as themes table)
ALTER TABLE passes ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON passes
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', TRUE), '')::uuid);

GRANT SELECT, INSERT, UPDATE, DELETE ON passes TO app_user;
