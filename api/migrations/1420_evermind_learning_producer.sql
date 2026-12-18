-- 1420 · MEM-07/08 — the Evermind learning review queue's producers (expand-only, idempotent).
--
-- Incident lessons and remediated execution failures (MEM-08) are queued into the same review queue as text learns
-- (`application/llm/evermindLearningQueue.ts`). Two things the queue needs from the schema:
--
--   1. `evermind_learning_runs.producer` — who proposed the run's candidate. A producer's run always "produces", so
--      without it the extraction key result (`learningPipelineReport`) counted incident and failure candidates as
--      text-learn extractions. NOT NULL DEFAULT 'text-learn': every existing row and every insert from the old Worker
--      is a text learn, so the old Worker keeps working. Backfilled from the candidate's key for any producer row.
--   2. A partial UNIQUE index: ONE candidate per producer key in a tenant's project, so two concurrent closes of the
--      same incident cannot both queue it. The queue inserts with ON CONFLICT DO NOTHING and no conflict target, which
--      is valid with or without this index. Partial on the producer key prefixes
--      (`LEARNING_PRODUCER_KEY_PREFIXES` in packages/agent-tools/src/memoryFactKeys.ts): a text learn's slug keys
--      (`learn-<hash>`, never containing ':') may repeat and are untouched. No producer key was ever written before the
--      push that ships this migration, so the index cannot meet a duplicate.
--
-- Primary DB only. No CONCURRENTLY: the runner wraps each file in one transaction, and the table is small.
SET LOCAL lock_timeout = '5s';

ALTER TABLE evermind_learning_runs
  ADD COLUMN IF NOT EXISTS producer varchar(24) NOT NULL DEFAULT 'text-learn'
  CONSTRAINT evermind_learning_runs_producer_chk CHECK (producer IN ('text-learn', 'incident', 'execution-failure'));

UPDATE evermind_learning_runs r
   SET producer = CASE WHEN c.fact_key LIKE 'incident-learning:%' THEN 'incident' ELSE 'execution-failure' END
  FROM evermind_learning_candidates c
 WHERE c.run_id = r.id
   AND r.producer = 'text-learn'
   AND (c.fact_key LIKE 'incident-learning:%' OR c.fact_key LIKE 'execution-failure:%');

CREATE UNIQUE INDEX IF NOT EXISTS uq_evermind_learning_candidates_producer_key
  ON evermind_learning_candidates (tenant_id, project_id, fact_key)
  WHERE fact_key LIKE 'incident-learning:%' OR fact_key LIKE 'execution-failure:%';

COMMENT ON COLUMN evermind_learning_runs.producer IS 'MEM-08: text-learn (default) | incident | execution-failure. The extraction KR counts text-learn runs only.';
