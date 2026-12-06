-- 0038 · plan-based history retention: autovacuum tuning for replay_recordings.
--
-- `retentionPurge` deletes recordings past the tenant's plan window (`historyRetentionDays`,
-- zero-cost-platform §3.3, HOST-G024) in addition to the per-site window. 0.05 reclaims pages
-- after each purge, the same tuning migrations/1385 gives the core history tables.
-- IF EXISTS: a fresh database that never created the table must not abort. Expand only.
ALTER TABLE IF EXISTS replay_recordings SET (autovacuum_vacuum_scale_factor = 0.05);
