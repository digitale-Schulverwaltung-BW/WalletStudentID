-- Phase 6: Bulk job tracking with tenant isolation
CREATE TABLE IF NOT EXISTS bulk_jobs (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  operation    TEXT NOT NULL,   -- 'create' | 'update' | 'delete'
  status       TEXT NOT NULL DEFAULT 'queued', -- 'queued' | 'processing' | 'completed'
  items        JSONB NOT NULL DEFAULT '[]'::jsonb,
  total        INTEGER NOT NULL DEFAULT 0,
  succeeded    INTEGER NOT NULL DEFAULT 0,
  failed       INTEGER NOT NULL DEFAULT 0,
  pending      INTEGER NOT NULL DEFAULT 0,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bulk_jobs_tenant ON bulk_jobs (tenant_id, created_at DESC);

ALTER TABLE bulk_jobs ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON bulk_jobs
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', TRUE), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', TRUE), '')::uuid);

GRANT SELECT, INSERT, UPDATE, DELETE ON bulk_jobs TO app_user;
