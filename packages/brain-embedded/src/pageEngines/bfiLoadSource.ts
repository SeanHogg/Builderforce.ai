/**
 * What one `BfiEngine.load` reads, from what the store opened — split out of `bfiEngine.ts`.
 *
 * The primary GGUF stream, and for a tenant LoRA adapter row its adapter (`loraAdapter`, read
 * by the engine BEFORE the GGUF), each made cancellable so a failed or finished load releases
 * both readers. The load options are the KV plan plus the adapter; none at all when both are empty.
 */
import type { HfOpenedModel } from '@seanhogg/builderforce-local-inference/model-store';
import type { BfiLoadOptions } from './bfiKvPlan';
import { cancellable } from './bfiStreams';

export interface BfiLoadSource {
  stream: ReadableStream<Uint8Array>;
  bytes: number;
  options: BfiLoadOptions | undefined;
  /** Release every stream the load did not finish reading. */
  cancel(): void;
}

export function bfiLoadSource(opened: HfOpenedModel, plan: BfiLoadOptions): BfiLoadSource {
  const primary = cancellable(opened.stream);
  const adapter = opened.loraAdapter ? cancellable(opened.loraAdapter.chunks) : undefined;
  const options: BfiLoadOptions = {
    ...plan,
    ...(opened.loraAdapter && adapter ? { loraAdapter: { ...opened.loraAdapter, chunks: adapter.stream } } : {}),
  };
  return {
    stream: primary.stream,
    bytes: opened.bytes,
    options: Object.keys(options).length > 0 ? options : undefined,
    cancel() {
      primary.cancel();
      adapter?.cancel();
    },
  };
}
