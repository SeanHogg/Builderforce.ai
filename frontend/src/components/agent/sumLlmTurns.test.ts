import { describe, expect, it } from 'vitest';
import type { ExecutionLlmTurn } from '@/lib/builderforceApi';
import { sumLlmTurns } from './sumLlmTurns';

const turn = (promptTokens: number, completionTokens: number, durationMs: number) =>
  ({ promptTokens, completionTokens, totalTokens: promptTokens + completionTokens, durationMs }) as ExecutionLlmTurn;

describe('sumLlmTurns', () => {
  it('returns zeros for no turns', () => {
    expect(sumLlmTurns([])).toEqual({ promptTokens: 0, completionTokens: 0, totalTokens: 0, durationMs: 0 });
  });

  it('regression: sums every field across turns', () => {
    expect(sumLlmTurns([turn(10, 5, 100), turn(20, 7, 50)])).toEqual({
      promptTokens: 30,
      completionTokens: 12,
      totalTokens: 42,
      durationMs: 150,
    });
  });
});
