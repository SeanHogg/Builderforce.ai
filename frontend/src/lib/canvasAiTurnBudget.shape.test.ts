import { describe, expect, it } from 'vitest';
import { CANVAS_BUILD_RESPONSE_TOKENS, canvasTurnShape } from './canvasAiTurnBudget';

describe('canvasTurnShape — afterTruncation', () => {
  it('omits reasoning when no shaping is set', () => {
    const shape = canvasTurnShape(CANVAS_BUILD_RESPONSE_TOKENS, undefined, { afterTruncation: true });

    expect(shape).toEqual({ maxTokens: CANVAS_BUILD_RESPONSE_TOKENS });
    expect('reasoning' in shape).toBe(false);
  });

  it('omits reasoning even when the composer asked for Thinking', () => {
    const shape = canvasTurnShape(CANVAS_BUILD_RESPONSE_TOKENS, { effort: 'quick' as never, thinking: true }, { afterTruncation: true });

    expect('reasoning' in shape).toBe(false);
    expect(shape.maxTokens).toBeGreaterThanOrEqual(CANVAS_BUILD_RESPONSE_TOKENS);
  });

  it('regression: the default is unchanged — reasoning: low with no shaping, the level with Thinking, none without it', () => {
    expect(canvasTurnShape(3_200, undefined)).toEqual({ maxTokens: 3_200, reasoning: { level: 'low' } });
    expect(canvasTurnShape(3_200, undefined, { afterTruncation: false })).toEqual({ maxTokens: 3_200, reasoning: { level: 'low' } });
    expect(canvasTurnShape(3_200, { effort: 'quick' as never, thinking: true })?.reasoning).toBeDefined();
    expect('reasoning' in canvasTurnShape(3_200, { effort: 'quick' as never, thinking: false })).toBe(false);
  });
});
