import { describe, expect, it } from 'vitest';
import { familyHasExperts, heldWeightBytes, modelHasExperts, pagedBytes, type ExpertSizes } from './expertPaging.js';

/** bfi's `ExpertSizes` rule (`paged_sizes.rs`): `others = whole - memory_bytes`, `least = others + min_budget`. */
const experts: ExpertSizes = { architecture: 'qwen3moe', totalBytes: 800, memoryBytes: 900, tokenBytes: 20, minBudgetBytes: 50, stepBytes: 30, contextTokens: 8_192 };

describe('expert sizes', () => {
  it('a model held whole takes its experts at their size in memory, not in the file, and the memory of a step', () => {
    expect(heldWeightBytes(1000, experts)).toBe(1100 + 30);
    expect(heldWeightBytes(1000, undefined)).toBe(1000);
  });

  it('the least is what is not an expert and the least memory for the experts', () => {
    expect(pagedBytes(1100, experts, experts.minBudgetBytes)).toBe(200 + 50);
  });

  it('regression: a whole smaller than its experts does not go below the budget (Rust saturates)', () => {
    expect(pagedBytes(100, experts, 50)).toBe(50);
  });

  it('a family that is not named is unknown, not one without experts', () => {
    expect(familyHasExperts('qwen3moe')).toBe(true);
    expect(familyHasExperts('qwen3')).toBe(false);
    for (const unnamed of [undefined, null, ' ']) expect(familyHasExperts(unnamed)).toBeUndefined();
  });

  it('regression: a model has experts by its family (GLM 4.5 too), or by what the engine found in its file', () => {
    const named = (architecture?: string) => ({ ref: 'local/bfi/m', requires: architecture ? { architecture } : {} });
    for (const family of ['qwen3moe', 'glm4moe']) expect(modelHasExperts(named(family), undefined)).toBe(true);
    for (const row of [named('qwen3'), named()]) {
      expect(modelHasExperts(row, { 'local/bfi/other': experts })).toBe(false);
      expect(modelHasExperts(row, { 'local/bfi/m': experts })).toBe(true);
    }
  });
});
