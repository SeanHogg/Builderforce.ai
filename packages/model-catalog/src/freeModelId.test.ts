import { describe, expect, it } from 'vitest';
import { isFreeModelId } from './tier.js';

describe('isFreeModelId — THE `:free` model test (OpenRouter `<org>/<model>:free`)', () => {
  it('is true for a `:free` variant, with or without a routing prefix', () => {
    expect(isFreeModelId('foo/bar:free')).toBe(true);
    expect(isFreeModelId('openrouter/foo/bar:free')).toBe(true);
    expect(isFreeModelId('nvidia/nemotron-3-ultra-550b-a55b:free')).toBe(true);
  });

  it('is case-insensitive', () => {
    expect(isFreeModelId('Foo/Bar:FREE')).toBe(true);
  });

  it('is false for a paid id', () => {
    expect(isFreeModelId('foo/bar')).toBe(false);
    expect(isFreeModelId('foo/bar:nitro')).toBe(false);
    expect(isFreeModelId('')).toBe(false);
  });

  it('requires `:free` as the LAST variant suffix: a longer suffix or a `-free` name is not a free id', () => {
    expect(isFreeModelId('foo/bar:free-preview')).toBe(false);
    expect(isFreeModelId('foo/bar:free:extended')).toBe(false);
    expect(isFreeModelId('opencode/glm-5-free')).toBe(false);
    expect(isFreeModelId('foo/free')).toBe(false);
  });
});
