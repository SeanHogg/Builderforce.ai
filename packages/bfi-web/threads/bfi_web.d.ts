/* tslint:disable */
/* eslint-disable */

export type BfiBackend = "webgpu" | "cpu";
export interface BfiCreateOptions {
    /** `auto` (default): WebGPU when an adapter exists, else the CPU. */
    backend?: BfiBackend | "auto";
}
export interface BfiModelInfo {
    arch: string; backend: BfiBackend; contextTokens: number; vocab: number; params: number; kvF16: boolean;
    /** Present when `load` was given a `draftModel`: whether speculative decoding can use it. */
    draftModel?: BfiDraftModelInfo;
    /** Present when `load` merged a `loraAdapter`: how many tensors it changed, its rank and scale. */
    loraAdapter?: BfiLoraAdapterInfo;
    /** Present whenever an `auto` engine loaded this file on the CPU, so also with every model of
     *  one that has no GPU. `code` is why. About the machine: `no_gpu` (the machine, the browser or
     *  this build offers none, or a driver is missing or cannot be loaded: wgpu does not tell them
     *  apart) or `gpu_unavailable` (there is one, and it did not open; `detail` is the error).
     *  About the file, which the GPU loader refuses by its header: `unsupported_architecture`,
     *  `unsupported_type`, `gpu_buffer_limit` (a matrix over the device's largest buffer),
     *  `adapter_refused` (a merged target over it), or another error prefix. A GPU that runs out
     *  of memory during the load is not a fallback: see `load`. */
    fallback?: { code: string; detail: string };
    /** Present for a mixture-of-experts model on the CPU: all of them are in memory here. */
    experts?: { memory: "resident"; fileBytes: number; bytesPerToken: number }
}
export interface BfiLoraAdapterInfo { targets: number; rank: number; scale: number }
/** A PEFT LoRA adapter merged into the model at load (on WebGPU merged on the CPU and uploaded
 *  as F16; a merged target over the device's buffer limit is refused with `adapter_refused:`).
 *  A refused adapter fails the load: the base is never served in its place. */
export interface BfiLoraAdapter {
    /** `adapter_model.safetensors`, read BEFORE the primary GGUF. */
    chunks: ReadableStream<Uint8Array>;
    totalBytes: number;
    /** The parsed `adapter_config.json` (`r`, `lora_alpha`, `target_modules`, …). */
    config: Record<string, unknown>;
    /** The base architecture the adapter was trained for (a manifest's `architecture`); checked against the GGUF. */
    architecture?: string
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
    totalBytes: number
}
export interface BfiLoadOptions {
    /** Total KV-cache budget. Default 2 GiB on WebGPU, 512 MiB on the CPU. */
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
    /** `bfi-node` only: the path of the model's file, to read the weights from. A browser has no
     *  files to read, so here a load with it is refused (`load_failed:`). */
    modelPath?: string;
    /** `bfi-node` only, refused here too: the memory for the experts of a mixture-of-experts model. */
    expertMemory?: string | number
}

/** `chat()` request fields beyond OpenAI's. */
export interface BfiChatRequestExtras {
    /** Speculative decoding: the draft model proposes `draftLen` (1-16) tokens per round and the
     *  target verifies them in one pass. Greedy output is token-identical to plain decode; with
     *  `temperature` > 0 the output distribution is the target's. Absent or 0 = plain decode. */
    speculative?: { draftLen: number }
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
    speculativeDisabled?: "no_draft_model" | "recurrent_state";
    /** `true` when the model's chat template refused the conversation and the prompt was made
     *  from it folded: `system` and `tool` turns as labeled user text, no role twice in a row.
     *  A top-level field beside `usage`, on the final completion JSON and, when streaming, on the
     *  final (`finish_reason`) chunk and the `include_usage` chunk. Absent otherwise. */
    prompt_folded?: true
}
/** The recipe `embed()` makes its vectors by. A store of vectors is valid for one host and
 *  `revision`: never mix hosts or revisions in one index. Qwen3-Embedding 0.6B is `r3-web` in this
 *  engine and `r3` in `bfi-node`. Bonsai and other general recipes use `r4-web` here
 *  and `r4` in `bfi-node`. Re-embed texts stored under `r2`. */
export interface BfiEmbeddingRecipe { revision: string; pooling: "last-token"; normalised: boolean }
/** `embed()`'s response: the OpenAI `list` of `embedding` objects, plus the recipe that made them. */
export interface BfiEmbeddingsResult {
    object: "list";
    /** `cut_tokens`: this input was longer than `embed()` reads (1,024 tokens, the end token
     *  included), and so many tokens at its end are not in the vector. Absent when it was read
     *  whole, and in engines from before the field, which cut without saying so. */
    data: Array<{ object: "embedding"; index: number; embedding: number[]; cut_tokens?: number }>;
    usage: { prompt_tokens: number; total_tokens: number };
    /** What a host builds the store's fingerprint from — read, never assumed. */
    bfi: BfiEmbeddingRecipe & { dimensions: number }
}
export interface BfiContextShape {
    layers: number; kvHeads: number; headDim: number; trainedContext: number;
    /** Of `layers`, those without a K/V cache: a `qwen35` file's delta layers, 3 of every 4. Default 0.
     *  For `mamba` specify `backend: "cpu"`, all layers, zero kvHeads and zero headDim,
     *  and a positive recurrentLayerBytes. Missing CPU or state information yields 0. */
    recurrentLayers?: number;
    /** Bytes one of them keeps per conversation, out of the same budget:
     *  `4 · (V · d² + (conv_kernel - 1) · (2 · K + V) · d)`, from the header's `qwen35.ssm.*`
     *  (V = time_step_rank, K = group_count, d = state_size). For `mamba` use
     *  `4 · inner_size · (conv_kernel - 1 + state_size)` from `mamba.ssm.*`. Default 0. */
    recurrentLayerBytes?: number;
    /** Which backend's rule to apply (default `webgpu`). `cpu`: f32 KV unless `kvDtype`,
     *  no buffer cap, 512 MiB default budget — what a CPU `load` serves. */
    backend?: BfiBackend;
    /** With `backend: "cpu"`: the `kvDtype` that `load` will get. */
    kvDtype?: "f16" | "f32" | "q8_0";
    kvBudgetBytes?: number; f16?: boolean;
    maxStorageBufferBindingSizeBytes?: number;
    maxBufferSizeBytes?: number;
    /** @deprecated Alias of maxBufferSizeBytes (as in BfiSupport); min-ed with the binding limit. */
    maxBufferBytes?: number;
}
export interface BfiWebGpuSupport {
    supported: boolean; reason?: string;
    maxBufferBytes: number; maxStorageBufferBindingSizeBytes: number; f16: boolean;
    /** The GGUF `general.architecture` values this backend's `load` accepts: refuse any other
     *  before downloading it. Empty only when the backend is not supported here. It covers
     *  `BfiEngine` alone (the `bfi` CLI and server accept more), and a listed family can still
     *  have files `load` refuses, with its own error. */
    architectures: string[];
    /** The GGML types `load` accepts for a file's weight matrices (every tensor of two or more
     *  dimensions, the embedding and the output head included), by name: `Q4_K`, not the
     *  file-level `Q4_K_M`. A norm may have any type. Empty as `architectures` is. */
    weightTypes: string[]
}
export interface BfiCpuSupport {
    supported: true;
    /** As in {@link BfiWebGpuSupport}. */
    architectures: string[];
    /** As in {@link BfiWebGpuSupport}. */
    weightTypes: string[];
    /** Built with WebAssembly SIMD128. */
    simd: boolean;
    /** Threads the kernels run on (1: single-threaded build). */
    threads: number;
    /** The CPU backend's default KV budget. */
    kvBudgetBytes: number;
    /** The memory the CPU backend may plan to use: min(wasm32's 4 GiB, half the device's
     *  RAM; an unreported RAM reads as 2 GiB). Weights + KV + working set must fit. */
    maxMemoryBytes: number;
    /** `navigator.deviceMemory` in bytes, where the browser reports it. */
    deviceMemoryBytes?: number
}
export interface BfiSupport {
    /** Top level = the WebGPU adapter, unchanged since version 2. */
    contractVersion: 2; supported: boolean; reason?: string;
    maxBufferSizeBytes: number; maxStorageBufferBindingSizeBytes: number;
    /** @deprecated Use maxBufferSizeBytes. */
    maxBufferBytes: number; requestedPowerPreference: string; f16: boolean;
    backends: { webgpu: BfiWebGpuSupport; cpu: BfiCpuSupport };
    /** The recipe of this engine's `embed()` for a model that `embeddingModels` does not list, before
     *  any model is loaded: the same values as `bfi` in its response. Fixed when the engine was built; it needs no adapter, but this promise also
     *  waits for the adapter probe. It names the recipe and does not say `embed()` is available: a
     *  model on the GPU rejects it. Absent in engines older than the field. */
    embedding?: BfiEmbeddingRecipe;
    /** The same for each model with a recipe of its own, by its name without the quantisation. A model
     *  is known by its GGUF header; its responses carry these values. Absent in engines older than the
     *  field, which give every model the recipe in `embedding`. */
    embeddingModels?: Record<string, BfiEmbeddingRecipe>
}



/**
 * bfi in the browser, on WebGPU or the CPU. See `README.md` for the JS contract.
 */
export class BfiEngine {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    /**
     * OpenAI `chat.completions` request JSON → OpenAI chunk JSON strings via
     * `onChunk` (when `stream: true`); resolves with the final completion JSON
     * (`usage`, `finish_reason`, `tool_calls`). Rejects with `aborted` on `signal`.
     */
    chat(requestJson: string, onChunk: (chunkJson: string) => void, signal: AbortSignal): Promise<string>;
    /**
     * Predict the context `load` will serve for a model shape, before
     * downloading it (pure; same function the engine uses). WebGPU defaults:
     * `kvBudgetBytes` 2 GiB, `f16` false, buffer cap 128 MiB (WebGPU's
     * guaranteed binding); the cap is `min(maxStorageBufferBindingSizeBytes,
     * maxBufferSizeBytes ?? maxBufferBytes)` of whichever are given, exactly as
     * `load` caps the adapter. `backend: 'cpu'`: f32 KV, 512 MiB default budget, no
     * cap. The engine may serve less if a WebGPU allocation fails.
     */
    static contextFor(shape: BfiContextShape): number;
    /**
     * Open a backend: `webgpu` (adapter + device, `shader-f16` when offered; rejects
     * `webgpu_unavailable: <reason>` without an adapter), `cpu`, or `auto` (default): the
     * GPU when an adapter exists, else the CPU; with a GPU, a file its loader refuses by the
     * header loads on the CPU. `webgpu` rejects such a file.
     */
    static create(options: BfiCreateOptions): Promise<BfiEngine>;
    /**
     * OpenAI `embeddings` request JSON (`{ input: string | string[] }`) → the embeddings JSON
     * string: the model's last-token hidden state, L2-normalised, with `bfi.dimensions` /
     * `bfi.pooling` / `bfi.revision` naming the recipe. Needs a model on the CPU: an engine
     * created with `backend: 'cpu'`, or an `auto` engine whose `backend` is `cpu` after the
     * load; rejects `aborted` on `signal`.
     */
    embed(requestJson: string, signal: AbortSignal): Promise<string>;
    /**
     * Load a GGUF streamed by the host (the host owns download + cache).
     * Weights stay packed — one GPU buffer per tensor, or packed in wasm memory.
     * Rejects with `gpu_out_of_memory:` when the GPU has no memory left for the weights or
     * the smallest KV cache: the file may load on the GPU later, and on the CPU now (an `auto`
     * engine does not do that itself). What the load had placed is freed. A file the GPU cannot
     * run at all has another prefix or, under `auto`, a `fallback`.
     */
    load(chunks: ReadableStream<Uint8Array>, totalBytes: number, onProgress: (loaded: number, total: number) => void, options: BfiLoadOptions): Promise<BfiModelInfo>;
    /**
     * Every backend's capabilities; requests a WebGPU adapter only — no device — so it
     * is safe on every capability check.
     */
    static support(): Promise<BfiSupport>;
    /**
     * Drop the model and its memory. During a `chat`, the chat rejects with
     * `aborted` and the model is dropped when it unwinds.
     */
    unload(): void;
    /**
     * Where the loaded model runs; before a load and after `unload`, the backend `create`
     * opened. On an `auto` engine it can change with every `load` (see
     * `BfiModelInfo.fallback`), so read it after the load, not once.
     */
    readonly backend: BfiBackend;
}

export function initThreadPool(num_threads: number): Promise<any>;

/**
 * `initThreads(n)`: start the pool of `n` workers (once; a second call rejects).
 */
export function initThreads(n: number): Promise<number>;

/**
 * `threadCheck(rows)`: `{ threads, threadsUsed, identical, parallelMs, sequentialMs }`
 * for a `rows × 2048` Q1_0 matmul over 4 tokens.
 *
 * `threadsUsed` is the number of distinct pool threads that ran one closure broadcast to
 * the whole pool, so a working pool gives exactly `threads`, whatever the scheduling. It
 * does not say how the matmul's tasks were shared out (that depends on the scheduler). The
 * broadcast waits for every thread: with a worker that never started, this never returns.
 */
export function threadCheck(rows: number): any;

export class wbg_rayon_PoolBuilder {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    build(): void;
    mainJS(): string;
    numThreads(): number;
    receiver(): number;
}

export function wbg_rayon_start_worker(receiver: number): void;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly __wbg_bfiengine_free: (a: number, b: number) => void;
    readonly __wbg_wbg_rayon_poolbuilder_free: (a: number, b: number) => void;
    readonly bfiengine_backend: (a: number, b: number) => void;
    readonly bfiengine_chat: (a: number, b: number, c: number, d: number, e: number) => number;
    readonly bfiengine_contextFor: (a: number) => number;
    readonly bfiengine_create: (a: number) => number;
    readonly bfiengine_embed: (a: number, b: number, c: number, d: number) => number;
    readonly bfiengine_load: (a: number, b: number, c: number, d: number, e: number) => number;
    readonly bfiengine_support: () => number;
    readonly bfiengine_unload: (a: number) => void;
    readonly initThreadPool: (a: number) => number;
    readonly initThreads: (a: number) => number;
    readonly threadCheck: (a: number, b: number) => void;
    readonly wbg_rayon_poolbuilder_build: (a: number) => void;
    readonly wbg_rayon_poolbuilder_mainJS: (a: number) => number;
    readonly wbg_rayon_poolbuilder_numThreads: (a: number) => number;
    readonly wbg_rayon_poolbuilder_receiver: (a: number) => number;
    readonly wbg_rayon_start_worker: (a: number) => void;
    readonly __wasm_bindgen_func_elem_5211: (a: number, b: number, c: number, d: number) => void;
    readonly __wasm_bindgen_func_elem_5227: (a: number, b: number, c: number, d: number) => void;
    readonly __wasm_bindgen_func_elem_157: (a: number, b: number, c: number) => void;
    readonly __wasm_bindgen_func_elem_5213: (a: number, b: number, c: number) => void;
    readonly memory: WebAssembly.Memory;
    readonly __wbindgen_export: (a: number, b: number) => number;
    readonly __wbindgen_export2: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_export3: (a: number) => void;
    readonly __wbindgen_export4: (a: number, b: number, c: number) => void;
    readonly __wbindgen_export5: (a: number, b: number) => void;
    readonly __wbindgen_add_to_stack_pointer: (a: number) => number;
    readonly __wbindgen_thread_destroy: (a?: number, b?: number, c?: number) => void;
    readonly __wbindgen_start: (a: number) => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput, memory?: WebAssembly.Memory, thread_stack_size?: number }} module - Passing `SyncInitInput` directly is deprecated.
 * @param {WebAssembly.Memory} memory - Deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput, memory?: WebAssembly.Memory, thread_stack_size?: number } | SyncInitInput, memory?: WebAssembly.Memory): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput>, memory?: WebAssembly.Memory, thread_stack_size?: number }} module_or_path - Passing `InitInput` directly is deprecated.
 * @param {WebAssembly.Memory} memory - Deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput>, memory?: WebAssembly.Memory, thread_stack_size?: number } | InitInput | Promise<InitInput>, memory?: WebAssembly.Memory): Promise<InitOutput>;
