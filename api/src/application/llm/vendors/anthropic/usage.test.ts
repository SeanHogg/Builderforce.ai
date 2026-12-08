import { describe, expect, it } from 'vitest';
import { anthropicCacheCounts, anthropicPromptTokens, toOpenAiUsage } from './usage';
import { toOpenAIResponse } from './response';
import { anthropicEventToOpenAiChunks, newAnthropicStreamState } from './stream';

describe('anthropic usage helpers', () => {
  it('anthropicPromptTokens sums input and both cache counts', () => {
    expect(anthropicPromptTokens({ inputTokens: 10, cacheReadTokens: 5, cacheCreationTokens: 2 })).toBe(17);
    expect(anthropicPromptTokens({})).toBe(0);
  });

  it('anthropicCacheCounts omits absent fields', () => {
    expect(anthropicCacheCounts(undefined)).toEqual({});
    expect(anthropicCacheCounts({ cache_read_input_tokens: 3 })).toEqual({ cacheReadTokens: 3 });
  });

  it('toOpenAiUsage totals and only emits cache fields when reported', () => {
    expect(toOpenAiUsage(12, 4)).toEqual({ prompt_tokens: 12, completion_tokens: 4, total_tokens: 16 });
    expect(toOpenAiUsage(12, 4, 3, 0)).toEqual({
      prompt_tokens: 12, completion_tokens: 4, total_tokens: 16,
      cache_read_input_tokens: 3, cache_creation_input_tokens: 0,
    });
  });

  it('regression: JSON and stream paths build identical usage objects via toOpenAiUsage', () => {
    const usage = { input_tokens: 10, output_tokens: 4, cache_read_input_tokens: 5, cache_creation_input_tokens: 2 };
    const json = toOpenAIResponse({ content: [], usage }, 'm').usage;

    const st = newAnthropicStreamState('m');
    anthropicEventToOpenAiChunks({ type: 'message_start', message: { usage } }, st);
    anthropicEventToOpenAiChunks({ type: 'message_delta', delta: {}, usage: { output_tokens: 4 } }, st);
    const chunks = anthropicEventToOpenAiChunks({ type: 'message_stop' }, st);
    const streamUsage = chunks[chunks.length - 1]!.usage;

    expect(streamUsage).toEqual(json);
    expect(json).toEqual({
      prompt_tokens: 17, completion_tokens: 4, total_tokens: 21,
      cache_read_input_tokens: 5, cache_creation_input_tokens: 2,
    });
  });
});
