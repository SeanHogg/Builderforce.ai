-- 1371 · CIX-G012 — ONE embedding fingerprint per vector row (EXPAND, push 1 of 2).
--
-- WHY. `agent_memory` and `project_facts` kept two vector columns — `embedding vector(1536)`
-- (paid OpenRouter text-embedding-3-small, 1134) and `embedding_1024 vector(1024)` (Workers AI
-- bge-m3, 1256) — and stamped the MODEL NAME on each row (`embedding_model`, `embedding_1024_model`).
-- A model name cannot say that the recipe or the pooling changed, and it is a second spelling of what
-- the embedder chain (builderforce-memory `embedderChain.ts`) declares once. The platform now has ONE
-- embedder chain and ONE fingerprint policy (`fingerprint.ts`: `emb1|vendor|model|revision|dimension|
-- pooling|l2`), and a stored fingerprint that is not the current embedder's means STALE.
--
-- WHAT (expand only — additive, nothing dropped, nothing rewritten):
--   * `embedding_1024_fingerprint TEXT` on agent_memory and project_facts, `embedding_fingerprint TEXT`
--     on run_delta_findings. One fact per row, stored once. The vector columns stay as they are:
--     `embedding_1024` / `run_delta_findings.embedding` are already the width of the chain's cloud
--     link (1024), so no new vector column is needed.
--   * No UPDATE and no stamping. A row with NO fingerprint is STALE by policy — including every row
--     that exists now — so the new Worker's recall skips it and its bounded, resumable backfill sweep
--     (`memoryEmbeddingBackfill`, keyset cursor in KV) re-embeds it through the chain and stamps the
--     current fingerprint. Spelling the model id or the fingerprint here would be a second copy of the
--     declaration.
--
-- WHY THIS IS SAFE FOR THE DEPLOY WINDOW. Migrations run BEFORE the Worker deploys, so the OLD Worker
-- runs against this schema for a while: it never names the new column, so its inserts leave it NULL
-- (stale, re-embedded by the sweep), and every column it does use is still there. The old columns
-- (`embedding`, `embedding_model`, `embedded_at`, `embedding_1024_model`, and
-- `run_delta_findings.embedding_model`) stay declared `@deprecated` in the Drizzle schema and are
-- dropped by the CONTRACT push (1372, held until the sweep has drained and this deploy is live).
--
-- Adding a nullable column without a default is a catalog-only change; the lock timeout makes a
-- blocked ALTER fail fast instead of queueing every writer behind it.
SET LOCAL lock_timeout = '3s';

ALTER TABLE agent_memory ADD COLUMN IF NOT EXISTS embedding_1024_fingerprint TEXT;
ALTER TABLE project_facts ADD COLUMN IF NOT EXISTS embedding_1024_fingerprint TEXT;
ALTER TABLE run_delta_findings ADD COLUMN IF NOT EXISTS embedding_fingerprint TEXT;

COMMENT ON COLUMN agent_memory.embedding_1024_fingerprint IS 'Embedding fingerprint (emb1|vendor|model|revision|dimension|pooling|l2) of the embedder that produced `embedding_1024`. NULL or not the current embedder''s = STALE: recall skips the row and the backfill sweep re-embeds it.';
COMMENT ON COLUMN project_facts.embedding_1024_fingerprint IS 'Embedding fingerprint of the embedder that produced `embedding_1024`. NULL or not the current embedder''s = STALE.';
COMMENT ON COLUMN run_delta_findings.embedding_fingerprint IS 'Embedding fingerprint of the embedder that produced `embedding`. NULL or not the current embedder''s = STALE: the backfill sweep re-embeds it.';
