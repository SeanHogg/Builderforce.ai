import { describe, expect, it } from 'vitest';
import { ladderModelId } from './roleLadders.js';
import { nativeModelId } from './modelId.js';
import { priceTierFamily } from './priceTiers.js';

describe('nativeModelId', () => {
  it('strips every routing prefix and keeps the tail', () => {
    expect(nativeModelId('direct/anthropic/claude-opus-4-8')).toBe('claude-opus-4-8');
    expect(nativeModelId('openrouter/google/gemma-4-31b-it:free')).toBe('gemma-4-31b-it:free');
  });

  it('returns a bare id unchanged', () => {
    expect(nativeModelId('claude-opus-4-8')).toBe('claude-opus-4-8');
    expect(nativeModelId('')).toBe('');
  });

  it('regression: the ladder and price-tier ids still derive from the one strip', () => {
    expect(ladderModelId('direct/kimi-code/K3')).toBe('k3');
    expect(priceTierFamily('googleai/Gemini-2.5-Pro')).toBe('gemini-2-5-pro');
  });
});
