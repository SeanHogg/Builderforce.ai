import type { ExecutionLlmTurn } from '@/lib/builderforceApi';

export interface LlmTurnTotals {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  durationMs: number;
}

/** Sum a run's per-turn model + token facts into the one totals row the Model tab shows. */
export function sumLlmTurns(turns: readonly ExecutionLlmTurn[]): LlmTurnTotals {
  return turns.reduce<LlmTurnTotals>(
    (acc, turn) => ({
      promptTokens: acc.promptTokens + turn.promptTokens,
      completionTokens: acc.completionTokens + turn.completionTokens,
      totalTokens: acc.totalTokens + turn.totalTokens,
      durationMs: acc.durationMs + turn.durationMs,
    }),
    { promptTokens: 0, completionTokens: 0, totalTokens: 0, durationMs: 0 },
  );
}
