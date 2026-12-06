/**
 * Incremental usage metering for a PROXIED SSE body.
 *
 * `meterSseStream` returns a pass-through of `source`: every chunk is forwarded the
 * moment it arrives, and a copy of its text is fed to the SSE frame parser as it goes,
 * so the whole stream is never held in memory (the old BYO meter `tee()`d the body and
 * read the second branch to a string — a long agent turn buffered in full, and a stalled
 * client back-pressured the tee). Each JSON `data:` frame is handed to `observe`;
 * `onEnd` fires once the stream completes, after the last frame. Metering is best-effort:
 * a failure in `observe`/`onEnd` is reported and never breaks the client's stream.
 */
import { createSseFrameParser, type SseFrame } from '@builderforce/agent-tools/a2a/sse';
import { AnthropicStreamUsage } from '@seanhogg/builderforce-memory/wire';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { anthropicUsageToLlmUsage } from './anthropicSseUsage';
import type { LlmUsage } from './proxyTypes';

const SOURCE = 'application/llm/sseUsageMeter.ts';

export function meterSseStream(
  source: ReadableStream<Uint8Array>,
  observe: (frame: unknown) => void,
  onEnd: () => void,
): ReadableStream<Uint8Array> {
  const decoder = new TextDecoder();
  const parser = createSseFrameParser();
  const observeFrames = (frames: SseFrame[]): void => {
    for (const { data } of frames) {
      if (!data.startsWith('{')) continue; // `[DONE]` and other non-JSON sentinels
      try { observe(JSON.parse(data)); }
      catch (error) { reportCaughtError(error, { source: SOURCE, operation: 'meterSseStream.frame' }); }
    }
  };
  let ended = false;
  const finish = (): void => {
    if (ended) return;
    ended = true;
    try { observeFrames(parser.push(decoder.decode())); observeFrames(parser.end()); onEnd(); }
    catch (error) { reportCaughtError(error, { source: SOURCE, operation: 'meterSseStream.end' }); }
  };
  return source.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      controller.enqueue(chunk); // forwarded first — metering never delays the client
      try { observeFrames(parser.push(decoder.decode(chunk, { stream: true }))); }
      catch (error) { reportCaughtError(error, { source: SOURCE, operation: 'meterSseStream.chunk' }); }
    },
    flush: finish,
    // A client that hangs up mid-stream still spent the tokens seen so far.
    cancel: finish,
  } as Transformer<Uint8Array, Uint8Array>));
}

/** `meterSseStream` over an Anthropic Messages stream, reporting the folded usage at the end. */
export function meterAnthropicStream(
  source: ReadableStream<Uint8Array>,
  onUsage: (usage: LlmUsage) => void,
): ReadableStream<Uint8Array> {
  const usage = new AnthropicStreamUsage();
  return meterSseStream(source, (frame) => usage.observe(frame), () => onUsage(anthropicUsageToLlmUsage(usage.result())));
}

interface ResponsesUsageFrame {
  type?: string;
  response?: { usage?: { input_tokens?: number; output_tokens?: number; total_tokens?: number; input_tokens_details?: { cached_tokens?: number } } };
}

/** The ledger usage of an OpenAI Responses `usage` object (`input_tokens` includes the cached subset). */
export function responsesUsageToLlmUsage(u: NonNullable<ResponsesUsageFrame['response']>['usage']): LlmUsage {
  const promptTokens = u?.input_tokens ?? 0;
  const completionTokens = u?.output_tokens ?? 0;
  const cached = u?.input_tokens_details?.cached_tokens;
  return {
    promptTokens,
    completionTokens,
    totalTokens: u?.total_tokens ?? promptTokens + completionTokens,
    ...(typeof cached === 'number' ? { cacheReadTokens: cached } : {}),
  };
}

/** `meterSseStream` over a Responses stream: usage rides the terminal `response.completed` frame. */
export function meterResponsesStream(
  source: ReadableStream<Uint8Array>,
  onUsage: (usage: LlmUsage) => void,
): ReadableStream<Uint8Array> {
  let usage: LlmUsage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
  return meterSseStream(
    source,
    (frame) => {
      const f = frame as ResponsesUsageFrame;
      if (f.type === 'response.completed' && f.response?.usage) usage = responsesUsageToLlmUsage(f.response.usage);
    },
    () => onUsage(usage),
  );
}
