import { calculateTemporalDecayMultiplier, fuseHybridArms } from '@seanhogg/builderforce-memory/retrieval';
import { queryTerms } from './queryTerms.js';
import { judgeRecallRelevance, type RecallRelevanceInput, type RecallRelevanceJudge } from './recallRelevance.js';

/**
 * The text a memory is embedded as. Key and content together, because a memory's
 * key carries meaning the content often assumes ("deploy-command" + "pnpm deploy").
 * The query side embeds the raw question, so this must stay the ONE doc-side
 * composition — a change here without a re-embed silently misaligns the two sides.
 */
export function memoryEmbeddingText(key: string, content: string): string {
  return `${key}\n${content}`;
}

export interface ScoredCandidate<T> { row: T; score: number }

export interface RecallOptions<T> {
  /** Governed recall supplies scope precedence here. Runs after fusion, before the floor. */
  collapse?: (ranked: ScoredCandidate<T>[]) => ScoredCandidate<T>[];
  halfLifeDays?: number;
}

export interface RankableMemory {
  id: string;
  importance: number;
  vectorScore: number;
  updatedAt: Date | null;
}

/** The relevance judge for both arms' pool, or none when there is no relevance input. */
function judgeArms<T extends RankableMemory>(
  vector: readonly T[],
  text: readonly T[],
  relevance: RecallRelevanceInput<T> | undefined,
): RecallRelevanceJudge<T> | undefined {
  return relevance ? judgeRecallRelevance([...vector, ...text], relevance) : undefined;
}

/** Fuse both arms; a lexical hit is worth `judge.lexical` × its weight (its weight alone without a judge). */
function fuseMemoryArms<T extends RankableMemory>(
  vector: readonly T[],
  text: readonly T[],
  now: number,
  judge: RecallRelevanceJudge<T> | undefined,
  halfLifeDays: number,
): Array<ScoredCandidate<T>> {
  const weight = (row: T) => {
    const importance = Number.isFinite(row.importance) ? row.importance : 0.5;
    const ageInDays = row.updatedAt ? (now - row.updatedAt.getTime()) / 86_400_000 : 0;
    return (0.5 + importance) * calculateTemporalDecayMultiplier({ ageInDays, halfLifeDays });
  };
  return fuseHybridArms<T, T, ScoredCandidate<T>>({
    vector,
    text,
    vectorScoreOf: (row) => row.vectorScore * weight(row),
    textScoreOf: (row) => (judge ? judge.lexical(row) : 1) * weight(row),
    merge: (row, score) => ({ row, score }),
  });
}

/**
 * Rank database candidates with the shared hybrid fusion. Apply importance and a 90-day recency half-life.
 * `now` is the clock the recency decay measures against (default: the wall clock).
 *
 * With `relevance` (MEM-G001) a lexical hit is worth its BM25 relevance × its weight, not
 * its weight alone, and a candidate that clears neither relevance floor is dropped — so an
 * important but unrelated fact no longer outranks the match, and a question nothing
 * answers returns nothing. Without it, every lexical hit scores its weight (the pre-fix
 * behaviour, kept for callers that pass no query).
 */
export function rankMemoryArms<T extends RankableMemory>(
  vector: readonly T[],
  text: readonly T[],
  now: number = Date.now(),
  relevance?: RecallRelevanceInput<T>,
  options: RecallOptions<T> = {},
): Array<ScoredCandidate<T>> {
  const judge = judgeArms(vector, text, relevance);
  const fused = fuseMemoryArms(vector, text, now, judge, options.halfLifeDays ?? 90);
  const ranked = options.collapse ? options.collapse(fused) : fused;
  return judge ? ranked.filter((candidate) => judge.clears(candidate.row)) : ranked;
}

/**
 * The relevance input every memory recall ranks with: the query, judged on the text the
 * reranker reads (`memoryEmbeddingText`). Undefined when the query has no content terms
 * (blank, or only stopwords / one-character noise): such a query is a "most important
 * first" listing with nothing to be relevant to, so it keeps the weight-only ranking.
 * Governed recall and project-fact recall both take it from here: one ranking behaviour.
 */
export function memoryRecallRelevance<T extends { key: string; content: string }>(
  query: string | undefined,
): RecallRelevanceInput<T> | undefined {
  return query === undefined || queryTerms(query).length === 0
    ? undefined
    : { query, textOf: (row: T) => memoryEmbeddingText(row.key, row.content) };
}
