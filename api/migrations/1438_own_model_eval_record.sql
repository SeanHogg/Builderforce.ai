-- 1438 · Own Model (docs/specs/own-model.md §4, Eval) — expand only, idempotent. Nothing is dropped.
--
--   model_evals.record    the full `EvaluationRecord` a client-side evaluator posted with its EvalSummary
--                         (@builderforce/model-artifact `evaluationRecord.ts`): which artifact — and which base
--                         and adapter, by digest — answered which held-out split of which dataset, on which
--                         engine, backend and hardware, the per-arm metrics and the decision. Immutable, like
--                         the row it rides on; a re-evaluation is a new row. Nullable: a server eval has none,
--                         a client may still post the summary alone, and rows written before this migration
--                         keep working (`recordClientEval` writes it only after the shared contract validator
--                         and the artifact-digest binding pass).
SET LOCAL lock_timeout = '5s';

ALTER TABLE model_evals
  ADD COLUMN IF NOT EXISTS record jsonb;

COMMENT ON COLUMN model_evals.record IS 'Own Model (1438): the client-posted EvaluationRecord, validated and digest-bound before insert; NULL on server evals and legacy rows.';
