/**
 * Prefix-cache decorator: real KV reuse in front of `PageEngine.chatCompletions`.
 *
 * On a chat it tokenizes the prompt with the engine's own tokenizer, finds the longest
 * EXACT stored prefix under the engine's compatibility key (model id, weights hash,
 * tokenizer, positional config, attention config: `compatibility.ts`), restores that KV
 * state, lets the engine decode only the rest, and stores the new prompt state
 * (`prefixStore.ts`: LRU byte bound + radix index). A state under a different
 * compatibility key is unreachable, so a mismatch can never restore. An engine without a
 * `kv` port, or a failure in the cache path, degrades to a plain pass-through: caching
 * can slow nothing down and can never change the generated chunks. Failures are reported
 * through `report`, not swallowed.
 */

import type { LocalRuntimeId } from '@seanhogg/builderforce-local-inference';
import type { ChatCompletionChunk, ChatCompletionsRequest, PageEngine } from '../../pageEngines/types';
import { encodeCompatibilityKey } from './compatibility';
import type { PrefixStore } from './prefixStore';

export interface PrefixCacheOptions {
  store: PrefixStore;
  /** Where cache-path failures are reported, with the engine's runtime (default: nowhere). */
  report?: (message: string, runtime: LocalRuntimeId) => void;
  /** Called once per cached chat with the prompt tokens restored instead of prefilled
   *  (0 = a miss). Not called for an engine without a `kv` port. */
  onReuse?: (tokens: number) => void;
}

const errorMessage = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export function withPrefixCache<E extends PageEngine>(engine: E, options: PrefixCacheOptions): E {
  const { store } = options;
  const report = options.report ?? (() => {});

  async function* stored(
    inner: AsyncIterable<ChatCompletionChunk>,
    snapshot: (() => Promise<void>) | undefined,
    signal: AbortSignal | undefined,
  ): AsyncGenerator<ChatCompletionChunk> {
    yield* inner;
    // Store the prompt state only for a completion that ran to the end.
    if (snapshot && !signal?.aborted) await snapshot();
  }

  async function chatCompletions(body: ChatCompletionsRequest, signal?: AbortSignal): Promise<AsyncIterable<ChatCompletionChunk>> {
    const kv = engine.kv;
    if (!kv) return engine.chatCompletions(body, signal);

    let tokens: number[] | undefined;
    let compatKey = '';
    let reused = 0;
    try {
      tokens = await kv.tokenize(body);
      compatKey = encodeCompatibilityKey(kv.compatibility()).key;
      const hit = store.lookup(compatKey, tokens);
      if (hit && hit.length > 0) {
        await kv.restore(hit.state);
        reused = hit.length;
      }
    } catch (error) {
      report(`prefix cache restore failed, decoding without reuse: ${errorMessage(error)}`, engine.runtime);
      reused = 0;
    }
    options.onReuse?.(reused);

    const inner = await engine.chatCompletions(body, signal);
    const covered = tokens;
    if (!covered || covered.length === 0 || reused === covered.length) return inner;
    return stored(
      inner,
      async () => {
        try {
          const state = await kv.snapshot(covered.length);
          if (state.tokens.length === covered.length) store.insert(compatKey, state);
        } catch (error) {
          report(`prefix cache snapshot failed: ${errorMessage(error)}`, engine.runtime);
        }
      },
      signal,
    );
  }

  // `Object.create` keeps `runtime`, `probe`, `invalidate`, `kv` and any engine-specific
  // members (a getter is evaluated per access) delegating to the real engine.
  return Object.create(engine, { chatCompletions: { value: chatCompletions } }) as E;
}

/** Every engine behind ONE shared prefix cache; engines without a `kv` port pass through. */
export function withPrefixCaches<E extends PageEngine>(engines: readonly E[], options: PrefixCacheOptions): E[] {
  return engines.map((engine) => withPrefixCache(engine, options));
}
