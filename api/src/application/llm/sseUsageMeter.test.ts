import { describe, expect, it, vi } from 'vitest';
import { meterAnthropicStream, meterResponsesStream, meterSseStream, responsesUsageToLlmUsage } from './sseUsageMeter';

const enc = new TextEncoder();

/** A source the test pushes into by hand, so "before the stream ends" is observable. */
function manualStream() {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({ start(c) { controller = c; } });
  return { stream, push: (s: string) => controller.enqueue(enc.encode(s)), close: () => controller.close() };
}

const frame = (o: unknown) => `data: ${JSON.stringify(o)}\n\n`;

describe('meterSseStream', () => {
  it('regression: forwards the first chunk BEFORE the stream ends and meters incrementally, never buffering the body', async () => {
    const src = manualStream();
    const onEnd = vi.fn();
    const seen: unknown[] = [];
    const reader = meterSseStream(src.stream, (f) => seen.push(f), onEnd).getReader();

    src.push(frame({ n: 1 }));
    const first = await reader.read(); // resolves while the source is still open
    expect(first.done).toBe(false);
    expect(new TextDecoder().decode(first.value)).toContain('"n":1');
    expect(seen).toEqual([{ n: 1 }]);
    expect(onEnd).not.toHaveBeenCalled();

    src.push(frame({ n: 2 }));
    await reader.read();
    expect(seen).toEqual([{ n: 1 }, { n: 2 }]);

    src.close();
    expect((await reader.read()).done).toBe(true);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('parses a frame split across chunks and skips non-JSON sentinels', async () => {
    const src = manualStream();
    const seen: unknown[] = [];
    const metered = meterSseStream(src.stream, (f) => seen.push(f), () => undefined);
    const drained = new Response(metered).text();
    src.push('data: {"a"');
    src.push(':1}\n\ndata: [DONE]\n\n');
    src.close();
    await drained;
    expect(seen).toEqual([{ a: 1 }]);
  });

  it('a throwing observer never breaks the client stream', async () => {
    const src = manualStream();
    const onEnd = vi.fn();
    const drained = new Response(meterSseStream(src.stream, () => { throw new Error('boom'); }, onEnd)).text();
    src.push(frame({ x: 1 }));
    src.close();
    expect(await drained).toContain('"x":1');
    expect(onEnd).toHaveBeenCalledTimes(1);
  });
});

describe('meterAnthropicStream', () => {
  it('folds input + cache from message_start and output from message_delta, reported once at the end', async () => {
    const src = manualStream();
    const onUsage = vi.fn();
    const drained = new Response(meterAnthropicStream(src.stream, onUsage)).text();
    src.push(frame({ type: 'message_start', message: { usage: { input_tokens: 10, cache_read_input_tokens: 4 } } }));
    src.push(frame({ type: 'message_delta', usage: { output_tokens: 7 } }));
    expect(onUsage).not.toHaveBeenCalled();
    src.close();
    await drained;
    expect(onUsage).toHaveBeenCalledTimes(1);
    const usage = onUsage.mock.calls[0]![0];
    expect(usage.completionTokens).toBe(7);
    expect(usage.cacheReadTokens).toBe(4);
    expect(usage.promptTokens).toBe(14);
  });
});

describe('meterResponsesStream', () => {
  it('takes usage from the terminal response.completed frame', async () => {
    const src = manualStream();
    const onUsage = vi.fn();
    const drained = new Response(meterResponsesStream(src.stream, onUsage)).text();
    src.push(frame({ type: 'response.output_text.delta', delta: 'hi' }));
    src.push(frame({ type: 'response.completed', response: { usage: { input_tokens: 20, output_tokens: 5, input_tokens_details: { cached_tokens: 8 } } } }));
    src.close();
    await drained;
    expect(onUsage).toHaveBeenCalledWith({ promptTokens: 20, completionTokens: 5, totalTokens: 25, cacheReadTokens: 8 });
  });
});

describe('responsesUsageToLlmUsage', () => {
  it('defaults a missing usage object to zeros', () => {
    expect(responsesUsageToLlmUsage(undefined)).toEqual({ promptTokens: 0, completionTokens: 0, totalTokens: 0 });
  });
});
