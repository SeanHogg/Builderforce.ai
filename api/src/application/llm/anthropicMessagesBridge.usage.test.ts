/**
 * regression: a translated `/v1/messages` stream meters through THE wire → ledger usage
 * mapping (`toLlmUsage`), so cache and reasoning tiers reach the usage row (COM-G030).
 * Before, the bridge kept only prompt/completion tokens and the stream was billed uncached.
 */
import { describe, expect, it } from 'vitest';
import { createAnthropicStreamEncoder, pipeOpenAiSseToAnthropic } from './anthropicMessagesBridge';
import type { LlmUsage } from './proxyTypes';
import { cachedUsageOf } from './proxyResponseCache';

function sseBody(frames: unknown[]): ReadableStream<Uint8Array> {
  const text = frames.map((f) => `data: ${JSON.stringify(f)}\n\n`).join('') + 'data: [DONE]\n\n';
  return new ReadableStream({
    start(c) { c.enqueue(new TextEncoder().encode(text)); c.close(); },
  });
}

async function drain(stream: ReadableStream<Uint8Array>): Promise<void> {
  const reader = stream.getReader();
  while (!(await reader.read()).done) { /* consume */ }
}

describe('pipeOpenAiSseToAnthropic usage', () => {
  it('regression: carries cache and reasoning tiers from the final usage frame to onUsage', async () => {
    let seen: LlmUsage | undefined;
    const out = pipeOpenAiSseToAnthropic(
      sseBody([
        { choices: [{ delta: { content: 'hi' } }] },
        {
          choices: [],
          usage: {
            prompt_tokens: 1000, completion_tokens: 200, total_tokens: 1200,
            prompt_tokens_details: { cached_tokens: 600 },
            completion_tokens_details: { reasoning_tokens: 50 },
          },
        },
      ]),
      createAnthropicStreamEncoder({ messageId: 'm1', model: 'x/y' }),
      (u) => { seen = u; },
    );
    await drain(out);
    expect(seen).toMatchObject({ promptTokens: 1000, completionTokens: 200, totalTokens: 1200 });
    expect(seen?.cacheReadTokens).toBe(600);
    expect(seen?.reasoningTokens).toBe(50);
  });

  it('a stream with no usage frame meters zeros (never undefined)', async () => {
    let seen: LlmUsage | undefined;
    await drain(pipeOpenAiSseToAnthropic(
      sseBody([{ choices: [{ delta: { content: 'hi' } }] }]),
      createAnthropicStreamEncoder({ messageId: 'm1', model: 'x/y' }),
      (u) => { seen = u; },
    ));
    expect(seen).toEqual({ promptTokens: 0, completionTokens: 0, totalTokens: 0 });
  });
});

describe('cachedUsageOf', () => {
  it('regression: a replayed cached body keeps its cache tier and derives a missing total', () => {
    expect(cachedUsageOf({ usage: { prompt_tokens: 10, completion_tokens: 5, prompt_tokens_details: { cached_tokens: 4 } } }))
      .toEqual({ promptTokens: 10, completionTokens: 5, totalTokens: 15, cacheReadTokens: 4 });
  });

  it('answers undefined when the body reported no tokens', () => {
    expect(cachedUsageOf({ usage: { prompt_tokens: 0, completion_tokens: 0 } })).toBeUndefined();
    expect(cachedUsageOf({})).toBeUndefined();
  });
});
