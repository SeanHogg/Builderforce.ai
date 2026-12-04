-- 1375 · Daily AI Brief: the research library, the published issues and their recommendations.
--
-- A daily cron collects public AI research / model / repo feeds, an LLM assesses each new item
-- (ai_brief_items is the searchable library), and one issue per UTC date is composed from the best
-- of the last 36 hours (ai_brief_issues + ai_brief_issue_items + ai_brief_recommendations). The
-- issue is published on /blog/brief and emailed through the shared digest broadcast.
--
-- All five tables are GLOBAL platform content (no tenant), argued in
-- scripts/adjudications/tenant-column.mjs. The source LABEL is never stored: it comes from the
-- registry in application/aiBrief/briefSources.ts, so renaming a source needs no backfill.
-- Expand-only: new tables, nothing existing is touched.

CREATE TABLE IF NOT EXISTS ai_brief_items (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- sha256(canonicalUrl): the dedupe key. A candidate whose fingerprint exists is skipped.
  fingerprint   text NOT NULL,
  source_key    text NOT NULL,
  url           text NOT NULL,
  title         text NOT NULL,
  published_at  timestamptz,
  discovered_at timestamptz NOT NULL DEFAULT now(),
  -- One of RADAR_CATEGORIES (@builderforce/ai-brief-contract); validated before insert.
  category      text NOT NULL,
  summary       text NOT NULL,
  why_it_matters text NOT NULL,
  -- 'verified' | 'claim' | 'unknown'
  evidence      text NOT NULL,
  -- 'research' | 'prototype' | 'beta' | 'production'
  maturity      text NOT NULL,
  novelty       smallint NOT NULL CHECK (novelty BETWEEN 0 AND 5),
  relevance     smallint NOT NULL CHECK (relevance BETWEEN 0 AND 5),
  repo_url      text,
  license       text,
  benchmark     text,
  score         real NOT NULL DEFAULT 0
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_ai_brief_items_fingerprint
  ON ai_brief_items (fingerprint);

CREATE INDEX IF NOT EXISTS idx_ai_brief_items_discovered
  ON ai_brief_items (discovered_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_ai_brief_items_category_discovered
  ON ai_brief_items (category, discovered_at DESC, id DESC);

-- Library search: websearch_to_tsquery over title + summary (the query uses this exact expression).
CREATE INDEX IF NOT EXISTS idx_ai_brief_items_fts
  ON ai_brief_items USING GIN (to_tsvector('english', title || ' ' || summary));

CREATE TABLE IF NOT EXISTS ai_brief_issues (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- One issue per UTC date.
  issue_date   date NOT NULL,
  headline     text NOT NULL,
  summary      text NOT NULL,
  -- NULL = composed but not live. Reads only serve published issues.
  published_at timestamptz,
  -- Set once the whole audience has been mailed (digestBroadcast reached the end).
  emailed_at   timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_ai_brief_issues_date
  ON ai_brief_issues (issue_date);

CREATE TABLE IF NOT EXISTS ai_brief_issue_items (
  issue_id uuid NOT NULL REFERENCES ai_brief_issues (id) ON DELETE CASCADE,
  item_id  uuid NOT NULL REFERENCES ai_brief_items (id),
  rank     smallint NOT NULL,
  PRIMARY KEY (issue_id, item_id)
);

CREATE INDEX IF NOT EXISTS idx_ai_brief_issue_items_item
  ON ai_brief_issue_items (item_id);

CREATE TABLE IF NOT EXISTS ai_brief_recommendations (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  issue_id  uuid NOT NULL REFERENCES ai_brief_issues (id) ON DELETE CASCADE,
  rank      smallint NOT NULL,
  title     text NOT NULL,
  rationale text NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ai_brief_recommendations_issue
  ON ai_brief_recommendations (issue_id, rank);

CREATE TABLE IF NOT EXISTS ai_brief_recommendation_items (
  recommendation_id uuid NOT NULL REFERENCES ai_brief_recommendations (id) ON DELETE CASCADE,
  item_id           uuid NOT NULL REFERENCES ai_brief_items (id),
  PRIMARY KEY (recommendation_id, item_id)
);

CREATE INDEX IF NOT EXISTS idx_ai_brief_recommendation_items_item
  ON ai_brief_recommendation_items (item_id);
