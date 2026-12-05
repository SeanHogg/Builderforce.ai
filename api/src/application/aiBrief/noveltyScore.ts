/**
 * Daily AI Brief novelty - pure functions, no I/O.
 *
 *   novelty (0-5) = recency (0-3) + corroboration (0-2) + term rarity (0-2), clamped to 5
 *
 *   - recency: how fresh the source says the item is;
 *   - corroboration: how many OTHER sources reported the same story (same canonical URL or a near-duplicate
 *     title, see `nearDuplicate.ts`), +1 each up to 2;
 *   - term rarity: the mean `bm25Idf` (from `@seanhogg/builderforce-memory`) of the title's terms against the
 *     titles of the library's last 7 days (at most 300 titles, the assess stage's reference pool), normalised by the
 *     IDF of a never-seen term. A title made of terms the library has hardly seen is novel.
 */
import { bm25Idf } from '@seanhogg/builderforce-memory';
import { titleTokens } from './nearDuplicate';

/** Below this many library titles, rarity is meaningless and contributes a neutral point. */
export const MIN_DOCS_FOR_RARITY = 20;

export interface DocumentFrequencies {
  docCount: number;
  /** term -> number of titles containing it. */
  df: ReadonlyMap<string, number>;
}

export const EMPTY_FREQUENCIES: DocumentFrequencies = { docCount: 0, df: new Map() };

/** Document frequencies from token sets that were ALREADY computed (the assess stage tokenizes each title once). */
export function buildDocumentFrequenciesFromTokens(tokenSets: readonly ReadonlySet<string>[]): DocumentFrequencies {
  const df = new Map<string, number>();
  for (const tokens of tokenSets) {
    for (const term of tokens) df.set(term, (df.get(term) ?? 0) + 1);
  }
  return { docCount: tokenSets.length, df };
}

/** Mean IDF of the title's terms relative to an unseen term: 0 (every term is everywhere) to 1 (none seen before). */
export function titleRarity(title: string, freqs: DocumentFrequencies): number {
  const tokens = [...new Set(titleTokens(title))];
  if (tokens.length === 0 || freqs.docCount === 0) return 0;
  const max = bm25Idf(freqs.docCount, 0);
  const total = tokens.reduce((sum, term) => sum + bm25Idf(freqs.docCount, freqs.df.get(term) ?? 0), 0);
  return Math.min(1, Math.max(0, total / tokens.length / max));
}

function recencyPoints(publishedAt: string | null, now: Date): number {
  if (!publishedAt) return 1;
  const time = Date.parse(publishedAt);
  if (Number.isNaN(time)) return 1;
  const hours = (now.getTime() - time) / 3_600_000;
  if (hours < 24) return 3;
  if (hours < 72) return 2;
  if (hours < 24 * 7) return 1;
  return 0;
}

export interface NoveltyInput {
  title: string;
  publishedAt: string | null;
  /** Other sources that reported the same story. */
  corroborations: number;
  now: Date;
  freqs: DocumentFrequencies;
}

export function noveltyScore(input: NoveltyInput): number {
  const recency = recencyPoints(input.publishedAt, input.now);
  const corroboration = Math.min(2, Math.max(0, input.corroborations));
  const rarity = input.freqs.docCount < MIN_DOCS_FOR_RARITY ? 1 : Math.round(titleRarity(input.title, input.freqs) * 2);
  return Math.min(5, recency + corroboration + rarity);
}
