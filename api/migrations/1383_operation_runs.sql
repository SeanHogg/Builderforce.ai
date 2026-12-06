-- 1383 · operation_runs — core-track mirror of transactional-migrations/0036.
-- The operational endpoint owns the live table; this copy exists so a single-database
-- environment (local, tests), where the operational handle IS the core handle, has it too.
-- See 0036 for the reasoning. Expand only: a new table, nothing existing is altered.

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

CREATE INDEX IF NOT EXISTS idx_operation_runs_key_started ON operation_runs (key, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_operation_runs_started ON operation_runs (started_at);
