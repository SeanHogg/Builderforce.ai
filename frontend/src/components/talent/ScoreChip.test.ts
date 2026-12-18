import { describe, expect, it } from 'vitest';
import { ScoreChip } from './ScoreChip';

const styleOf = (score: number) =>
  (ScoreChip({ score }) as unknown as { props: { style: Record<string, unknown> } }).props.style;

describe('regression: ScoreChip tints from the theme status tokens, not hard-coded rgba', () => {
  it.each([
    [90, '--success'],
    [60, '--warning'],
    [10, '--error'],
  ])('score %i uses var(%s) for text and a 16%% color-mix for the tint', (score, token) => {
    const style = styleOf(score);
    expect(style.color).toBe(`var(${token})`);
    expect(style.background).toBe(`color-mix(in srgb, var(${token}) 16%, transparent)`);
    expect(String(style.background)).not.toMatch(/rgba\(/);
  });

  it('keeps the band edges: 75 is success, 50 is warning', () => {
    expect(styleOf(75).color).toBe('var(--success)');
    expect(styleOf(74.9).color).toBe('var(--warning)');
    expect(styleOf(50).color).toBe('var(--warning)');
    expect(styleOf(49.9).color).toBe('var(--error)');
  });
});
