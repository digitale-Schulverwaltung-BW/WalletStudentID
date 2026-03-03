CREATE TABLE "themes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE cascade,
	"name" text NOT NULL,
	"description" text,
	"config" jsonb NOT NULL,
	"is_default" boolean NOT NULL DEFAULT false,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "idx_themes_tenant" ON "themes" USING btree ("tenant_id") WHERE status = 'active';
--> statement-breakpoint
CREATE UNIQUE INDEX "idx_themes_tenant_default"
  ON "themes" ("tenant_id")
  WHERE is_default = true AND status = 'active';
--> statement-breakpoint

-- ============================================================
-- Row-Level Security: tenant isolation
-- ============================================================

-- RLS on themes
ALTER TABLE themes ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON themes
  FOR ALL USING (tenant_id = NULLIF(current_setting('app.tenant_id', TRUE), '')::uuid);

GRANT SELECT, INSERT, UPDATE, DELETE ON "themes" TO app_user;
