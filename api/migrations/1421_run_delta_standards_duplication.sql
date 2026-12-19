-- 1421 · Run deltas: the stored engineering-standards ledger and duplication counts (expand-only, idempotent).
--
-- `summarizeRunDelta` computes both for every delta it imports (`RunDeltaSummary.standards`, docs/specs/engineering-standards.md
-- §2.5; `RunDeltaSummary.duplication`, PRD 41), and until now the writer dropped them, so the web and cloud history never showed
-- them. They are stored WITH the run, one jsonb value object each on its `run_deltas` row:
--
--   standards   — the PASS/FAIL ledger (one row per engineering standard: verdict + capped failing file:line locations);
--   duplication — the before/after duplicate, clone and unused-code counts with the capped surviving groups.
--
-- 3NF: both are DERIVED SNAPSHOTS of the run's own findings, taken when the delta was imported. They are stored rather than
-- re-derived on read because the ledger depends on the standards registry (and any reviewer answers) AS OF THAT RUN — re-deriving
-- it later with a newer registry would rewrite what the run was judged against — and because the full delta lives in R2, not
-- Postgres, so a history list could not re-derive them without reading every evidence blob. Each is read whole by the history
-- list and never filtered or joined, so it is one jsonb value (like `summary`), not rows. A revision rewrites both with the rest
-- of the derived columns.
--
-- Nullable, no default: NULL is a delta imported before this column existed (or one with nothing measured / no standards handed
-- in); the reads leave the field absent. Additive only; no backfill.
SET LOCAL lock_timeout = '5s';

ALTER TABLE run_deltas ADD COLUMN IF NOT EXISTS standards jsonb;
ALTER TABLE run_deltas ADD COLUMN IF NOT EXISTS duplication jsonb;
