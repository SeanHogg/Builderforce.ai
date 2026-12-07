/**
 * CHARGING A CLIENT DISCONNECT — the one implementation every metered SSE stream shares
 * (the chat trace tee, the Messages ⇄ OpenAI bridge, the BYO passthrough meters).
 *
 * §8.5: "a client that disconnects is charged for the tokens the vendor billed". When the
 * client cancels before the final usage frame, the stream reports ONE usage at once — the
 * vendor's counts it has seen, else an ESTIMATE (the request's prompt estimate plus ~4
 * chars/token over what was delivered) — so its usage row is written and its hold settled
 * now, not when the hold lapses. The estimate carries no vendor-billed figure, so its row's
 * `cost_source` is `estimated`. The upstream is cancelled so nothing more is generated.
 */
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { estimateTokensFromChars } from './tokenUsage';
import type { LlmUsage } from './proxyTypes';

const SOURCE = 'application/llm/streamCancel.ts';

/** The usage of a stream cancelled before its usage frame, or null when nothing at all was spent. */
export function estimateCancelledUsage(input: {
  /** The request's prompt estimate (or the vendor's reported input count, when it arrived). */
  promptTokens?: number;
  /** Characters of model output already delivered (text, tool arguments, thinking). */
  deliveredChars: number;
  /** Output tokens the vendor already reported (an early cumulative count); the larger estimate wins. */
  reportedCompletionTokens?: number;
}): LlmUsage | null {
  const promptTokens = Math.max(0, Math.round(input.promptTokens ?? 0));
  const fromChars = input.deliveredChars > 0 ? estimateTokensFromChars(input.deliveredChars) : 0;
  const completionTokens = Math.max(fromChars, input.reportedCompletionTokens ?? 0);
  const totalTokens = promptTokens + completionTokens;
  return totalTokens > 0 ? { promptTokens, completionTokens, totalTokens } : null;
}

/**
 * The model output one SSE frame delivered, in any of the three wire shapes we proxy:
 * OpenAI chat (`choices[0].delta`), Anthropic Messages (`content_block_delta`) and
 * OpenAI Responses (`response.*.delta`). Empty for anything else.
 */
export function deliveredTextOf(frame: unknown): string {
  if (frame == null || typeof frame !== 'object') return '';
  const f = frame as Record<string, unknown>;
  if (Array.isArray(f.choices)) {
    const delta = ((f.choices[0] as Record<string, unknown> | undefined)?.delta ?? {}) as { content?: unknown; tool_calls?: unknown };
    let text = typeof delta.content === 'string' ? delta.content : '';
    for (const call of Array.isArray(delta.tool_calls) ? delta.tool_calls : []) {
      const fn = (call as { function?: { name?: unknown; arguments?: unknown } }).function;
      if (typeof fn?.name === 'string') text += fn.name;
      if (typeof fn?.arguments === 'string') text += fn.arguments;
    }
    return text;
  }
  if (f.type === 'content_block_delta' && f.delta && typeof f.delta === 'object') {
    const d = f.delta as { text?: unknown; partial_json?: unknown; thinking?: unknown };
    return [d.text, d.partial_json, d.thinking].filter((s): s is string => typeof s === 'string').join('');
  }
  if (typeof f.type === 'string' && f.type.startsWith('response.') && f.type.endsWith('.delta') && typeof f.delta === 'string') return f.delta;
  return '';
}

/** What a {@link cancellableRelay} does with the upstream. */
export interface RelayHooks {
  /** One upstream chunk: forward it (or its translation) through `controller`. */
  chunk(value: Uint8Array, controller: ReadableStreamDefaultController<Uint8Array>): void;
  /** The upstream ended normally: emit any trailer; the relay closes afterwards. */
  done(controller: ReadableStreamDefaultController<Uint8Array>): void;
  /** The upstream failed mid-stream; the relay then errors the client's stream. */
  failed?(error: unknown): void;
  /** The client went away before the end; the relay then cancels the upstream. */
  cancelled(): void;
}

/**
 * A pull-driven relay of `source` that knows WHY it ended — done, failed or cancelled by the
 * client — so a disconnect can be charged. Reads only as fast as the client does.
 */
export function cancellableRelay(source: ReadableStream<Uint8Array>, hooks: RelayHooks): ReadableStream<Uint8Array> {
  const reader = source.getReader();
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      let next: ReadableStreamReadResult<Uint8Array>;
      try {
        next = await reader.read();
      } catch (error) {
        hooks.failed?.(error);
        controller.error(error);
        return;
      }
      if (next.done) {
        hooks.done(controller);
        controller.close();
        return;
      }
      hooks.chunk(next.value, controller);
    },
    cancel(reason) {
      hooks.cancelled();
      return reader.cancel(reason).catch((error) => { /* the upstream may already be closed */
        reportCaughtError(error, { source: SOURCE, operation: 'cancellableRelay.cancel' });
      });
    },
  });
}
