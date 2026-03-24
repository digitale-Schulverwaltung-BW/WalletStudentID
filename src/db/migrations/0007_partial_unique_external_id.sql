-- Replace the absolute unique constraint with a partial one that only
-- enforces uniqueness for non-voided passes. This allows re-issuing a
-- pass for the same external_id after the previous one was voided.
DROP INDEX IF EXISTS idx_passes_tenant_external;
CREATE UNIQUE INDEX idx_passes_tenant_external ON passes (tenant_id, external_id) WHERE status != 'voided';
