import { fnv1a32 } from '@builderforce/code/hash';
import { countOccurrences } from '@builderforce/creation-canvas-contract';
import { bm25Idf, bm25LengthNorm, bm25TermScore, RECALL_STOPWORDS } from '@seanhogg/builderforce-memory/retrieval';

/** BM25 saturation for web documents — lower than the package default (1.5): a page
 *  that repeats a term is usually padding, not more relevant. */
const WEB_BM25_K1 = 1.2;

/** `web_search_terms.term` is `varchar(128)`: a longer run cannot be stored, so it is not indexed. */
export const MAX_INDEXED_TERM_LENGTH = 128;

/**
 * The version of the analyzer below (splitter + stopwords + stemmer). The terms in
 * `web_search_terms` are only as current as the analyzer that wrote them, so ANY change
 * to the splitter or stemmer must bump this (a change to the shared stopword set is picked
 * up automatically by {@link analyzerId}): it is folded into the stored content hash
 * ({@link indexedContentFingerprint}), so the next crawl of every stored page sees a
 * "changed" hash and re-indexes it, with no migration.
 *
 *  1 — private stopword list (unversioned fingerprint: `title\ntext`).
 *  2 — stopwords are memory's shared `RECALL_STOPWORDS` (MEM-G121).
 */
export const WEB_SEARCH_ANALYZER_VERSION = 2;

/**
 * The analyzer's identity: the hand-maintained {@link WEB_SEARCH_ANALYZER_VERSION} (for
 * changes to the splitter or stemmer in THIS file) plus a digest of the inputs that change
 * OUTSIDE it — the shared stopword set, which a memory release can grow. Sorted first, so
 * the digest depends on the set, not its iteration order. Pure; exported for tests.
 */
export function analyzerId(stopwords: Iterable<string>, version: number = WEB_SEARCH_ANALYZER_VERSION): string {
  const digest = fnv1a32([...new Set(stopwords)].sort().join('\n')).toString(16).padStart(8, '0');
  return `web-analyzer:${version}:${digest}`;
}

/** This build's analyzer identity, computed once at module load. */
export const WEB_SEARCH_ANALYZER_ID = analyzerId(RECALL_STOPWORDS);

/**
 * What a stored page's `contentHash` is computed over: the analyzer identity plus the
 * indexed content. Same content under a changed analyzer (a version bump OR a new shared
 * stopword set) ⇒ a different hash ⇒ re-indexed on the next crawl.
 */
export function indexedContentFingerprint(title: string | null, text: string, analyzer: string = WEB_SEARCH_ANALYZER_ID): string {
  return `${analyzer}\n${title ?? ''}\n${text}`;
}

/**
 * A light suffix stemmer for the persisted inverted index ("testing"/"tested" → "test",
 * "batteries" → "battery"). Web search owns this analyzer on purpose: memory's
 * `contentTokens` only folds a trailing "s" (recall's query-term coverage, where a stem
 * must stay a substring of the original for `ILIKE`), which is a different job.
 */
function stem(term: string): string {
  if (term.length > 5 && term.endsWith('ing')) return term.slice(0, -3);
  if (term.length > 4 && (term.endsWith('ied') || term.endsWith('ies'))) return `${term.slice(0, -3)}y`;
  if (term.length > 4 && term.endsWith('ed')) return term.slice(0, -2);
  if (term.length > 4 && term.endsWith('es')) return term.slice(0, -2);
  if (term.length > 3 && term.endsWith('s') && !term.endsWith('ss')) return term.slice(0, -1);
  return term;
}

/**
 * The index terms of `text`, in order and with repeats (BM25 counts frequency); the SAME
 * function analyzes crawled pages and queries.
 *
 * Words are runs of two or more Unicode letters/digits (an unspaced Chinese/Japanese run
 * stays one term). The splitter is not memory's `contentTokens`: that one folds plurals
 * inside the split ("batteries" → "batterie", which this stemmer can no longer map to
 * "battery") and emits CJK bigrams, both of which would change every stored term. What IS
 * shared is the stopword list — memory's ONE `RECALL_STOPWORDS` (MEM-G121).
 */
export function tokenize(text: string): string[] {
  return (text.toLowerCase().normalize('NFKC').match(/[\p{L}\p{N}]{2,}/gu) ?? [])
    .filter((term) => !RECALL_STOPWORDS.has(term))
    .map(stem)
    .filter((term) => term.length <= MAX_INDEXED_TERM_LENGTH);
}

/** How often each index term occurs in `text` — the BM25 field frequencies of one stored page. */
export function termFrequencies(text: string): Map<string, number> {
  return countOccurrences(tokenize(text));
}

export interface LexicalCandidate {
  id: string; title: string | null; text: string; headings: string[]; wordCount: number;
  publishedAt: Date | null; crawledAt: Date; domain: string; canonicalUrl: string; language: string | null;
  terms: Array<{ term: string; titleFrequency: number; headingFrequency: number; bodyFrequency: number; documentFrequency: number }>;
}

export interface RankedCandidate extends LexicalCandidate {
  score: number;
  scoring: { bm25: number; phrase: number; freshness: number; https: number; duplicatePenalty: number };
}

/** Transparent BM25F-style ranking. Field frequency is combined before saturation. */
export function rankLexical(query: string, candidates: LexicalCandidate[], documentCount: number, averageLength: number, now = new Date()): RankedCandidate[] {
  const queryTerms = new Set(tokenize(query));
  return candidates.map((candidate) => {
    let bm25 = 0;
    const lengthNorm = bm25LengthNorm(Math.max(1, candidate.wordCount), Math.max(1, averageLength));
    for (const stat of candidate.terms) {
      if (!queryTerms.has(stat.term)) continue;
      const frequency = stat.titleFrequency * 3.5 + stat.headingFrequency * 2 + stat.bodyFrequency;
      bm25 += bm25TermScore(frequency, bm25Idf(documentCount, stat.documentFrequency), lengthNorm, WEB_BM25_K1);
    }
    const phraseNeedle = query.trim().toLowerCase().replace(/\s+/g, ' ');
    const phrase = phraseNeedle.length > 2 && `${candidate.title ?? ''} ${candidate.headings.join(' ')} ${candidate.text}`.toLowerCase().includes(phraseNeedle) ? 0.75 : 0;
    const reference = candidate.publishedAt ?? candidate.crawledAt;
    const ageDays = Math.max(0, (now.getTime() - reference.getTime()) / 86_400_000);
    const freshness = 0.35 * Math.exp(-ageDays / 180);
    const https = candidate.canonicalUrl.startsWith('https://') ? 0.05 : 0;
    const duplicatePenalty = 0;
    const score = bm25 + phrase + freshness + https - duplicatePenalty;
    return { ...candidate, score, scoring: { bm25, phrase, freshness, https, duplicatePenalty } };
  }).sort((a, b) => b.score - a.score);
}

export function makeSnippet(text: string, query: string, maxLength = 360): string {
  const terms = tokenize(query);
  const lower = text.toLowerCase();
  const positions = terms.map((term) => lower.indexOf(term)).filter((at) => at >= 0);
  const center = positions.length ? Math.min(...positions) : 0;
  const start = Math.max(0, center - Math.floor(maxLength / 3));
  const snippet = text.slice(start, start + maxLength).trim();
  return `${start ? '…' : ''}${snippet}${start + maxLength < text.length ? '…' : ''}`;
}
