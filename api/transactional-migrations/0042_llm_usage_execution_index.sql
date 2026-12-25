-- 0042 · llm_usage_log by execution (operational mirror of core 0096's idx_llm_usage_execution).
--
-- Core 0096 indexed execution_id; the operational baseline (0001), which holds the live ledger, never did. Every read of
-- an execution's usage (the training dataset's labelled traces, a run's cost and model usage) therefore walked ALL of the
-- tenant's usage rows through idx_tx_llm_usage_tenant_time. Partial: only an agent run's calls name an execution, so a
-- web or SDK call writes nothing to this index.
--
-- The plan is asserted in application/dataset/trainingDataset.growth.pglite.test.ts.
SET LOCAL lock_timeout = '5s';

CREATE INDEX IF NOT EXISTS idx_tx_llm_usage_execution
  ON llm_usage_log (tenant_id, execution_id) WHERE execution_id IS NOT NULL;
