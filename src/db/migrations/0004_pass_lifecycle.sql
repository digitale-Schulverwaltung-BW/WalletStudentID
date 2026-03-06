-- Phase 5: Pass lifecycle status tracking
ALTER TABLE passes
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS voided_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS google_installed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS apple_downloaded_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS google_removed_at TIMESTAMPTZ;

-- Index for voided pass guard in latest-pass route
CREATE INDEX IF NOT EXISTS idx_passes_status ON passes(status) WHERE status != 'active';
