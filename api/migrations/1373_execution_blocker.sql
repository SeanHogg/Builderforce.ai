-- AE-08: the typed blocker a FAILED run ended on (kind, reason, evidence, next action).
--
-- Written only by the terminal landing of a run that reported a blocker, already redacted by
-- `createRunBlocker` (@builderforce/run-guards); read back through GET /api/runtime/executions/:id.
-- Expand-only: one nullable column, no backfill (every earlier run has no typed blocker).
ALTER TABLE executions
  ADD COLUMN IF NOT EXISTS blocker jsonb;
