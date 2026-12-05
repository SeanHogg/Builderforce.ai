/**
 * Daily AI Brief context — the research library and the published issues (migration 1375).
 *
 * Growth-domain content (it is published on the Blog and emailed as a digest), kept in its own
 * module because `growth.ts` is already a god file: nothing here references another context, and
 * nothing imports this file except the schema barrel and the aiBrief repository.
 *
 * All five tables are GLOBAL platform content (no tenant). The source LABEL is deliberately not a
 * column: it is derived from the registry in `application/aiBrief/briefSources.ts`.
 *
 * The library full-text index (`idx_ai_brief_items_fts`, a GIN over
 * `to_tsvector('english', title || ' ' || summary)`) is created by the migration; Drizzle cannot
 * declare an expression index, and the search query in `aiBriefRepository.ts` uses the same expression.
 */

import { sql } from 'drizzle-orm';
import {
  check,
  date,
  index,
  integer,
  pgTable,
  primaryKey,
  real,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const aiBriefItems = pgTable('ai_brief_items', {
  id:            uuid('id').primaryKey().defaultRandom(),
  /** sha256(canonicalUrl) — the dedupe key. */
  fingerprint:   text('fingerprint').notNull(),
  sourceKey:     text('source_key').notNull(),
  url:           text('url').notNull(),
  title:         text('title').notNull(),
  publishedAt:   timestamp('published_at', { withTimezone: true }),
  discoveredAt:  timestamp('discovered_at', { withTimezone: true }).notNull().defaultNow(),
  /** One of RADAR_CATEGORIES. */
  category:      text('category').notNull(),
  summary:       text('summary').notNull(),
  whyItMatters:  text('why_it_matters').notNull(),
  /** 'verified' | 'claim' | 'unknown'. */
  evidence:      text('evidence').notNull(),
  /** 'research' | 'prototype' | 'beta' | 'production'. */
  maturity:      text('maturity').notNull(),
  novelty:       smallint('novelty').notNull(),
  relevance:     smallint('relevance').notNull(),
  repoUrl:       text('repo_url'),
  license:       text('license'),
  benchmark:     text('benchmark'),
  score:         real('score').notNull().default(0),
}, (table) => ({
  fingerprintUnique: uniqueIndex('uq_ai_brief_items_fingerprint').on(table.fingerprint),
  discoveredIdx:     index('idx_ai_brief_items_discovered').on(table.discoveredAt.desc(), table.id.desc()),
  categoryIdx:       index('idx_ai_brief_items_category_discovered').on(table.category, table.discoveredAt.desc(), table.id.desc()),
}));

export const aiBriefIssues = pgTable('ai_brief_issues', {
  id:          uuid('id').primaryKey().defaultRandom(),
  /** One issue per UTC date, 'YYYY-MM-DD'. */
  issueDate:   date('issue_date').notNull(),
  headline:    text('headline').notNull(),
  summary:     text('summary').notNull(),
  /** NULL = composed but not live. Reads only serve published issues. */
  publishedAt: timestamp('published_at', { withTimezone: true }),
  /** Set once the whole audience has been mailed. */
  emailedAt:   timestamp('emailed_at', { withTimezone: true }),
  createdAt:   timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  dateUnique: uniqueIndex('uq_ai_brief_issues_date').on(table.issueDate),
}));

export const aiBriefIssueItems = pgTable('ai_brief_issue_items', {
  issueId: uuid('issue_id').notNull().references(() => aiBriefIssues.id, { onDelete: 'cascade' }),
  itemId:  uuid('item_id').notNull().references(() => aiBriefItems.id),
  rank:    smallint('rank').notNull(),
}, (table) => ({
  pk:      primaryKey({ columns: [table.issueId, table.itemId] }),
  itemIdx: index('idx_ai_brief_issue_items_item').on(table.itemId),
}));

export const aiBriefRecommendations = pgTable('ai_brief_recommendations', {
  id:        uuid('id').primaryKey().defaultRandom(),
  issueId:   uuid('issue_id').notNull().references(() => aiBriefIssues.id, { onDelete: 'cascade' }),
  rank:      smallint('rank').notNull(),
  title:     text('title').notNull(),
  rationale: text('rationale').notNull(),
}, (table) => ({
  issueIdx: index('idx_ai_brief_recommendations_issue').on(table.issueId, table.rank),
}));

export const aiBriefRecommendationItems = pgTable('ai_brief_recommendation_items', {
  recommendationId: uuid('recommendation_id').notNull().references(() => aiBriefRecommendations.id, { onDelete: 'cascade' }),
  itemId:           uuid('item_id').notNull().references(() => aiBriefItems.id),
}, (table) => ({
  pk:      primaryKey({ columns: [table.recommendationId, table.itemId] }),
  itemIdx: index('idx_ai_brief_recommendation_items_item').on(table.itemId),
}));

/**
 * Staging (migration 1379): raw discoveries collected today and not yet assessed. A row lives from the
 * collect stage to the assess stage (minutes to hours) and is then deleted, so the table stays tiny.
 */
export const aiBriefCandidates = pgTable('ai_brief_candidates', {
  /** sha256(canonicalUrl), the same dedupe key as `ai_brief_items.fingerprint`. */
  fingerprint: text('fingerprint').primaryKey(),
  sourceKey:   text('source_key').notNull(),
  url:         text('url').notNull(),
  title:       text('title').notNull(),
  publishedAt: timestamp('published_at', { withTimezone: true }),
  summary:     text('summary').notNull(),
  collectedAt: timestamp('collected_at', { withTimezone: true }).notNull(),
  /** OTHER sources that reported the same URL while it was pending; they become corroboration pairs on assess. */
  alsoFrom:    text('also_from').array().notNull().default(sql`'{}'::text[]`),
}, (table) => ({
  collectedIdx: index('idx_ai_brief_candidates_collected').on(table.collectedAt, table.fingerprint),
}));

/** One read of one source on one UTC date: the collect stage's progress and the observability record. */
export const aiBriefSourceRuns = pgTable('ai_brief_source_runs', {
  /** The day comes first: "which sources ran on this date" is the only lookup and a prefix of the key. */
  runDate:   date('run_date').notNull(),
  sourceKey: text('source_key').notNull(),
  /** 'ok' | 'failed'. */
  status:    text('status').notNull(),
  /** New candidates this read produced. */
  items:     integer('items').notNull().default(0),
  /** Reads of this source today; a failed one is retried after 30 minutes while attempts < 3. */
  attempts:  integer('attempts').notNull().default(1),
  error:     text('error'),
  fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull(),
}, (table) => ({
  pk:          primaryKey({ columns: [table.runDate, table.sourceKey] }),
  statusCheck: check('ai_brief_source_runs_status_check', sql`${table.status} IN ('ok', 'failed')`),
}));

/**
 * Which sources reported an item (migration 1379): its own source plus every other source that reported the same
 * story. The corroboration count is DERIVED (rows - 1); a repeat sighting by a listed source changes nothing.
 */
export const aiBriefItemSources = pgTable('ai_brief_item_sources', {
  itemId:      uuid('item_id').notNull().references(() => aiBriefItems.id, { onDelete: 'cascade' }),
  sourceKey:   text('source_key').notNull(),
  firstSeenAt: timestamp('first_seen_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  pk: primaryKey({ columns: [table.itemId, table.sourceKey] }),
}));

/**
 * One row per brief day (migration 1379): the atomic Postgres lease that keeps the stages single-writer, the done
 * stamp (the truth behind the `ai-brief:done:<date>` KV read gate) and the failure backoff.
 */
export const aiBriefDays = pgTable('ai_brief_days', {
  runDate:       date('run_date').primaryKey(),
  leasedUntil:   timestamp('leased_until', { withTimezone: true }),
  leaseOwner:    text('lease_owner'),
  doneAt:        timestamp('done_at', { withTimezone: true }),
  failCount:     integer('fail_count').notNull().default(0),
  nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }),
});
