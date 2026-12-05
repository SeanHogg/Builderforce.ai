-- 1379 · Daily AI Brief: staged pipeline state (no cron, no model).
--
-- The brief advances in bounded, budgeted stages (collect -> assess -> publish -> email), driven lazily by
-- reads of the public brief routes or by the operator's "Run now". The state between stages lives here:
--   ai_brief_days          ONE row per brief day: the atomic Postgres lease that makes the stages
--                          single-writer (a lazy read and "Run now" can never run a stage at once), the
--                          done stamp, and the failure backoff.
--   ai_brief_candidates    raw discoveries collected but not yet assessed; deleted once assessed.
--   ai_brief_source_runs   one row per source per UTC date: which sources a day has read, the outcome and the
--                          attempt count (a failed read is retried the same day, up to 3 attempts).
--   ai_brief_item_sources  which sources reported an item: the item's own source plus every other source that
--                          reported the same story (same URL or a near-duplicate title). The corroboration
--                          count is DERIVED from it (rows - 1), never stored, and a repeat sighting by a source
--                          already listed changes nothing.
-- release_digest_runs gains `wrapped`: whether a rotating audience walk has wrapped from the tail of the
-- audience to the head (the leg is stored, not inferred from the cursor).
--
-- All four new tables are GLOBAL platform working state (argued in scripts/adjudications/tenant-column.mjs).
-- Expand-only: new tables and one defaulted column, nothing existing is rewritten.

CREATE TABLE IF NOT EXISTS ai_brief_days (
  run_date        date PRIMARY KEY,
  -- The lease: a claimer holds the day until this instant (60 s), or releases it (NULL) when its work ends.
  leased_until    timestamptz,
  lease_owner     text,
  -- Set when the day needs no further call; a done day can never be claimed again.
  done_at         timestamptz,
  -- Consecutive failed runs; reset by a successful one. Drives the backoff below.
  fail_count      integer NOT NULL DEFAULT 0,
  -- Not claimable before this instant: a failure's backoff (least(60 min, 2^fail_count min)) or a wait for a
  -- same-day source retry.
  next_attempt_at timestamptz
);

CREATE TABLE IF NOT EXISTS ai_brief_candidates (
  -- sha256(canonicalUrl): the same dedupe key as ai_brief_items.fingerprint.
  fingerprint  text PRIMARY KEY,
  source_key   text NOT NULL,
  url          text NOT NULL,
  title        text NOT NULL,
  published_at timestamptz,
  summary      text NOT NULL,
  collected_at timestamptz NOT NULL,
  -- OTHER sources that reported the same URL while it was pending; they become corroboration pairs on assess.
  also_from    text[] NOT NULL DEFAULT '{}'
);

CREATE INDEX IF NOT EXISTS idx_ai_brief_candidates_collected
  ON ai_brief_candidates (collected_at, fingerprint);

CREATE TABLE IF NOT EXISTS ai_brief_source_runs (
  run_date   date NOT NULL,
  source_key text NOT NULL,
  -- 'ok' | 'failed'
  status     text NOT NULL CHECK (status IN ('ok', 'failed')),
  -- New candidates this read produced.
  items      integer NOT NULL DEFAULT 0,
  -- Reads of this source today (a failed one is retried after 30 minutes while attempts < 3).
  attempts   integer NOT NULL DEFAULT 1,
  error      text,
  fetched_at timestamptz NOT NULL,
  -- The day comes first: "which sources ran on this date" is the only lookup, and it is a prefix of the key.
  PRIMARY KEY (run_date, source_key)
);

CREATE TABLE IF NOT EXISTS ai_brief_item_sources (
  item_id       uuid NOT NULL REFERENCES ai_brief_items(id) ON DELETE CASCADE,
  source_key    text NOT NULL,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (item_id, source_key)
);

ALTER TABLE release_digest_runs
  ADD COLUMN IF NOT EXISTS wrapped boolean NOT NULL DEFAULT false;
