/**
 * `@seanhogg/bfi-node` — `@seanhogg/bfi-web`'s `BfiEngine` contract, natively in Node.
 * The types are bfi-web's (spec 34 §3.1); `backend: 'webgpu'` here is the GPU through
 * wgpu on Vulkan (Metal on macOS).
 */
export type BfiBackend = 'webgpu' | 'cpu';

export interface BfiCreateOptions {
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
}

/** A `draftModel`'s outcome: loaded, or refused (`refused` starts `draft_vocab_mismatch:` when its
 *  vocabulary is not the target's, `load_failed:` when its stream was bad). Never a failed load. */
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
  /** KV-cache element type. Overrides the adapter's choice; `f16` on a GPU without
   *  `shader-f16` falls back to `f32` (no error). The CPU backend's cache is always f32. */
  kvDtype?: "f16" | "f32";
  /** Tokens per KV page of the prefix cache. `0` (default) keeps whole snapshots; above 0 a
   *  KV-only model's cached sequences are fixed-size pages shared between conversations
   *  (stored once, evicted per page), and `reusedPrefixTokens` is a whole number of pages.
   *  Recurrent-state models stay whole snapshots. */
  kvPageTokens?: number;
  /** A smaller model sharing the target's tokenizer, loaded beside it for speculative decoding
   *  (`chat` requests then pass `speculative: { draftLen }`). `info.draftModel` reports it. A draft
   *  with a different vocabulary is refused (`draft_vocab_mismatch:`) and decoding stays plain. */
  draftModel?: BfiDraftModel;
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
  /** Present when speculation ran: draft tokens proposed, and how many the target accepted. */
  speculative?: { proposed: number; accepted: number };
  /** Present when the request asked for speculation but it did not run: `no_draft_model`
   *  (none loaded, or it was refused) or `recurrent_state` (the model cannot roll back). */
  speculativeDisabled?: 'no_draft_model' | 'recurrent_state';
}

/** `embed()`'s response: the OpenAI `list` of `embedding` objects, plus the recipe that made them. */
export interface BfiEmbeddingsResult {
  object: 'list';
  data: Array<{ object: 'embedding'; index: number; embedding: number[] }>;
  usage: { prompt_tokens: number; total_tokens: number };
  /** What a host builds the store's fingerprint from — read, never assumed. */
  bfi: { dimensions: number; pooling: 'last-token'; normalised: boolean; revision: string };
}

export interface BfiContextShape {
  layers: number;
  kvHeads: number;
  headDim: number;
  trainedContext: number;
  backend?: BfiBackend;
  kvBudgetBytes?: number;
  f16?: boolean;
  maxStorageBufferBindingSizeBytes?: number;
  maxBufferSizeBytes?: number;
  maxBufferBytes?: number;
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
    webgpu: { supported: boolean; reason?: string; maxBufferBytes: number; maxStorageBufferBindingSizeBytes: number; f16: boolean };
    cpu: { supported: true; simd: boolean; threads: number; kvBudgetBytes: number; maxMemoryBytes: number; deviceMemoryBytes?: number };
  };
}

export declare class BfiEngine {
  static create(options?: BfiCreateOptions): Promise<BfiEngine>;
  static support(): Promise<BfiSupport>;
  static contextFor(shape: BfiContextShape): number;
  readonly backend: BfiBackend;
  load(
    chunks: ReadableStream<Uint8Array>,
    totalBytes: number,
    onProgress?: (loaded: number, total: number) => void,
    options?: BfiLoadOptions,
  ): Promise<BfiModelInfo>;
  chat(requestJson: string, onChunk: (chunkJson: string) => void, signal?: AbortSignal): Promise<string>;
  /** One OpenAI `embeddings` request (`{ input: string | string[] }`) → the embeddings JSON
   *  (`BfiEmbeddingsResult`). The model's last-token hidden state, L2-normalised. Needs an engine
   *  created with `backend: 'cpu'` (a GPU engine rejects `engine_error:`). */
  embed(requestJson: string, signal?: AbortSignal): Promise<string>;
  unload(): void;
  dispose(): void;
}

/** `{ BfiEngine }` over the addon at `addonPath` (default: the prebuilt one beside this file). */
export declare function loadBfiNode(addonPath?: string): { BfiEngine: typeof BfiEngine };

/** `bfi_node.<platform>-<arch>.node`. */
export declare function addonFileName(platform?: string, arch?: string): string;
