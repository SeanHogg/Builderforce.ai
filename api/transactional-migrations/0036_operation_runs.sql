-- 0036 · operation_runs — the last-run record of every Operations page job
-- (docs/specs/zero-cost-platform.md §3.1 and §4). The core-track mirror is migrations/1383.
--
-- WHY. Nothing runs on a clock any more: an operator (or an event/lazy trigger) runs each
-- operation, and the page shows when it last ran, who ran it, how it ended and for how
-- long. One row per run, inserted when the run starts and closed when it ends; a row left
-- with a NULL finished_at is a run that never reported back.
--
-- References to core entities (the acting user) are plain ids: this endpoint cannot enforce
-- a key across Neon projects, same as tool_intents (0034). Retention is 90 days, registered
-- in SWEPT_TABLES, so the autovacuum tuning below is part of this migration.
--
-- Expand only: a new table, nothing existing is altered.

CREATE TABLE IF NOT EXISTS operation_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key varchar(64) NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  ok boolean,
  summary text,
  actor_user_id varchar(64),
  trigger varchar(16) NOT NULL DEFAULT 'manual'
);

-- The page's read model: the newest run per operation, and the retention sweep by age.
CREATE INDEX IF NOT EXISTS idx_operation_runs_key_started ON operation_runs (key, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_operation_runs_started ON operation_runs (started_at);

ALTER TABLE operation_runs SET (autovacuum_vacuum_scale_factor = 0.02, autovacuum_vacuum_threshold = 1000,
                                autovacuum_analyze_scale_factor = 0.02, autovacuum_analyze_threshold = 1000);
