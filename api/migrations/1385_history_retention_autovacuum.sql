-- 1385 · plan-based history retention: autovacuum tuning for the purged tenant-history tables.
--
-- `retentionPurge` now deletes `brain_chat_messages` and `creation_session_events` past the
-- tenant's plan window (`historyRetentionDays`, zero-cost-platform §3.3, HOST-G024), in bounded
-- batches. The default 0.2 scale factor would let a large relation hold a fifth of its rows as
-- dead tuples before autovacuum looked at it; 0.05 reclaims pages after each nightly purge, the
-- same tuning 1250 gives the other bounded-retention relations. IF EXISTS: a fresh database
-- that never created a table must not abort. Expand only: storage parameters, no data change.
ALTER TABLE IF EXISTS brain_chat_messages SET (autovacuum_vacuum_scale_factor = 0.05);
ALTER TABLE IF EXISTS creation_session_events SET (autovacuum_vacuum_scale_factor = 0.05);
