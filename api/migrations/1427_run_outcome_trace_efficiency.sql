-- 1427 · A run's outcome row carries its own trace and efficiency report — the CORE-track mirror of
-- transactional-migrations/0041_run_outcome_trace_efficiency.sql (same convention as 1285 <-> 0028).
--
-- trace holds the run's bounded, numbers-only span list plus the counts the efficiency rules hold it to
-- (`@builderforce/learned-routing` runOutcomeTrace.ts, at most 4096 spans); efficiency holds the
-- deterministic report its settle computed over that trace (`@builderforce/run-delta` EfficiencyReport).
-- Every host delivers both on its ONE outcome path, so no host rebuilds them from its span rows.
--
-- Expand only, IF NOT EXISTS, nullable: a no-op wherever the column exists, old rows stay valid
-- (NULL = not measured).
ALTER TABLE run_model_outcomes ADD COLUMN IF NOT EXISTS trace JSONB;
ALTER TABLE run_model_outcomes ADD COLUMN IF NOT EXISTS efficiency JSONB;
