/**
 * Title near-duplicate detection for the Daily AI Brief: a thin domain wrapper over `jaccardSimilarity` and
 * `tokenize` from `@seanhogg/builderforce-memory` (no maths of its own). Two sources announcing the same
 * release under slightly different titles share most of their significant tokens, so the second is recorded
 * as a CORROBORATION of the first instead of becoming a second library row.
 *
 * TOKENIZE ONCE. The assess stage compares each pending candidate against every recent reference title and also
 * builds the document frequencies from the same titles; both need each reference's token set. `tokenizeRefs`
 * produces `{ ref, tokens }` once per reference and `findNearDuplicateIn` / `buildDocumentFrequenciesFromTokens`
 * (noveltyScore.ts) reuse it, so a reference title is tokenized exactly once per stage (the Free CPU budget).
 * There is no un-tokenized convenience form: it would re-tokenize every reference per call.
 */
import { jaccardSimilarity, tokenize } from '@seanhogg/builderforce-memory';
import { TITLE_STOPWORDS } from './radarKeywords';

/** Jaccard similarity at or above which two titles are the same story. */
export const NEAR_DUPLICATE_THRESHOLD = 0.8;

/** Normalised significant tokens of a title: lower-case words without stopwords or single characters. */
export function titleTokens(title: string): string[] {
  return tokenize(title).filter((token) => token.length >= 2 && !TITLE_STOPWORDS.has(token));
}

export interface TitleRef {
  id: string;
  sourceKey: string;
  title: string;
}

/** A reference with its token set, computed once. */
export interface TokenizedTitle<T extends TitleRef = TitleRef> {
  ref: T;
  tokens: Set<string>;
}

/** The significant-token set of one title. */
export const tokenizeTitle = (title: string): Set<string> => new Set(titleTokens(title));

/** Tokenize every reference ONCE. */
export function tokenizeRefs<T extends TitleRef>(refs: readonly T[]): TokenizedTitle<T>[] {
  return refs.map((ref) => ({ ref, tokens: tokenizeTitle(ref.title) }));
}

/** Jaccard similarity of two titles' significant token sets (0 when either has none). */
export function titleSimilarity(a: string, b: string): number {
  const left = tokenizeTitle(a);
  const right = tokenizeTitle(b);
  if (left.size === 0 || right.size === 0) return 0;
  return jaccardSimilarity(left, right);
}

/**
 * The most similar pre-tokenized reference at or above the threshold, or null. A title with no usable token never
 * matches, and a reference with none is skipped.
 */
export function findNearDuplicateIn<T extends TitleRef>(
  tokens: Set<string>,
  pool: readonly TokenizedTitle<T>[],
  threshold: number = NEAR_DUPLICATE_THRESHOLD,
): T | null {
  if (tokens.size === 0) return null;
  let best: T | null = null;
  let bestScore = 0;
  for (const entry of pool) {
    if (entry.tokens.size === 0) continue;
    const score = jaccardSimilarity(tokens, entry.tokens);
    if (score >= threshold && score > bestScore) {
      best = entry.ref;
      bestScore = score;
    }
  }
  return best;
}
