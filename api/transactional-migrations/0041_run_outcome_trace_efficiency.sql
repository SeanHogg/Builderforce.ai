-- 0041 · A run's outcome row carries its own trace and efficiency report (run_model_outcomes.trace,
-- run_model_outcomes.efficiency). run_model_outcomes lives on THIS (operational) track; the primary track
-- carries the same additive columns in migrations/1427_run_outcome_trace_efficiency.sql so both copies agree.
-- trace = the run's bounded span list + counts (learned-routing runOutcomeTrace.ts); efficiency = the
-- run-delta EfficiencyReport its settle computed over it.
-- Additive + nullable: rows written before this stay valid (NULL = not measured).
ALTER TABLE run_model_outcomes ADD COLUMN IF NOT EXISTS trace JSONB;
ALTER TABLE run_model_outcomes ADD COLUMN IF NOT EXISTS efficiency JSONB;
