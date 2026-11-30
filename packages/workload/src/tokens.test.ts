import { estimateTokens } from '@seanhogg/builderforce-memory/tokens';
import { CHARS_PER_TOKEN, CHARS_PER_TOKEN as TOOL_RESULT_CHARS_PER_TOKEN } from '@builderforce/tool-output-policy';
import { describe, expect, it } from 'vitest';
import { estimateTokensFromChars, estimateTokensFromText } from './tokens';

describe('tokens', () => {
  it('regression: the text estimate is memory estimateTokens; absent text is zero', () => {
    for (const text of ['a', 'abcd', 'abcde', 'x'.repeat(1001)]) {
      expect(estimateTokensFromText(text)).toBe(estimateTokens(text));
    }
    expect(estimateTokensFromText(null)).toBe(0);
    expect(estimateTokensFromText('')).toBe(0);
  });

  it('regression: the chars-per-token figure is the one tool-output-policy constant', () => {
    expect(CHARS_PER_TOKEN).toBe(TOOL_RESULT_CHARS_PER_TOKEN);
    expect(estimateTokensFromChars(1001)).toBe(estimateTokens('x'.repeat(1001)));
  });
});
