import type { MemoryScopeKind } from '@builderforce/agent-tools';
import { calculateTemporalDecayMultiplier, fuseHybridArms } from '@seanhogg/builderforce-memory/retrieval';
import { dedupeBySpecificity } from '../../domain/memory/memoryScope';
import { queryTerms } from '../../domain/shared/queryTerms';
import type { ScoredCandidate } from '../llm/retrievalK';
import { memoryEmbeddingText } from './memoryEmbedding';
import type { RecalledRow } from './memorySemanticRecall';
import { judgeRecallRelevance, type RecallRelevanceInput, type RecallRelevanceJudge } from './recallRelevance';

interface RankableMemory {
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
): Array<ScoredCandidate<T>> {
  const weight = (row: T) => {
    const importance = Number.isFinite(row.importance) ? row.importance : 0.5;
    const ageInDays = row.updatedAt ? (now - row.updatedAt.getTime()) / 86_400_000 : 0;
    return (0.5 + importance) * calculateTemporalDecayMultiplier({ ageInDays, halfLifeDays: 90 });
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
): Array<ScoredCandidate<T>> {
  const judge = judgeArms(vector, text, relevance);
  const fused = fuseMemoryArms(vector, text, now, judge);
  return judge ? fused.filter((candidate) => judge.clears(candidate.row)) : fused;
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

/** One governed-recall candidate after fusion and the specificity collapse. */
export type RankedRecallCandidate = ScoredCandidate<RecalledRow> & { key: string; scope: MemoryScopeKind };

/**
 * Governed recall's ranking, pure: fuse both arms, collapse each key to its NARROWEST scope
 * (`dedupeBySpecificity`), keeping the fused order, then apply the relevance floor.
 * Everything between "the stores answered" and "the cut" — so the eval runs exactly this.
 *
 * A non-blank `query` turns on relevance scoring and the floor ({@link memoryRecallRelevance});
 * production always passes it. The floor runs AFTER the collapse, so a narrower override that
 * misses the floor still shadows its wider default instead of letting the default through.
 */
export function rankRecallCandidates(input: {
  vector: readonly RecalledRow[];
  text: readonly RecalledRow[];
  now?: number;
  query?: string;
}): RankedRecallCandidate[] {
  const judge = judgeArms(input.vector, input.text, memoryRecallRelevance<RecalledRow>(input.query));
  const fused = fuseMemoryArms<RecalledRow>(input.vector, input.text, input.now ?? Date.now(), judge);
  const collapsed = dedupeBySpecificity(fused.map((candidate) => ({
    ...candidate, key: candidate.row.key, scope: candidate.row.scopeKind as MemoryScopeKind,
  })));
  return judge ? collapsed.filter((candidate) => judge.clears(candidate.row)) : collapsed;
}
