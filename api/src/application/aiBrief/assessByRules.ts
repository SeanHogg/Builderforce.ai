/**
 * The Daily AI Brief assessor: a PURE, deterministic function. No network, no model, no randomness - the same
 * candidate and context always give the same `AssessedItem`, so every call is unit-testable and nothing a reader
 * sees is generated text.
 *
 *   category   weighted keyword classifier over title (x TITLE_WEIGHT) + summary, `radarKeywords.ts`;
 *              a category needs at least `MIN_CATEGORY_SCORE`; ties go to radar order; an item no category
 *              claims that strongly falls back to the neutral `FALLBACK_CATEGORY` ('general')
 *   summary    extractive: the first one or two sentences of the source's own description, HTML stripped
 *   whyItMatters  a fixed per-category sentence (`WHY_IT_MATTERS`)
 *   evidence   `verified` on a benchmark score / results table / "reproduc"; `claim` for paper sources; else `unknown`
 *   maturity   from the source kind plus signals in the text (GA wording, stars + licence)
 *   novelty    recency + corroboration + TF-IDF term rarity (`noveltyScore.ts`)
 *   relevance  weighted BuilderForce focus-keyword sum, normalised to 0-5
 *   repo / licence / benchmark   regex-extracted from the candidate's OWN text and url; null when absent
 */
import { RADAR_CATEGORIES, type EvidenceLevel, type MaturityLevel, type RadarCategory } from '@builderforce/ai-brief-contract';
import type { AssessedItem, Candidate } from './briefPorts';
import { briefSourceByKey } from './briefSources';
import { EMPTY_FREQUENCIES, noveltyScore, type DocumentFrequencies } from './noveltyScore';
import {
  BENCHMARK_NAMES,
  FALLBACK_CATEGORY,
  MIN_CATEGORY_SCORE,
  RADAR_KEYWORDS,
  RELEVANCE_KEYWORDS,
  TITLE_WEIGHT,
  WHY_IT_MATTERS,
  type WeightedTerm,
} from './radarKeywords';
import { scoreItem } from './rankItems';

export interface AssessContext {
  now: Date;
  /** Other sources that reported the same story. Default 0. */
  corroborations?: number;
  /** Title document frequencies of the library's last 7 days (at most 300 titles). Default: empty (neutral rarity). */
  freqs?: DocumentFrequencies;
}

const SUMMARY_MAX_CHARS = 420;

// -- text -------------------------------------------------------------------

const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' };

/** Plain text of a feed description: tags removed, common entities decoded, whitespace collapsed. */
export function plainText(raw: string): string {
  return raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, (entity) => ENTITIES[entity] ?? entity)
    .replace(/\s+/g, ' ')
    .trim();
}

/** The first one or two sentences, capped. Extractive: nothing is rewritten. */
export function extractSummary(raw: string, fallback: string): string {
  const text = plainText(raw);
  if (!text) return fallback;
  const sentences = text.split(/(?<=[.!?])\s+(?=[A-Z0-9"'(])/);
  const picked = sentences.slice(0, 2).join(' ');
  return picked.length > SUMMARY_MAX_CHARS ? `${picked.slice(0, SUMMARY_MAX_CHARS - 1).trimEnd()}…` : picked;
}

// -- keyword matching ---------------------------------------------------------

const MATCHERS = new Map<string, RegExp>();

function matcher(term: string): RegExp {
  let regex = MATCHERS.get(term);
  if (!regex) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
    regex = new RegExp(`(?<![a-z0-9])${escaped}(?![a-z0-9])`, 'i');
    MATCHERS.set(term, regex);
  }
  return regex;
}

// PRECOMPILED at module load (the Free CPU budget): every term of the rule tables gets its regex once, so
// assessing a candidate never compiles one. `matcher` stays the single lookup (and compiles a term nobody
// declared, e.g. in a test).
for (const list of [...Object.values(RADAR_KEYWORDS), RELEVANCE_KEYWORDS]) {
  for (const { term } of list) matcher(term);
}

/** How many keyword regexes are compiled (a test seam: it must not grow while candidates are assessed). */
export const compiledMatcherCount = (): number => MATCHERS.size;

/** Sum of term weights; a title hit counts `TITLE_WEIGHT` times, a summary-only hit once. */
export function keywordScore(list: readonly WeightedTerm[], title: string, summary: string): number {
  let total = 0;
  for (const { term, weight } of list) {
    const regex = matcher(term);
    if (regex.test(title)) total += weight * TITLE_WEIGHT;
    else if (regex.test(summary)) total += weight;
  }
  return total;
}

/**
 * The best-scoring radar category with a score of at least `MIN_CATEGORY_SCORE`; ties go to radar order, and an
 * item no category claims that strongly falls back to `FALLBACK_CATEGORY`.
 */
export function classifyCategory(title: string, summary: string): RadarCategory {
  let best: RadarCategory = FALLBACK_CATEGORY;
  let bestScore = 0;
  for (const category of RADAR_CATEGORIES) {
    const score = keywordScore(RADAR_KEYWORDS[category], title, summary);
    if (score >= MIN_CATEGORY_SCORE && score > bestScore) {
      best = category;
      bestScore = score;
    }
  }
  return best;
}

/** Focus-keyword weight sum normalised to 0-5. */
export function relevanceScore(title: string, summary: string): number {
  return Math.min(5, Math.ceil(keywordScore(RELEVANCE_KEYWORDS, title, summary) / 2));
}

// -- extraction ----------------------------------------------------------------

const BENCH = BENCHMARK_NAMES.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
const SCORE = String.raw`\d{1,3}(?:\.\d+)?\s?%?`;
const BENCHMARK_AFTER = new RegExp(`(?<![a-z0-9])(?:${BENCH})(?![a-z0-9])[^.\\n]{0,40}?(?<![\\d.])${SCORE}(?![a-z\\d])`, 'i');
const BENCHMARK_BEFORE = new RegExp(`(?<![\\d.])${SCORE}[^.\\n]{0,24}?(?:on|in|at)\\s+(?:${BENCH})(?![a-z0-9])`, 'i');

/** The matched "<benchmark name> ... <score>" snippet, quoted from the text, or null. */
export function extractBenchmark(text: string): string | null {
  const match = BENCHMARK_AFTER.exec(text) ?? BENCHMARK_BEFORE.exec(text);
  return match ? match[0].replace(/\s+/g, ' ').trim().slice(0, 160) : null;
}

const REPO_URL = /https?:\/\/github\.com\/[\w.-]+\/[\w.-]+/i;

export function extractRepoUrl(url: string, text: string): string | null {
  const match = REPO_URL.exec(`${url}\n${text}`);
  // Sentence punctuation first, so `…/tool.git.` loses both the full stop and the `.git`.
  return match ? match[0].replace(/[.,;:)]+$/, '').replace(/\.git$/i, '') : null;
}

const LICENSES = String.raw`Apache[- ]2\.0|MIT|BSD-[23]-Clause|AGPL-3\.0|GPL-?[23](?:\.0)?|LGPL-[23]\.[01]|MPL-2\.0|ISC|Unlicense|CC-BY-4\.0`;
const LICENSE_AFTER = new RegExp(`licen[cs]e[ds]?\\s*(?:is|:|under)?\\s*(${LICENSES})(?![a-z0-9])`, 'i');
const LICENSE_BEFORE = new RegExp(`(?<![a-z0-9])(${LICENSES})[ -]licen[cs]e[ds]?`, 'i');

export function extractLicense(text: string): string | null {
  const match = LICENSE_AFTER.exec(text) ?? LICENSE_BEFORE.exec(text);
  return match ? match[1]!.replace(/\s+/g, ' ') : null;
}

function extractStars(text: string): number | null {
  const match = /(\d[\d,]*)\s+stars?\b/i.exec(text);
  return match ? Number(match[1]!.replace(/,/g, '')) : null;
}

// -- evidence & maturity -----------------------------------------------------

const RESULTS_SIGNAL = /\bresults?\s+table\b|\breproduc/i;

export function assessEvidence(text: string, kind: string | undefined, benchmark: string | null): EvidenceLevel {
  if (benchmark || RESULTS_SIGNAL.test(text)) return 'verified';
  if (kind === 'arxiv' || kind === 'hf-daily-papers' || /\bwe (?:propose|present|introduce)\b/i.test(text)) return 'claim';
  return 'unknown';
}

const GA_PHRASES = /\b(?:generally available|general availability|now available|available (?:today|now)|rolling out)\b/i;
const GA_SIGNAL = { test: (text: string): boolean => GA_PHRASES.test(text) || /\bGA\b/.test(text) };
const BETA_SIGNAL = /\b(?:beta|preview|early access)\b/i;

export function assessMaturity(text: string, kind: string | undefined, group: string | undefined, licence: string | null): MaturityLevel {
  switch (kind) {
    case 'arxiv':
    case 'hf-daily-papers':
      return 'research';
    case 'openrouter-models':
      return 'production';
    case 'github-search': {
      const stars = extractStars(text) ?? 0;
      if (licence && stars >= 1000) return 'production';
      if (licence && stars >= 100) return 'beta';
      return 'prototype';
    }
    default:
      if (GA_SIGNAL.test(text)) return 'production';
      if (BETA_SIGNAL.test(text)) return 'beta';
      if (group === 'research') return 'research';
      return 'beta';
  }
}

// -- the assessor ----------------------------------------------------------------

export function assessByRules(candidate: Candidate, ctx: AssessContext): AssessedItem {
  const title = candidate.title.trim();
  const body = plainText(candidate.summary);
  const source = briefSourceByKey(candidate.sourceKey);
  const text = `${title}\n${body}`;

  const category = classifyCategory(title, body);
  const relevance = relevanceScore(title, body);
  const benchmark = extractBenchmark(text);
  const evidence = assessEvidence(text, source?.kind, benchmark);
  const license = extractLicense(body);
  const maturity = assessMaturity(text, source?.kind, source?.group, license);
  const corroborations = Math.max(0, ctx.corroborations ?? 0);
  const novelty = noveltyScore({
    title,
    publishedAt: candidate.publishedAt,
    corroborations,
    now: ctx.now,
    freqs: ctx.freqs ?? EMPTY_FREQUENCIES,
  });

  return {
    sourceKey: candidate.sourceKey,
    fingerprint: candidate.fingerprint,
    url: candidate.url,
    title,
    publishedAt: candidate.publishedAt,
    category,
    summary: extractSummary(candidate.summary, title),
    whyItMatters: WHY_IT_MATTERS[category],
    evidence,
    maturity,
    novelty,
    relevance,
    repoUrl: extractRepoUrl(candidate.url, body),
    license,
    benchmark,
    score: scoreItem({ relevance, novelty, maturity, evidence }),
    corroborations,
  };
}
