import { describe, expect, it } from 'vitest';
import { childModelFields, childRunKey } from './childTurnFields';

describe('childModelFields', () => {
  it('regression: a pinned role model is strict; an owner pick that is not pinned stays soft', () => {
    expect(childModelFields({ model: 'a/x', modelStrict: true })).toEqual({ model: 'a/x', modelStrict: true });
    expect(childModelFields({ model: 'a/x' })).toEqual({ model: 'a/x', modelStrict: false });
  });

  it('carries the routing mode and the excluded models', () => {
    expect(childModelFields({ routingMode: 'byo_pool', excludeModels: ['w/writer'] })).toEqual({ routingMode: 'byo_pool', excludeModels: ['w/writer'] });
    expect(childModelFields({ excludeModels: [] })).toEqual({});
  });

  it('regression: a reviewer\'s binding exclusion and its served-model callback reach the turn options', () => {
    const onExcludedModelServed = () => undefined;
    expect(childModelFields({ excludeModels: ['w/writer'], excludeModelsBinding: true, onExcludedModelServed })).toEqual({
      excludeModels: ['w/writer'], excludeModelsBinding: true, onExcludedModelServed,
    });
  });
});

describe('childRunKey', () => {
  it('names the n-th child run of an owner run', () => {
    expect(childRunKey('canvas:s1', 3)).toBe('canvas:s1:child:3');
  });
});
