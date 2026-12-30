/**
 * What one `BfiEngine.load` reads, from what the store opened — split out of `bfiEngine.ts`.
 *
 * The primary GGUF stream, and for a tenant LoRA adapter row its adapter (`loraAdapter`, read
 * by the engine BEFORE the GGUF), each made cancellable so a failed or finished load releases
 * both readers. The load options are the KV plan, the adapter, and for a native engine the model
 * file's path; none at all when all are empty.
 */
import { isDefaultExpertMemory, type LocalDeviceSupport } from '@seanhogg/builderforce-local-inference';
import type { HfOpenedModel } from '@seanhogg/builderforce-local-inference/model-store';
import type { BfiLoadOptions } from './bfiKvPlan';
import type { BfiModule } from './bfiModule';
import { cancellable } from './bfiStreams';

export interface BfiLoadSource {
  stream: ReadableStream<Uint8Array>;
  bytes: number;
  options: BfiLoadOptions | undefined;
  /** Release every stream the load did not finish reading. */
  cancel(): void;
}

/**
 * The file options of a load. The wasm reads no files and refuses both, also where it runs in the
 * extension host over a store that has paths. A native addon from before them ignores them and reads the
 * stream. A size for the experts without a path is refused by the engine, so it goes only with one.
 */
function fileOptions(opened: HfOpenedModel, module: Pick<BfiModule, 'wasm'>, expertMemory: BfiLoadOptions['expertMemory']): BfiLoadOptions {
  if (module.wasm || !opened.path) return {};
  return { modelPath: opened.path, ...(expertMemory !== undefined ? { expertMemory } : {}) };
}

/**
 * What a load of `ref` says of the memory for its experts: what the person chose, for a model the engine found experts in.
 * Else nothing. The engine then goes by its own rule, and a setting it cannot read stops no model it has no meaning for.
 */
export function chosenExpertMemory(ref: string, device: LocalDeviceSupport): BfiLoadOptions['expertMemory'] {
  const cpu = device.backends?.cpu;
  return cpu?.expertSizes?.[ref] && !isDefaultExpertMemory(cpu.expertMemory) ? cpu.expertMemory : undefined;
}

/** `module` is the one the engine that loads this came from. */
export function bfiLoadSource(
  opened: HfOpenedModel,
  plan: BfiLoadOptions,
  module: Pick<BfiModule, 'wasm'>,
  expertMemory?: BfiLoadOptions['expertMemory'],
): BfiLoadSource {
  const primary = cancellable(opened.stream);
  const adapter = opened.loraAdapter ? cancellable(opened.loraAdapter.chunks) : undefined;
  const options: BfiLoadOptions = {
    ...plan,
    ...(opened.loraAdapter && adapter ? { loraAdapter: { ...opened.loraAdapter, chunks: adapter.stream } } : {}),
    ...fileOptions(opened, module, expertMemory),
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
