import { describe, expect, it } from 'vitest';
import { MAX_FAILOVER_MODELS, cleanFailoverModelIds } from './failoverModels.js';

describe('cleanFailoverModelIds', () => {
  it('trims, dedupes, drops non-strings and the excluded id', () => {
    expect(cleanFailoverModelIds([' a ', 'a', '', 3, 'b', 'c'], 'b')).toEqual(['a', 'c']);
  });
  it('is empty for a non-array', () => {
    expect(cleanFailoverModelIds('a')).toEqual([]);
  });
  it('regression: stops at the limit (default MAX_FAILOVER_MODELS) instead of cleaning an unbounded input', () => {
    const many = Array.from({ length: 50_000 }, (_, i) => `m${i}`);
    expect(cleanFailoverModelIds(many)).toEqual(many.slice(0, MAX_FAILOVER_MODELS));
    expect(cleanFailoverModelIds(many, null, 3)).toEqual(['m0', 'm1', 'm2']);
  });
  it('the excluded id and duplicates do not count toward the limit', () => {
    expect(cleanFailoverModelIds(['x', 'a', 'a', 'b', 'c'], 'x', 3)).toEqual(['a', 'b', 'c']);
  });
  it('an unbounded limit keeps every distinct id (the BYO pool)', () => {
    const pool = Array.from({ length: 25 }, (_, i) => `p${i}`);
    expect(cleanFailoverModelIds(pool, null, Number.POSITIVE_INFINITY)).toHaveLength(25);
  });
  it('the shared limit is ten', () => {
    expect(MAX_FAILOVER_MODELS).toBe(10);
  });
});
