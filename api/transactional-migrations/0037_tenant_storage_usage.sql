-- 0037 · tenant_storage_usage — the per-tenant stored-data measurement
-- (docs/specs/zero-cost-platform.md §3.3). The core-track mirror is migrations/1384.
--
-- WHY. Free and paid plans carry a stored-data allowance (`dataStorageBytesPerSeat` x seats).
-- The `tenant-storage-usage` operation sums `pg_column_size` per tenant over the registry in
-- application/storage/tenantStorageRegistry.ts, adds the tenant's R2 artifact bytes, and
-- appends one row here. `assertTenantStorageAvailable` reads the newest row (cached) against
-- the cap, and the 80% / 100% owner emails stamp the notify columns so each threshold mails
-- once a month (a new measurement carries them forward within the same UTC month).
--
-- One row per tenant per measurement, append-only. The tenant is a plain id: this endpoint
-- cannot enforce a key across Neon projects, same as operation_runs (0036). Retention is 90
-- days, registered in SWEPT_TABLES, so the autovacuum tuning below is part of this migration.
--
-- Expand only: a new table, nothing existing is altered.

CREATE TABLE IF NOT EXISTS tenant_storage_usage (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id integer NOT NULL,
  bytes bigint NOT NULL,
  measured_at timestamptz NOT NULL DEFAULT now(),
  notified_80_at timestamptz,
  notified_100_at timestamptz
);

-- The read model: the newest measurement per tenant; and the retention sweep by age.
CREATE INDEX IF NOT EXISTS idx_tenant_storage_usage_tenant_measured ON tenant_storage_usage (tenant_id, measured_at DESC);
CREATE INDEX IF NOT EXISTS idx_tenant_storage_usage_measured ON tenant_storage_usage (measured_at);

ALTER TABLE tenant_storage_usage SET (autovacuum_vacuum_scale_factor = 0.02, autovacuum_vacuum_threshold = 1000,
                                      autovacuum_analyze_scale_factor = 0.02, autovacuum_analyze_threshold = 1000);
