/**
 * §8.5: a client that disconnects is charged for the tokens the vendor billed. Every metered
 * /v1/messages stream (the OpenAI → Anthropic bridge, the BYO Anthropic and Responses
 * passthroughs) reports ONE usage at once on a cancel, and stops the upstream.
 */
import { describe, expect, it, vi } from 'vitest';
import { cancellableRelay, deliveredTextOf, estimateCancelledUsage } from './streamCancel';
import { createAnthropicStreamEncoder, pipeOpenAiSseToAnthropic } from './anthropicMessagesBridge';
import { meterAnthropicStream, meterResponsesStream } from './sseUsageMeter';
import type { LlmUsage } from './proxyTypes';

const enc = new TextEncoder();
const frame = (o: unknown) => `data: ${JSON.stringify(o)}\n\n`;

/** An upstream that sends `frames` and then stays open (the vendor is still generating). */
function openUpstream(frames: string[]) {
  const cancelled = vi.fn();
  const stream = new ReadableStream<Uint8Array>({
    start(c) { for (const f of frames) c.enqueue(enc.encode(f)); },
    cancel: cancelled,
  });
  return { stream, cancelled };
}

/** Read until something arrives, then hang up. */
async function readThenCancel(stream: ReadableStream<Uint8Array>, reads = 1): Promise<void> {
  const reader = stream.getReader();
  for (let i = 0; i < reads; i += 1) await reader.read();
  await reader.cancel('client went away');
}

describe('estimateCancelledUsage', () => {
  it('charges the prompt estimate plus ~4 chars/token of delivered output', () => {
    expect(estimateCancelledUsage({ promptTokens: 100, deliveredChars: 8 })).toEqual({ promptTokens: 100, completionTokens: 2, totalTokens: 102 });
  });
  it('keeps a larger output count the vendor already reported', () => {
    expect(estimateCancelledUsage({ promptTokens: 10, deliveredChars: 4, reportedCompletionTokens: 5 })).toMatchObject({ completionTokens: 5 });
  });
  it('is null when nothing at all was spent', () => {
    expect(estimateCancelledUsage({ deliveredChars: 0 })).toBeNull();
  });
});

describe('deliveredTextOf', () => {
  it('reads the three wire shapes', () => {
    expect(deliveredTextOf({ choices: [{ delta: { content: 'ab', tool_calls: [{ function: { name: 'f', arguments: '{}' } }] } }] })).toBe('abf{}');
    expect(deliveredTextOf({ type: 'content_block_delta', delta: { type: 'text_delta', text: 'hi' } })).toBe('hi');
    expect(deliveredTextOf({ type: 'response.output_text.delta', delta: 'yo' })).toBe('yo');
    expect(deliveredTextOf({ type: 'message_stop' })).toBe('');
  });
});

describe('cancellableRelay', () => {
  it('tells a client cancel from a normal end, and cancels the upstream', async () => {
    const up = openUpstream(['x']);
    const hooks = { chunk: vi.fn((v: Uint8Array, c: ReadableStreamDefaultController<Uint8Array>) => c.enqueue(v)), done: vi.fn(), cancelled: vi.fn() };
    await readThenCancel(cancellableRelay(up.stream, hooks));
    expect(hooks.cancelled).toHaveBeenCalledTimes(1);
    expect(hooks.done).not.toHaveBeenCalled();
    expect(up.cancelled).toHaveBeenCalledTimes(1);
  });
});

describe('/v1/messages streams charge a client disconnect', () => {
  it('regression: the OpenAI → Anthropic bridge reports an estimate at once when the client cancels before the usage frame', async () => {
    const onUsage = vi.fn<(u: LlmUsage) => void>();
    const up = openUpstream([frame({ model: 'm', choices: [{ delta: { content: '12345678' } }] })]);
    const encoder = createAnthropicStreamEncoder({ messageId: 'msg_1', model: 'm' });
    await readThenCancel(pipeOpenAiSseToAnthropic(up.stream, encoder, onUsage, { promptTokensEstimate: 100 }));
    expect(onUsage).toHaveBeenCalledTimes(1);
    expect(onUsage.mock.calls[0]![0]).toEqual({ promptTokens: 100, completionTokens: 2, totalTokens: 102 });
    expect(up.cancelled).toHaveBeenCalledTimes(1);
  });

  it('the bridge reports the vendor counts, not an estimate, when the usage frame already came', async () => {
    const onUsage = vi.fn<(u: LlmUsage) => void>();
    const up = openUpstream([frame({ choices: [{ delta: { content: 'hi' } }], usage: { prompt_tokens: 7, completion_tokens: 3, total_tokens: 10 } })]);
    const encoder = createAnthropicStreamEncoder({ messageId: 'msg_1', model: 'm' });
    await readThenCancel(pipeOpenAiSseToAnthropic(up.stream, encoder, onUsage, { promptTokensEstimate: 100 }));
    expect(onUsage.mock.calls[0]![0]).toMatchObject({ promptTokens: 7, completionTokens: 3, totalTokens: 10 });
  });

  it('regression: the BYO Anthropic passthrough charges the reported input plus the delivered output on a cancel', async () => {
    const onUsage = vi.fn<(u: LlmUsage) => void>();
    const up = openUpstream([
      frame({ type: 'message_start', message: { usage: { input_tokens: 40, output_tokens: 1 } } }),
      frame({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: '1234567890123456' } }),
    ]);
    await readThenCancel(meterAnthropicStream(up.stream, onUsage, { promptTokensEstimate: 999 }), 2);
    expect(onUsage).toHaveBeenCalledTimes(1);
    expect(onUsage.mock.calls[0]![0]).toMatchObject({ promptTokens: 40, completionTokens: 4, totalTokens: 44 });
    expect(up.cancelled).toHaveBeenCalledTimes(1);
  });

  it('regression: the Responses passthrough charges an estimate on a cancel before response.completed', async () => {
    const onUsage = vi.fn<(u: LlmUsage) => void>();
    const up = openUpstream([frame({ type: 'response.output_text.delta', delta: '12345678' })]);
    await readThenCancel(meterResponsesStream(up.stream, onUsage, { promptTokensEstimate: 50 }));
    expect(onUsage.mock.calls[0]![0]).toEqual({ promptTokens: 50, completionTokens: 2, totalTokens: 52 });
  });
});
