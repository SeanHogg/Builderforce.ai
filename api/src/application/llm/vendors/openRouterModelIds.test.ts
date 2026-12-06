import { describe, expect, it } from 'vitest';
import * as ids from './openRouterModelIds';
import { CHEAPEST_PAID_CODER, PREMIUM_FALLBACK_MODELS } from '../modelPoolFallbacks';
import { CODING_MODEL_POOL } from '../modelPool';
import { WEAK_FLASH_CODERS } from '../poolRouting';

describe('openRouterModelIds', () => {
  it('regression: the named constants are the ids previously hard-coded in application code', () => {
    expect(ids.OPENAI_GPT_4_1).toBe('openai/gpt-4.1');
    expect(ids.QWEN3_7_PLUS).toBe('qwen/qwen3.7-plus');
    expect(ids.DEEPSEEK_V4_FLASH).toBe('deepseek/deepseek-v4-flash');
    expect(ids.GEMMA_4_26B_FREE).toBe('google/gemma-4-26b-a4b-it:free');
    expect(ids.GEMINI_2_5_FLASH_LITE_OPENROUTER).toBe('google/gemini-2.5-flash-lite');
    expect(ids.GROK_3_MINI).toBe('x-ai/grok-3-mini');
    expect(ids.MINIMAX_M2_5_FREE).toBe('minimax/minimax-m2.5:free');
    expect(ids.OPENAI_GPT_4O).toBe('openai/gpt-4o');
    expect(ids.OPENAI_O1).toBe('openai/o1');
    expect(ids.OPENAI_O3).toBe('openai/o3');
    expect(ids.ANTHROPIC_CLAUDE_OPUS_4).toBe('anthropic/claude-opus-4');
    expect(ids.ANTHROPIC_CLAUDE_OPUS_4_1).toBe('anthropic/claude-opus-4-1');
  });

  it('regression: pools and fallbacks still choose the same models', () => {
    expect(CHEAPEST_PAID_CODER).toBe('deepseek/deepseek-v4-flash');
    expect(PREMIUM_FALLBACK_MODELS).toContain('google/gemini-2.5-flash-lite');
    expect(CODING_MODEL_POOL).toEqual(expect.arrayContaining([
      'openai/gpt-4.1', 'qwen/qwen3.7-plus', 'deepseek/deepseek-v4-flash', 'google/gemma-4-26b-a4b-it:free',
    ]));
    expect(WEAK_FLASH_CODERS.has('minimax/minimax-m2.5:free')).toBe(true);
  });
});
