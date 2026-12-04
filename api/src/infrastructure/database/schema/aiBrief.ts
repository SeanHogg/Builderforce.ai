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

import {
  date,
  index,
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
