/**
 * What `bfi` is told at load, and when a resident engine may be reused — the live seam
 * for the `execution/kvcache` planning modules (prefix-KV reuse itself is the engine's,
 * Rust `prefix.rs`; nothing here stores KV).
 *
 *  - `compatibility.ts`: {@link kvCompatibilityOf} is the identity the engine's prefix cache is
 *    scoped by. A resident engine is reused only while it is unchanged; any difference (the
 *    catalog row's weights, tokenizer family, window, attention shape, or the KV dtype)
 *    reloads, and a reload starts a fresh prefix cache.
 *  - `quant.ts` + `paged.ts`: {@link planBfiLoad} sizes the engine's prefix-cache budget as
 *    a bounded number of tokens of KV at the dtype the backend really stores.
 */
import { bytesPerParam, EXPERT_KV_DTYPE, modelHasExperts, type LocalBackend, type LocalCatalogModel, type LocalDeviceSupport } from '@seanhogg/builderforce-local-inference';
import type { HfLoraAdapterSource } from '@seanhogg/builderforce-local-inference/model-store';
import { encodeCompatibilityKey } from '../execution/kvcache/compatibility';
import { kvBytesPerToken } from '../execution/kvcache/paged';
import { planQuantization } from '../execution/kvcache/quant';
import type { CompatibilityKey } from '../execution/kvcache/types';

/** `BfiEngine.load`'s options: what the engine accepts today, plus the prefix-cache budget. */
export interface BfiLoadOptions {
  /** Total KV-cache budget (bfi-web / bfi-node today). */
  kvBudgetBytes?: number;
  /** Prefix-KV cache budget (Rust `prefix.rs` via the shared crate). The ONE place the option's
   *  name is spelled: adjust {@link BFI_PREFIX_BUDGET_OPTION} if the engine names it differently. */
  prefixCacheBudgetBytes?: number;
  /** KV element width. An `f16` request on an adapter without shader-f16 falls back to `f32` inside the engine. */
  kvDtype?: BfiKvDtype;
  /** A tenant LoRA adapter merged at load, read BEFORE the primary GGUF (bfi-node / bfi-web
   *  `BfiLoraAdapter`): what the store's `open` answered for an adapter row. */
  loraAdapter?: HfLoraAdapterSource;
  /** The file the stream is of, for the native engine to read the weights from. The wasm refuses it (`bfiLoadSource.ts`). */
  modelPath?: string;
  /** The memory for a mixture-of-experts model's experts: `auto`, `all`, or a size such as `24GiB`, which needs `modelPath`. */
  expertMemory?: string | number;
}

/** The KV dtypes the engine accepts (Rust `bfi-web` `TS_TYPES` / `bfi-node` `index.d.ts`); `q8_0` on the CPU only. */
export type BfiKvDtype = 'f16' | 'f32' | 'q8_0';

/** The JS option name the engine reads for the prefix-cache budget. */
export const BFI_PREFIX_BUDGET_OPTION = 'prefixCacheBudgetBytes' satisfies keyof BfiLoadOptions;

/** The JS option name the engine reads for the KV dtype. */
export const BFI_KV_DTYPE_OPTION = 'kvDtype' satisfies keyof BfiLoadOptions;

/** Tokens of KV the prefix cache may hold (bounded by the model's trained window). */
export const BFI_PREFIX_CACHE_TOKENS = 16_384;

/**
 * The KV dtype a load of `row` on `backend` stores: WebGPU f16 where the adapter has it, else f32. On the CPU f32, and
 * {@link EXPERT_KV_DTYPE} for a model with experts.
 */
export function kvDtypeOf(row: LocalCatalogModel, backend: LocalBackend, support: LocalDeviceSupport): BfiKvDtype {
  if (backend === 'cpu') return modelHasExperts(row, support.backends?.cpu?.expertSizes) ? EXPERT_KV_DTYPE : 'f32';
  return support.f16 ? 'f16' : 'f32';
}

/** The bytes one value of a KV cache of `dtype` takes. */
function kvElementBytes(dtype: BfiKvDtype): number {
  if (dtype === 'f32') return 4;
  if (dtype === 'q8_0') return bytesPerParam(dtype);
  return planQuantization({ native: 'fp16', backend: 'bfi', preconvert: false }).bytesPerParam;
}

/** The identity of what a load of `row` on `backend` would hold in its prefix cache. */
export function kvCompatibilityOf(row: LocalCatalogModel, backend: LocalBackend, support: LocalDeviceSupport): CompatibilityKey {
  const kv = row.kv;
  return encodeCompatibilityKey({
    modelId: row.model,
    weightsHash: `${row.ref}:${row.bytes}`,
    tokenizerId: row.family,
    positionalConfig: `ctx=${row.contextTokens}`,
    attentionConfig: `${kv ? `layers=${kv.layers}:kvHeads=${kv.kvHeads}:headDim=${kv.headDim}` : 'shape=unknown'}:${backend}:kv=${kvDtypeOf(row, backend, support)}`,
  });
}

/** The load options for `row` on `backend`. A row with no KV shape to size from (a tenant's) leaves the engine its own
 *  defaults: `{}`, except that q8_0 is said, which no engine takes by itself. */
export function planBfiLoad(row: LocalCatalogModel, backend: LocalBackend, support: LocalDeviceSupport): BfiLoadOptions {
  const kvDtype = kvDtypeOf(row, backend, support);
  const unsized: BfiLoadOptions = kvDtype === 'q8_0' ? { [BFI_KV_DTYPE_OPTION]: kvDtype } : {};
  if (!row.kv) return unsized;
  const perToken = kvBytesPerToken(row.kv.layers, row.kv.kvHeads * row.kv.headDim, kvElementBytes(kvDtype));
  const tokens = Math.min(row.contextTokens, BFI_PREFIX_CACHE_TOKENS);
  return perToken > 0 && tokens > 0
    ? { [BFI_PREFIX_BUDGET_OPTION]: Math.round(perToken * tokens), [BFI_KV_DTYPE_OPTION]: kvDtype }
    : unsized;
}
