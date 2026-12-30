import { memoryRecallRelevance, rankMemoryArms, type RankableMemory } from './memoryRecallRanking.js';

export interface RecalledRow extends RankableMemory {
  key: string;
  content: string;
  scopeKind: string;
  origin: string;
  expiresAt: Date | null;
}

/** The fixture has just two levels. The API integration suite exercises the real scope chain. */
export function rankRecallCandidates(input: {
  vector: RecalledRow[]; text: RecalledRow[]; now: number; query?: string;
}) {
  return rankMemoryArms(input.vector, input.text, input.now, memoryRecallRelevance(input.query), {
    collapse: candidates => {
      const kept = new Map<string, typeof candidates[number]>();
      for (const candidate of candidates) {
        const { key, scopeKind } = candidate.row;
        if (!kept.has(key) || scopeKind === 'ticket') kept.set(key, candidate);
      }
      return [...kept.values()];
    },
  }).map(candidate => ({ ...candidate, key: candidate.row.key, scope: candidate.row.scopeKind }));
}
