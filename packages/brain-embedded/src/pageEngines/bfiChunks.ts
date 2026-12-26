/**
 * `BfiEngine.chat`'s callback stream as OpenAI chunks — the `bfi` page engine's output
 * side, split out of `bfiEngine.ts`. The engine runs under its own controller, linked to
 * the request's signal and aborted when the consumer stops early (the shim returns the
 * iterator on a cancelled body), so generation never outlives the turn. A wasm trap
 * reported while it streams (`crashes`) ends it with that error instead of a hang — a
 * trap inside the engine's async work never settles its promise.
 */
import { createPushStream } from '@seanhogg/builderforce-local-inference';
import { reportPageEngineFailure } from './engineFailure';
import { abortReason, type ChatCompletionChunk } from './types';
import type { BfiEngineInstance } from './bfiEngine';

/** Where a trap is announced to every stream in flight. */
export type BfiCrashes = Set<(error: unknown) => void>;

/** The closing chunk's `usage` field carrying the engine's `reusedPrefixTokens` — ONE name, read by the perf harness. */
export const REUSED_PREFIX_USAGE_KEY = 'reused_prefix_tokens';

function reportChunkFailure(e: unknown): void {
  reportPageEngineFailure('bfi', 'chunk', e instanceof SyntaxError ? 'Invalid engine JSON' : 'Unreadable engine response');
}

/** The completion's closing chunk — its finish reason and usage — so the streamer sees
 *  them even when the engine's own chunks did not carry them. */
function closingChunk(finalJson: string): ChatCompletionChunk | null {
  try {
    const final = JSON.parse(finalJson) as {
      prompt_folded?: boolean;
      model?: string;
      choices?: Array<{ finish_reason?: string | null }>;
      usage?: Record<string, unknown>;
      /** The engine's prefix-KV reuse signal (Rust `prefix.rs`): prompt tokens it did not prefill. */
      reusedPrefixTokens?: number;
    };
    if (final.prompt_folded === true) console.info('[bfi] prompt_folded=true');
    const finish = final.choices?.[0]?.finish_reason ?? null;
    const reused = typeof final.reusedPrefixTokens === 'number' ? { [REUSED_PREFIX_USAGE_KEY]: final.reusedPrefixTokens } : {};
    const usage = final.usage || Object.keys(reused).length > 0 ? { ...final.usage, ...reused } : undefined;
    if (!finish && !usage) return null;
    return {
      ...(final.model ? { model: final.model } : {}),
      choices: [{ index: 0, delta: {}, finish_reason: finish }],
      ...(usage ? { usage } : {}),
    };
  } catch (e) {
    reportChunkFailure(e);
    return null;
  }
}

/**
 * `BfiEngine.chat`'s callback stream as an async iterable. The engine runs under its own
 * controller, linked to the request's signal and aborted when the consumer stops early
 * (the shim returns the iterator on a cancelled body), so generation never outlives the
 * turn. The callback-to-iterator queue is local-inference's `createPushStream` (the owner).
 */
export async function* bfiChunks(
  engine: BfiEngineInstance,
  requestJson: string,
  signal: AbortSignal | undefined,
  mapError: (e: unknown) => unknown,
  crashes: BfiCrashes,
): AsyncGenerator<ChatCompletionChunk> {
  const controller = new AbortController();
  const onAbort = () => controller.abort(signal?.reason);
  signal?.addEventListener('abort', onAbort, { once: true });
  const stream = createPushStream<ChatCompletionChunk>();
  const onCrash = (error: unknown): void => stream.fail(signal?.aborted ? abortReason(signal) : mapError(error));
  crashes.add(onCrash);
  engine
    .chat(
      requestJson,
      (json) => {
        try {
          stream.push(JSON.parse(json) as ChatCompletionChunk);
        } catch (e) {
          // A malformed chunk is dropped (the closing chunk still carries the outcome),
          // and said so.
          reportChunkFailure(e);
        }
      },
      controller.signal,
    )
    .then(
      (final) => {
        const closing = closingChunk(final);
        if (closing) stream.push(closing);
        stream.end();
      },
      (error: unknown) => stream.fail(signal?.aborted ? abortReason(signal) : mapError(error)),
    );
  try {
    yield* stream.iterate(() => controller.abort());
  } finally {
    crashes.delete(onCrash);
    signal?.removeEventListener('abort', onAbort);
  }
}
