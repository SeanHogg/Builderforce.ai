/**
 * `@seanhogg/bfi-node` — `@seanhogg/bfi-web`'s `BfiEngine` contract, natively in Node.
 * The types are bfi-web's (spec 34 §3.1); `backend: 'webgpu'` here is the GPU through
 * wgpu on Vulkan (Metal on macOS).
 */
export type BfiBackend = 'webgpu' | 'cpu';

export interface BfiCreateOptions {
  /** `auto` (default) selects the CPU when no GPU is available, when the GPU
   *  refuses the file's header, or for packed Q4_K/Q6_K matrices. Select
   *  `webgpu` explicitly to run those matrices on a compatible GPU. */
  backend?: BfiBackend | 'auto';
}

export interface BfiModelInfo {
  arch: string;
  backend: BfiBackend;
  contextTokens: number;
  vocab: number;
  params: number;
  kvF16: boolean;
  /** Present when `load` was given a `draftModel`: whether speculative decoding can use it. */
  draftModel?: BfiDraftModelInfo;
  /** Present when `load` merged a `loraAdapter`: how many tensors it changed, its rank and scale. */
  loraAdapter?: BfiLoraAdapterInfo;
  /** Present whenever an `auto` engine loaded this file on the CPU, so also with every model of
   *  one that has no GPU. `code` is why. About the machine: `no_gpu` (the machine, the browser or
   *  this build offers none, or a driver is missing or cannot be loaded: wgpu does not tell them
   *  apart) or `gpu_unavailable` (there is one, and it did not open; `detail` is the error).
   *  About the file and backend selection: `unsupported_architecture`,
   *  `gpu_opt_in` (native Q4_K/Q6_K require explicit GPU selection),
   *  `unsupported_type`, `gpu_buffer_limit` (a matrix over the device's largest buffer),
   *  `adapter_refused` (a merged target over it), or another error prefix. A GPU that runs out
   *  of memory during the load is not a fallback: see `load`. */
  fallback?: { code: string; detail: string };
  /** Present for a mixture-of-experts model on the CPU: where its experts were when it was loaded. */
  experts?: BfiExpertsInfo;
}

/** The experts of a model: all in memory, or read from its file when a token needs them, through
 *  `budgetBytes` of memory. `fileBytes` is their size in the file, `bytesPerToken` what one token
 *  uses of them, `heldBytes` what is in memory now, and `hitRate` (0 to 1) how often an expert
 *  already was; null before the first was asked for. `times` are totals since the load. */
export type BfiExpertsInfo =
  | { memory: 'resident'; fileBytes: number; bytesPerToken: number }
  | {
      memory: 'paged';
      fileBytes: number;
      bytesPerToken: number;
      budgetBytes: number;
      heldBytes: number;
      hitRate: number | null;
      bytesRead: number;
      times: BfiExpertTimes;
    };

/** What the experts of a model file take, for a host that says before a load whether the model fits.
 *  A CPU load needs the memory of its weights, its KV cache, its working set and `stepBytes`. With
 *  the experts read from disk (`modelPath`), `minBudgetBytes` is enough in place of `memoryBytes`. */
export interface BfiExpertSizes {
  /** The file's model family (`general.architecture`). `load` refuses it unless
   *  `support().backends.cpu.architectures` lists it. */
  architecture: string;
  /** All of them in the file. */
  totalBytes: number;
  /** All of them in memory, where some weight types take more. */
  memoryBytes: number;
  /** What one token reads of the file when none of its experts is in memory. */
  tokenBytes: number;
  /** The least memory they can be read from disk through. */
  minBudgetBytes: number;
  /** What a step of such a model takes beside the working set, in a CPU load with the options given. */
  stepBytes: number;
  /** The context a CPU load with the options given serves on this machine: what `load` then reports
   *  as `BfiModelInfo.contextTokens`. */
  contextTokens: number;
}

/** Where the time of experts read from disk went, in nanoseconds. A job is one of the three
 *  matrices of one expert. The readers work side by side, so their sums may be more than the time
 *  that passed. */
export interface BfiExpertTimes {
  /** Requests waited for experts that were not in memory. */
  waitedNs: number;
  /** Jobs waited for a reader. */
  queuedNs: number;
  /** Readers read the file. */
  readNs: number;
  /** Readers converted and stored what they read. */
  placedNs: number;
  jobs: number;
  /** How many readers there are. */
  readers: number;
}

export interface BfiLoraAdapterInfo {
  targets: number;
  rank: number;
  scale: number;
}

/** A PEFT LoRA adapter merged into the model at load (on the GPU merged on the CPU and uploaded
 *  as F16; a merged target over the device's buffer limit is refused with `adapter_refused:`).
 *  A refused adapter fails the load: the base is never served in its place. */
export interface BfiLoraAdapter {
  /** `adapter_model.safetensors`, read BEFORE the primary GGUF. */
  chunks: ReadableStream<Uint8Array>;
  totalBytes: number;
  /** The parsed `adapter_config.json` (`r`, `lora_alpha`, `target_modules`, …). */
  config: Record<string, unknown>;
  /** The base architecture the adapter was trained for (a manifest's `architecture`); checked against the GGUF. */
  architecture?: string;
}

/** What one model file takes in a CPU `load` on this machine (`BfiEngine.fit`), every figure the
 *  load's own: the weights as they are held, the served context's K/V cache and recurrent state,
 *  the working set (and what a step holds beside it, for a model with experts or only recurrent
 *  layers), a merged LoRA adapter's file bytes and F32 merge growth, and a draft model's
 *  expected share. `device` names the backend the plan is for: it says nothing of a GPU
 *  allocation. `unknowns` names what could not be derived exactly. */
export interface BfiFitReport {
  /** The backend the plan is for (`cpu`). */
  device: string;
  /** The file's model family (`general.architecture`). */
  architecture?: string;
  /** The K/V cache type the plan sizes with. */
  kvDtype: 'f16' | 'f32' | 'q8_0';
  /** `needBytes` is under `budgetBytes` and the served context is not 0. */
  fits: boolean;
  /** What the model takes: weights (adapter merge growth included), K/V, state, working set and draft. */
  needBytes: number;
  /** The most this host lets a CPU load keep (`support().backends.cpu.maxMemoryBytes`). */
  budgetBytes: number;
  /** The context a CPU load with the options given serves on this machine. */
  contextTokens: number;
  breakdown: {
    /** The weights as they are held in memory, without the adapter's merge growth. */
    weightsBytes: number;
    kvCacheBytes: number;
    recurrentStateBytes: number;
    workingSetBytes: number;
    /** What a step holds beside the working set (models with experts or only recurrent layers). */
    stepBytes: number;
    /** The adapter's safetensors, held while it merges (present with `loraAdapter`). */
    loraAdapterBytes?: number;
    /** The F32 growth of the merged targets over the packed weights (present with `loraAdapter`). */
    loraMergeBytes?: number;
    /** What a `draftModel` is expected to take (present with one). */
    draftBytes?: number;
  };
  /** Present for a mixture-of-experts model: the sizes of `BfiExpertSizes`, and where a load with
   *  the options given puts them — all in `memory`, read from `disk` through `budgetBytes`, or
   *  `refused` when not even the least they run in fits. */
  experts?: {
    totalBytes: number;
    memoryBytes: number;
    tokenBytes: number;
    minBudgetBytes: number;
    placement: 'memory' | 'disk' | 'refused';
    budgetBytes?: number;
  };
  /** Why it does not fit, when it does not (the load's own refusal wording). */
  detail?: string;
  /** What the plan could not derive exactly (never silently estimated). */
  unknowns: string[];
}

/** A `draftModel`'s outcome: loaded, or refused (`refused` starts `draft_vocab_mismatch:` when its
 *  vocabulary is not the target's, `gpu_out_of_memory:` when the GPU had no room left for it,
 *  `load_failed:` when its stream was bad). Never a failed load. */
export type BfiDraftModelInfo =
  | { loaded: true; arch: string; params: number }
  | { loaded: false; refused: string };

/** A second GGUF for speculative decoding: the same source shape `load` takes for the primary. */
export interface BfiDraftModel {
  /** The draft's GGUF bytes, read after the primary's. Its tokenizer/vocab must be the target's. */
  chunks: ReadableStream<Uint8Array>;
  totalBytes: number;
}

export interface BfiLoadOptions {
  /** Total KV-cache budget. Default 2 GiB on the GPU; on the CPU a quarter of the RAM
   *  share the engine plans to use, from 512 MiB to 2 GiB (`support().backends.cpu.kvBudgetBytes`). */
  kvBudgetBytes?: number;
  /** Host-memory budget of the shared prefix cache (K/V rows + logits of earlier prompts,
   *  so a repeated or extended conversation skips its prefill). Default 1 GiB natively,
   *  256 MiB in wasm (requests above 1 GiB are clamped there). `0` disables reuse. */
  prefixCacheBudgetBytes?: number;
  /** KV-cache element type. On the CPU it is the cache's type (`f16` halves it; `q8_0`, CPU
   *  only, stores 34 bytes per 32 values), so the same `kvBudgetBytes` serves more context;
   *  a head dim that is not whole blocks stays f32. On the GPU `f16` / `f32` override the
   *  adapter's choice (`f16` without `shader-f16` falls back to `f32`, no error) and `q8_0`
   *  keeps the adapter's choice. Unset: `BFI_KV_TYPE` (native) or f32 on the CPU, the
   *  adapter's choice on the GPU. */
  kvDtype?: "f16" | "f32" | "q8_0";
  /** Tokens per KV page of the prefix cache. `0` (default) keeps whole snapshots; above 0 a
   *  KV-only model's cached sequences are fixed-size pages shared between conversations
   *  (stored once, evicted per page), and `reusedPrefixTokens` is a whole number of pages.
   *  Recurrent-state models stay whole snapshots. */
  kvPageTokens?: number;
  /** A smaller model sharing the target's tokenizer, loaded beside it for speculative decoding
   *  (`chat` requests then pass `speculative: { draftLen }`). `info.draftModel` reports it. A draft
   *  with a different vocabulary is refused (`draft_vocab_mismatch:`) and decoding stays plain. */
  draftModel?: BfiDraftModel;
  /** A LoRA adapter merged into the primary model as it streams in. `info.loraAdapter` reports it. */
  loraAdapter?: BfiLoraAdapter;
  /** The path of the file `chunks` is the stream of; of a model in several parts, the first one,
   *  with the others beside it. The weights are then read from the file: `chunks` is cancelled once
   *  its header was seen to be the file's (`load_failed:` when it is not), and `onProgress` counts
   *  the bytes of the weights that are read, so its total is not `totalBytes`. A file with the same header
   *  and other weights is not noticed. Only with it can a mixture-of-experts model larger than
   *  memory load. Give an absolute path. */
  modelPath?: string;
  /** On the CPU, the memory for the experts of a mixture-of-experts model: `'auto'` (all of them
   *  when they fit, else as many as the memory allows), `'all'`, or a size such as `'24GiB'` or a number of bytes,
   *  which needs `modelPath`. `support().backends.cpu.maxMemoryBytes` limits `'all'`, a size, and what
   *  `'auto'` keeps. Experts that `'auto'` reads from the file may take more when it is free, and give
   *  it back when other programs need it (not on macOS). Any other value is `load_failed:`. Unset: `BFI_EXPERT_MEMORY` when there is a `modelPath`, else `'auto'`. */
  expertMemory?: string | number;
}

/** `chat()` request fields beyond OpenAI's. */
export interface BfiChatRequestExtras {
  /** Speculative decoding: the draft model proposes `draftLen` (1-16) tokens per round and the
   *  target verifies them in one pass. Greedy output is token-identical to plain decode; with
   *  `temperature` > 0 the output distribution is the target's. Absent or 0 = plain decode. */
  speculative?: { draftLen: number };
}

/** Fields `chat()`'s final completion JSON adds to the OpenAI `chat.completion` shape. */
export interface BfiChatResultExtras {
  /** Prompt tokens served from the prefix cache on this call (0 on a miss). Also
   *  reported as `usage.prompt_tokens_details.cached_tokens`. */
  reusedPrefixTokens: number;
  /** Present when the prefix cache had no memory to restore a cached prefix, or to keep this
   *  conversation: why. The answer is the same; it, or the next turn, only takes longer. After an
   *  aborted turn it can be about that one. */
  prefixCacheError?: string;
  /** Present when speculation ran: draft tokens proposed, and how many the target accepted. */
  speculative?: { proposed: number; accepted: number };
  /** Present when the request asked for speculation but it did not run: `no_draft_model`
   *  (none loaded, or it was refused) or `recurrent_state` (the model cannot roll back). */
  speculativeDisabled?: 'no_draft_model' | 'recurrent_state';
  /** `true` when the model's chat template refused the conversation and the prompt was made
   *  from it folded: `system` and `tool` turns as labeled user text, no role twice in a row.
   *  A top-level field beside `usage`, on the final completion JSON and, when streaming, on the
   *  final (`finish_reason`) chunk and the `include_usage` chunk. Absent otherwise. */
  prompt_folded?: true;
}

/** The recipe `embed()` makes its vectors by. A store of vectors is valid for one host and
 *  `revision`: never mix hosts or revisions in one index. Qwen3-Embedding 0.6B is `r3` in this
 *  engine and `r3-web` in `bfi-web`. Bonsai and other general recipes use `r4` here
 *  and `r4-web` in `bfi-web`. Re-embed texts stored under `r2`. */
export interface BfiEmbeddingRecipe { revision: string; pooling: 'last-token'; normalised: boolean; }

/** `embed()`'s response: the OpenAI `list` of `embedding` objects, plus the recipe that made them. */
export interface BfiEmbeddingsResult {
  object: 'list';
  /** `cut_tokens`: this input was longer than `embed()` reads (1,024 tokens, the end token
   *  included), and so many tokens at its end are not in the vector. Absent when it was read
   *  whole, and in engines from before the field, which cut without saying so. */
  data: Array<{ object: 'embedding'; index: number; embedding: number[]; cut_tokens?: number }>;
  usage: { prompt_tokens: number; total_tokens: number };
  /** What a host builds the store's fingerprint from — read, never assumed. */
  bfi: BfiEmbeddingRecipe & { dimensions: number };
}

export interface BfiContextShape {
  layers: number;
  kvHeads: number;
  headDim: number;
  trainedContext: number;
  /** Of `layers`, those without a K/V cache: a `qwen35` file's delta layers, 3 of every 4. Default 0.
   *  For `mamba` specify `backend: "cpu"`, all layers, zero kvHeads and zero headDim,
   *  and a positive recurrentLayerBytes. Missing CPU or state information yields 0. */
  recurrentLayers?: number;
  /** Bytes one of them keeps per conversation, out of the same budget:
   *  `4 · (V · d² + (conv_kernel - 1) · (2 · K + V) · d)`, from the header's `qwen35.ssm.*`
   *  (V = time_step_rank, K = group_count, d = state_size). For `mamba` use
   *  `4 · inner_size · (conv_kernel - 1 + state_size)` from `mamba.ssm.*`. Default 0. */
  recurrentLayerBytes?: number;
  backend?: BfiBackend;
  kvBudgetBytes?: number;
  /** With `backend: 'cpu'`: the `kvDtype` that `load` will get. */
  kvDtype?: "f16" | "f32" | "q8_0";
  f16?: boolean;
  maxStorageBufferBindingSizeBytes?: number;
  maxBufferSizeBytes?: number;
  maxBufferBytes?: number;
}

export interface BfiBackendAccepts {
  /** The GGUF `general.architecture` values this backend's `load` accepts: refuse any other
   *  before downloading it. Empty only when the backend is not supported here. It covers
   *  `BfiEngine` alone (the `bfi` CLI and server accept more), and a listed family can still
   *  have files `load` refuses, with its own error. */
  architectures: string[];
  /** The GGML types `load` accepts for a file's weight matrices (every tensor of two or more
   *  dimensions, the embedding and the output head included), by name: `Q4_K`, not the
   *  file-level `Q4_K_M`. A norm may have any type. Empty as `architectures` is. */
  weightTypes: string[];
}

export interface BfiSupport {
  contractVersion: 2;
  supported: boolean;
  reason?: string;
  maxBufferSizeBytes: number;
  maxStorageBufferBindingSizeBytes: number;
  maxBufferBytes: number;
  requestedPowerPreference: 'high-performance';
  f16: boolean;
  backends: {
    webgpu: BfiBackendAccepts & { supported: boolean; reason?: string; maxBufferBytes: number; maxStorageBufferBindingSizeBytes: number; f16: boolean };
    /** `maxMemoryBytes`: the most a model may keep. With `expertMemory: 'auto'`, experts that are read
     *  from the file may take more, and give it back. */
    cpu: BfiBackendAccepts & { supported: true; simd: boolean; threads: number; kvBudgetBytes: number; maxMemoryBytes: number; deviceMemoryBytes?: number };
  };
  /** The recipe of this engine's `embed()` for a model that `embeddingModels` does not list, before
   *  any model is loaded: the same values as `bfi` in its response. Fixed when the engine was built; it needs no adapter, but this promise also
   *  waits for the adapter probe. It names the recipe and does not say `embed()` is available: a
   *  model on the GPU rejects it. Absent in engines older than the field. */
  embedding?: BfiEmbeddingRecipe;
  /** The same for each model with a recipe of its own, by its name without the quantisation. A model
   *  is known by its GGUF header; its responses carry these values. Absent in engines older than the
   *  field, which give every model the recipe in `embedding`. */
  embeddingModels?: Record<string, BfiEmbeddingRecipe>;
}

export declare class BfiEngine {
  static create(options?: BfiCreateOptions): Promise<BfiEngine>;
  static support(): Promise<BfiSupport>;
  static contextFor(shape: BfiContextShape): number;
  /** The sizes of the experts of the model file at `path`, the first one of a model in several
   *  parts; `null` for a model without experts. Reads headers only, and opens no device. Rejects
   *  with `load_failed:` for a file that cannot be read. Give an absolute path. Sizes do not mean
   *  that the model loads: `load` refuses a family that has them (`deepseek2`), so
   *  compare `architecture` with `support().backends.cpu.architectures`. Give the `kvDtype` that
   *  `load` will get: `contextTokens` and `stepBytes` depend on it. A value that `load` ignores is
   *  ignored here too. Not in `bfi-web`. */
  static expertSizes(path: string, options?: Pick<BfiLoadOptions, 'kvDtype'>): Promise<BfiExpertSizes | null>;
  /** The load's own memory plan of the model file at `path` (`BfiFitReport`), the first one of a
   *  model in several parts, for a CPU load on this machine with `options`. Reads headers only,
   *  and opens no device. `loraAdapter` here is `{ dir, architecture? }`: the adapter's folder
   *  (`adapter_config.json` and `adapter_model.safetensors` are read from it) — declared without
   *  `dir`, its file bytes count and its merge growth is an `unknowns` entry. Rejects with
   *  `load_failed:` for a file or header the load cannot take, `adapter_refused:` for an adapter
   *  the base refuses. The CPU backend's plan: it says nothing of a GPU allocation. Not in
   *  `bfi-web`. An addon of interface 4 or older has no `fit`. */
  static fit(
    path: string,
    options?: Pick<BfiLoadOptions, 'kvDtype' | 'kvBudgetBytes' | 'expertMemory' | 'draftModel'> & {
      loraAdapter?: { dir: string; architecture?: string };
    },
  ): Promise<BfiFitReport>;
  /** Where the loaded model runs; before a load and after `unload`, the backend `create` opened.
   *  On an `auto` engine it can change with every `load` (see `BfiModelInfo.fallback`), so read
   *  it after the load, not once. */
  readonly backend: BfiBackend;
  /** Rejects with `gpu_out_of_memory:` when the GPU has no memory left for the weights or
   *  the smallest KV cache: the file may load on the GPU later, and on the CPU now (an `auto`
   *  engine does not do that itself). What the load had placed is freed. A file the GPU cannot
   *  run at all has another prefix or, under `auto`, a `fallback`. */
  load(
    chunks: ReadableStream<Uint8Array>,
    totalBytes: number,
    onProgress?: (loaded: number, total: number) => void,
    options?: BfiLoadOptions,
  ): Promise<BfiModelInfo>;
  chat(requestJson: string, onChunk: (chunkJson: string) => void, signal?: AbortSignal): Promise<string>;
  /** One OpenAI `embeddings` request (`{ input: string | string[] }`) → the embeddings JSON
   *  (`BfiEmbeddingsResult`). The model's last-token hidden state, L2-normalised. Needs a model on
   *  the CPU: an engine created with `backend: 'cpu'`, or an `auto` engine whose `backend` is `cpu`
   *  after the load (a model on the GPU rejects `engine_error:`). */
  embed(requestJson: string, signal?: AbortSignal): Promise<string>;
  unload(): void;
  dispose(): void;
}

/** `{ BfiEngine }` over the addon at `addonPath` (default: the prebuilt one beside this file).
 *  Throws an Error with `code` 'addon_mismatch' when that addon is from another build than this
 *  file; any other error means it cannot load on this machine. */
export declare function loadBfiNode(addonPath?: string): { BfiEngine: typeof BfiEngine };

/** `bfi_node.<platform>-<arch>.node`. */
export declare function addonFileName(platform?: string, arch?: string): string;
