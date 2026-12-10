import { describe, expect, it } from 'vitest';
import { UNLISTED_ANTHROPIC_MAX_OUTPUT_TOKENS, maxOutputTokensOf } from './index.js';

describe('maxOutputTokensOf', () => {
  it('returns the ceiling of a known model', () => {
    expect(maxOutputTokensOf('claude-sonnet-5-5')).toBe(128_000);
    expect(maxOutputTokensOf('claude-opus-5')).toBe(128_000);
    expect(maxOutputTokensOf('claude-haiku-4-5')).toBe(64_000);
  });

  it('reads a dated snapshot, a routing prefix and the dotted spelling as the same model', () => {
    expect(maxOutputTokensOf('claude-haiku-4-5-20251001')).toBe(64_000);
    expect(maxOutputTokensOf('anthropic/claude-haiku-4.5')).toBe(64_000);
    expect(maxOutputTokensOf('direct/anthropic/claude-opus-5-5')).toBe(128_000);
  });

  it('is undefined for an unknown or non-Anthropic model', () => {
    expect(maxOutputTokensOf('acme/model')).toBeUndefined();
    expect(maxOutputTokensOf('claude-opus-4-1')).toBeUndefined();
    expect(maxOutputTokensOf('')).toBeUndefined();
  });

  it('keeps the unlisted-model fallback at the Claude 5 ceiling', () => {
    expect(UNLISTED_ANTHROPIC_MAX_OUTPUT_TOKENS).toBe(128_000);
  });
});
