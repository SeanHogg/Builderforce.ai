import type { MemoryScopeKind } from '@builderforce/agent-tools';
import { calculateTemporalDecayMultiplier, fuseHybridArms } from '@seanhogg/builderforce-memory/retrieval';
import { dedupeBySpecificity } from '../../domain/memory/memoryScope';
import type { ScoredCandidate } from '../llm/retrievalK';
import type { RecalledRow } from './memorySemanticRecall';

interface RankableMemory {
  id: string;
  importance: number;
  vectorScore: number;
  updatedAt: Date | null;
}

/**
 * Rank database candidates with the shared hybrid fusion. Apply importance and a 90-day recency half-life.
 * `now` is the clock the recency decay measures against (default: the wall clock).
 */
export function rankMemoryArms<T extends RankableMemory>(
  vector: readonly T[],
  text: readonly T[],
  now: number = Date.now(),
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
    textScoreOf: weight,
    merge: (row, score) => ({ row, score }),
  });
}

/** One governed-recall candidate after fusion and the specificity collapse. */
export type RankedRecallCandidate = ScoredCandidate<RecalledRow> & { key: string; scope: MemoryScopeKind };

/**
 * Governed recall's ranking, pure: fuse both arms ({@link rankMemoryArms}), then collapse each
 * key to its NARROWEST scope (`dedupeBySpecificity`), keeping the fused order. Everything
 * between "the stores answered" and "the cut" — so the eval runs exactly this.
 */
export function rankRecallCandidates(input: {
  vector: readonly RecalledRow[];
  text: readonly RecalledRow[];
  now?: number;
}): RankedRecallCandidate[] {
  const fused = rankMemoryArms<RecalledRow>(input.vector, input.text, input.now ?? Date.now());
  return dedupeBySpecificity(fused.map((candidate) => ({
    ...candidate, key: candidate.row.key, scope: candidate.row.scopeKind as MemoryScopeKind,
  })));
}
