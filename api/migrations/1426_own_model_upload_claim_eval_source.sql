-- 1426 · Own Model (docs/specs/own-model.md §3, §4) — expand only, idempotent. Nothing is dropped.
--
--   model_artifact_uploads.completing_at   the CLAIM of a chunked upload's complete. Completing is claimed atomically
--                                          (`UPDATE … SET completing_at = now() WHERE id = $1 AND tenant_id = $2 AND
--                                          completing_at IS NULL RETURNING …`) before a byte is touched, so of two concurrent
--                                          completes exactly one runs; the other answers 409 and never runs the compensation
--                                          that would delete the winner's bytes. NULL = not being completed. A complete that
--                                          stops on a retryable refusal (a part still missing) releases the claim.
--
--   model_artifact_uploads.last_part_at    the time the newest part landed, written IN THE SAME STATEMENT as the part
--                                          insert. The stale sweep judges idleness from coalesce(last_part_at, created_at)
--                                          on the session row itself, so a part committed while the sweep's claim runs
--                                          has written the row that claim re-checks, and the claim takes nothing. NULL =
--                                          no part yet. Same `timestamp` type as created_at, so the two compare directly.
--
--   model_evals.source                   who ran the eval: 'server' (an in-Worker engine loaded and scored the bytes) or
--                                          'client' (a posted EvalSummary — the digest it names proves which bytes it CLAIMS
--                                          to have scored, not that it scored them). The promotion gate reads a client eval
--                                          only for a format no server engine can evaluate (`acceptsClientEval`,
--                                          @builderforce/model-artifact). Nullable so the Worker live while this runs keeps
--                                          inserting; the backfill below classifies every existing row by its engine, and a
--                                          NULL left by that Worker is read the same way (server engine ⇒ server).
--
-- The file digest of a chunked upload is now `sha256-parts-32MiB` (ArtifactFile.digestAlg), computed at complete from the
-- per-part digests already stored in model_artifact_upload_parts.sha256 — no column change. Part 1 keeps the shared
-- ARTIFACT_HEADER_BYTES (1 MiB) of the file for the format validator (header_b64, base64 text, no column change).
SET LOCAL lock_timeout = '5s';

ALTER TABLE model_artifact_uploads
  ADD COLUMN IF NOT EXISTS completing_at timestamp;

ALTER TABLE model_artifact_uploads
  ADD COLUMN IF NOT EXISTS last_part_at timestamp;

ALTER TABLE model_evals
  ADD COLUMN IF NOT EXISTS source varchar(8);

UPDATE model_evals
   SET source = CASE WHEN engine = 'evermind-cloud' THEN 'server' ELSE 'client' END
 WHERE source IS NULL;

COMMENT ON COLUMN model_artifact_uploads.completing_at IS 'Own Model (1426): set by the one complete that claimed the upload; NULL = not being completed.';
COMMENT ON COLUMN model_artifact_uploads.last_part_at IS 'Own Model (1426): when the newest part landed (same statement as the part); the stale sweep reads coalesce(last_part_at, created_at).';
COMMENT ON COLUMN model_evals.source IS 'Own Model (1426): server | client. The promotion gate reads a client eval only for a format with no server eval engine.';
