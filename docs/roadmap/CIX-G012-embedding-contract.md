# CIX-G012 · Retire legacy embedding columns

**Pending release checks.** This draft completes [migration 1371](../../api/migrations/1371_embedding_fingerprint_expand.sql). Migration number 1372 belongs to preview resource leases. Use the next free number when the checks below pass.

## Before scheduling the migration

1. Confirm that migration 1371 and the Worker that reads and writes fingerprints are live. Check that every deployed reader and writer can tolerate the removed fields, including queries that select all declared Drizzle columns. Deploy any compatibility fixes first because migrations run before the new Worker.
2. Verify that both KV flags are true, `mem:backfill:fp:drained:agent_memory` and `mem:backfill:fp:drained:project_facts`. A missing flag requires a fresh check.
3. Verify the [backfill](../../api/src/application/memory/memoryEmbeddingBackfill.ts) has also finished for `run_delta_findings`, which has no drain flag. Check all three stores for stale fingerprints against the current embedder and for legacy data still awaiting conversion. The SQL guard below only detects missing fingerprints on non-null vectors.
4. Test on a disposable database with pending and completed backfills. Confirm that a pending row in any store aborts the transaction and that a successful run preserves active vectors and fingerprints.

## Schema changes

In the same commit, add the numbered SQL file under `api/migrations/`, remove these deprecated Drizzle fields and run the schema drift checks. Verify that `projectFactsWrite.ts` still lists only live vector columns.

`api/src/infrastructure/database/schema/agents.ts` (`agentMemory`) and
`api/src/infrastructure/database/schema/delivery.ts` (`projectFacts`) — delete:

- `embedding: vector('embedding', { dimensions: 1536 })`
- `embeddingModel: varchar('embedding_model', { length: 64 })`
- `embeddedAt: timestamp('embedded_at')`
- `embedding1024Model: varchar('embedding_1024_model', { length: 64 })`

`api/src/infrastructure/database/schema/runDeltas.ts` (`runDeltaFindings`) — delete:

- `embeddingModel: varchar('embedding_model', { length: 64 })`

## Draft migration

Keep the guard and all drops in the same migration transaction.

```sql
SET LOCAL lock_timeout = '3s';

-- Reconcile: refuse to contract while any stored vector lacks a fingerprint.
-- (A row with a vector and no fingerprint is a legacy row the sweep has not reached yet.)
DO $$
DECLARE
  pending BIGINT;
BEGIN
  SELECT
    (SELECT count(*) FROM agent_memory WHERE embedding_1024 IS NOT NULL AND embedding_1024_fingerprint IS NULL)
    + (SELECT count(*) FROM project_facts WHERE embedding_1024 IS NOT NULL AND embedding_1024_fingerprint IS NULL)
    + (SELECT count(*) FROM run_delta_findings WHERE embedding IS NOT NULL AND embedding_fingerprint IS NULL)
  INTO pending;
  IF pending > 0 THEN
    RAISE EXCEPTION 'CIX-G012 held: % embedded row(s) still carry no fingerprint — let the backfill sweep drain first', pending;
  END IF;
END $$;

DROP INDEX IF EXISTS agent_memory_embedding_hnsw;
DROP INDEX IF EXISTS project_facts_embedding_hnsw;
DROP INDEX IF EXISTS agent_memory_unembedded_idx;
DROP INDEX IF EXISTS project_facts_unembedded_idx;
DROP INDEX IF EXISTS agent_memory_unembedded_1024_idx;
DROP INDEX IF EXISTS project_facts_unembedded_1024_idx;

ALTER TABLE agent_memory
  DROP COLUMN IF EXISTS embedding,
  DROP COLUMN IF EXISTS embedding_model,
  DROP COLUMN IF EXISTS embedded_at,
  DROP COLUMN IF EXISTS embedding_1024_model;

ALTER TABLE project_facts
  DROP COLUMN IF EXISTS embedding,
  DROP COLUMN IF EXISTS embedding_model,
  DROP COLUMN IF EXISTS embedded_at,
  DROP COLUMN IF EXISTS embedding_1024_model;

ALTER TABLE run_delta_findings
  DROP COLUMN IF EXISTS embedding_model;
```
