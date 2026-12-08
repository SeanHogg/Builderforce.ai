import { describe, expect, it } from 'vitest';
import { MAX_FAILOVER_MODELS, cleanFailoverModelIds } from './failoverModels.js';

describe('cleanFailoverModelIds', () => {
  it('trims, dedupes, drops non-strings and the excluded id', () => {
    expect(cleanFailoverModelIds([' a ', 'a', '', 3, 'b', 'c'], 'b')).toEqual(['a', 'c']);
  });
  it('is empty for a non-array', () => {
    expect(cleanFailoverModelIds('a')).toEqual([]);
  });
  it('the shared limit is ten', () => {
    expect(MAX_FAILOVER_MODELS).toBe(10);
  });
});
