-- 1431 · Own Model (docs/specs/own-model.md §4): the two "newest first" reads stop at the rows they return.
--
-- tenant_models: routing reads a tenant's role-opted models that name an artifact, the last updated first, up to a limit.
-- The predicate is the read's own (infrastructure/modelArtifacts/tenantRoutingBinding.ts), so models that opt into no role
-- are not in the index at all.
--
-- model_evals: the promotion verdict is the newest eval of an (artifact, dataset) pair. With an index on artifact_id alone,
-- every eval of the artifact was read and sorted to keep one. The new index starts with artifact_id, so it also serves
-- what idx_model_evals_artifact served (the previous release's verdict query, the ON DELETE CASCADE from model_artifacts).
--
-- LOCKS. migrate.mjs runs this file as ONE transaction, so CREATE INDEX CONCURRENTLY is not possible here: each build blocks
-- writes (not reads) to its table until the commit. The DROP blocks reads too, so it comes last. On a table too large
-- for that, build both indexes CONCURRENTLY by hand first, under these names: IF NOT EXISTS then skips them.
--
-- Plans at 100, 1 000 and 10 000 rows are asserted in infrastructure/modelArtifacts/ownModelReads.growth.pglite.test.ts.
SET LOCAL lock_timeout = '5s';

CREATE INDEX IF NOT EXISTS idx_tenant_models_routable
  ON tenant_models (tenant_id, updated_at DESC)
  WHERE artifact_id IS NOT NULL AND (jsonb_typeof(params -> 'roles') = 'array' OR jsonb_typeof(params) = 'string');

CREATE INDEX IF NOT EXISTS idx_model_evals_latest ON model_evals (artifact_id, dataset_id, created_at DESC);
DROP INDEX IF EXISTS idx_model_evals_artifact;
