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
import { cancellableRelay, deliveredTextOf, estimateCancelledUsage } from './streamCancel';

const SOURCE = 'application/llm/sseUsageMeter.ts';

export function meterSseStream(
  source: ReadableStream<Uint8Array>,
  observe: (frame: unknown) => void,
  /** `cancelled`: the client hung up before the end (§8.5: it is still charged, see `streamCancel.ts`). */
  onEnd: (cancelled: boolean) => void,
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
  const finish = (cancelled: boolean): void => {
    if (ended) return;
    ended = true;
    try { observeFrames(parser.push(decoder.decode())); observeFrames(parser.end()); onEnd(cancelled); }
    catch (error) { reportCaughtError(error, { source: SOURCE, operation: 'meterSseStream.end' }); }
  };
  return cancellableRelay(source, {
    chunk(value, controller) {
      controller.enqueue(value); // forwarded first — metering never delays the client
      try { observeFrames(parser.push(decoder.decode(value, { stream: true }))); }
      catch (error) { reportCaughtError(error, { source: SOURCE, operation: 'meterSseStream.chunk' }); }
    },
    done: () => finish(false),
    // A client that hangs up mid-stream still spent the tokens seen so far.
    cancelled: () => finish(true),
  });
}

/** Options every metered passthrough takes: the request's prompt estimate, charged if the client cancels before the usage frame. */
export interface MeterOptions { promptTokensEstimate?: number }

/** `meterSseStream` over an Anthropic Messages stream, reporting the folded usage at the end. */
export function meterAnthropicStream(
  source: ReadableStream<Uint8Array>,
  onUsage: (usage: LlmUsage) => void,
  opts: MeterOptions = {},
): ReadableStream<Uint8Array> {
  const usage = new AnthropicStreamUsage();
  let finalUsageSeen = false; // `message_delta` carries the final cumulative output count
  let deliveredChars = 0;
  return meterSseStream(
    source,
    (frame) => {
      usage.observe(frame);
      if ((frame as { type?: string; usage?: unknown }).type === 'message_delta' && (frame as { usage?: unknown }).usage) finalUsageSeen = true;
      deliveredChars += deliveredTextOf(frame).length;
    },
    (cancelled) => {
      const reported = anthropicUsageToLlmUsage(usage.result());
      if (!cancelled || finalUsageSeen) { onUsage(reported); return; }
      // `message_start` already reported the real input count; the output is estimated from what was delivered.
      const estimated = estimateCancelledUsage({
        promptTokens: reported.promptTokens || opts.promptTokensEstimate, deliveredChars, reportedCompletionTokens: reported.completionTokens,
      });
      if (estimated) onUsage({ ...reported, ...estimated });
    },
  );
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
  opts: MeterOptions = {},
): ReadableStream<Uint8Array> {
  let usage = responsesUsageToLlmUsage(undefined);
  let completed = false;
  let deliveredChars = 0;
  return meterSseStream(
    source,
    (frame) => {
      const f = frame as ResponsesUsageFrame;
      if (f.type === 'response.completed' && f.response?.usage) { usage = responsesUsageToLlmUsage(f.response.usage); completed = true; }
      deliveredChars += deliveredTextOf(frame).length;
    },
    (cancelled) => {
      if (!cancelled || completed) { onUsage(usage); return; }
      const estimated = estimateCancelledUsage({ promptTokens: opts.promptTokensEstimate, deliveredChars });
      if (estimated) onUsage(estimated);
    },
  );
}
