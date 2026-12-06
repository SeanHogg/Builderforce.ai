-- 1384 · tenant_storage_usage — core-track mirror of transactional-migrations/0037.
-- The operational endpoint owns the live table; this copy exists so a single-database
-- environment (local, tests), where the operational handle IS the core handle, has it too.
-- See 0037 for the reasoning. Expand only: a new table, nothing existing is altered.

CREATE TABLE IF NOT EXISTS tenant_storage_usage (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id integer NOT NULL,
  bytes bigint NOT NULL,
  measured_at timestamptz NOT NULL DEFAULT now(),
  notified_80_at timestamptz,
  notified_100_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_tenant_storage_usage_tenant_measured ON tenant_storage_usage (tenant_id, measured_at DESC);
CREATE INDEX IF NOT EXISTS idx_tenant_storage_usage_measured ON tenant_storage_usage (measured_at);

ALTER TABLE tenant_storage_usage SET (autovacuum_vacuum_scale_factor = 0.02, autovacuum_vacuum_threshold = 1000,
                                      autovacuum_analyze_scale_factor = 0.02, autovacuum_analyze_threshold = 1000);
