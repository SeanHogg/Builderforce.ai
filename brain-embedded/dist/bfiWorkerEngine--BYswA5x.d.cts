import { L as LocalRuntimeId, a as LocalRuntimeProbe } from './probe-qyswQE8J.cjs';

/**
 * The catalog-keyed VIEW of a {@link ModelStore} for models published as ONE Hugging Face
 * file (the `hf-file` source — the Bonsai GGUFs the `bfi` engine loads): a picker speaks
 * `ref`s, the store speaks keys, and this maps one to the other (the key is the resolve
 * URL). {@link HfModelStore} is the shape every host's store satisfies — the editor's file
 * cache implements it directly over Node's `fs`.
 */

/** Where a published file is fetched from (Hugging Face redirects to its CDN). */
declare function hfResolveUrl(repo: string, file: string): string;
interface HfModelStore {
    status(ref: string): Promise<'absent' | 'ready'>;
    /** Stream the file into the store, reporting 0..1. A failed or cancelled download
     *  leaves nothing behind. */
    download(ref: string, onProgress?: (fraction: number) => void, signal?: AbortSignal): Promise<void>;
    remove(ref: string): Promise<void>;
    /** The stored file as a byte stream plus its size — what `BfiEngine.load` takes. */
    open(ref: string): Promise<{
        stream: ReadableStream<Uint8Array>;
        bytes: number;
    }>;
}

/**
 * The vocabulary a catalog row is described in — what a model is FOR, and the shape of
 * one generated WebLLM entry. Its own module so the generated data
 * (`webllmCatalog.generated.ts`) and the hand-written catalog (`catalog.ts`) share one
 * contract without importing each other's values.
 */
/** What a model is good at. A picker groups by it; the engines filter on it. */
declare const LOCAL_MODEL_USES: readonly ["chat", "coding", "reasoning", "math", "vision", "embedding"];
type LocalModelUse = (typeof LOCAL_MODEL_USES)[number];

/**
 * The models a PAGE engine can offer — one row per model, as DATA.
 *
 * An HTTP runtime tells the probe what it serves; a page engine serves only what the page
 * has downloaded, and what it COULD download has to be written down somewhere. This is
 * that list. The picker renders it, `localModelFit` checks it against the device, the
 * download manager reads its `source`, and each engine's probe reports the rows it finds
 * in its cache — so adding a model is one row here, never a branch in a host.
 *
 * Sizes and windows are the publishers' own: the Bonsai rows from the GGUF files on
 * Hugging Face (`prism-ml/Bonsai-<N>-gguf`, `siblings[].size`) and their model cards. The
 * WebLLM rows are GENERATED from the installed `@mlc-ai/web-llm`'s `prebuiltAppConfig`
 * (`scripts/gen-webllm-catalog.mjs` → `webllmCatalog.generated.ts`, held by a guard), so
 * a library bump is a regenerate, never a hand-edited row.
 * `tools` is true ONLY where the engine honours `tools`: every model on `bfi` (it
 * grammar-constrains the call), and on WebLLM only the builds its
 * `functionCallingModelIds` lists.
 */

/** Weight file format. The engine is not stored on the row — {@link ENGINE_BY_FORMAT} names it. */
type LocalModelFormat = 'gguf' | 'onnx';
/** Where a model's weights come from — the download manager's whole instruction. */
type LocalModelSource = 
/** One file the host streams from `https://huggingface.co/<repo>/resolve/main/<file>`
 *  into its own cache (the `bfi` engine loads it from there). */
{
    kind: 'hf-file';
    repo: string;
    file: string;
}
/** A WebLLM prebuilt — WebLLM downloads and caches it itself. */
 | {
    kind: 'webllm';
    modelId: string;
}
/** The browser's own built-in model (Gemini Nano / Phi-4-mini): the browser downloads
 *  and caches it, and it cannot be removed from here. Not in `LOCAL_MODEL_CATALOG` —
 *  the vendor is only known at runtime — so the page-engine store builds the row. */
 | {
    kind: 'browser';
};
interface LocalCatalogModel {
    /** The full `local/<runtime>/<model>` ref. */
    ref: string;
    /** File format for a GGUF or ONNX row. Absent on WebLLM prebuilts. */
    format?: LocalModelFormat;
    runtime: LocalRuntimeId;
    /** The bare id the engine knows. */
    model: string;
    /** Picker label — a model name, so not localized. */
    label: string;
    /** Model family, for grouping (`bonsai`, `qwen3`, `llama-3.2`, `hermes-3`). */
    family: string;
    /** Parameter count. */
    params: number;
    /** Download size in bytes (what the picker shows and Cache Storage will hold). */
    bytes: number;
    /** The window the model was TRAINED for. What an engine actually serves can be
     *  smaller — `bfi` sizes its KV cache to the device (see `kv`). */
    contextTokens: number;
    /** The attention shape `bfi` sizes its KV cache from (`BfiEngine.contextFor`), so a
     *  probe reports the context the device will SERVE, not the trained one. */
    kv?: {
        layers: number;
        kvHeads: number;
        headDim: number;
    };
    /** May take a TOOL turn on this engine. */
    tools: boolean;
    /** What the model is for — a picker groups by it, the engines filter on it. */
    uses: readonly LocalModelUse[];
    /** On the curated short list a picker shows before "All models". */
    recommended: boolean;
    source: LocalModelSource;
    requires: {
        /** Needs the WebGPU `shader-f16` feature. */
        f16?: boolean;
        /** The largest single GPU buffer binding the model needs. */
        minBufferBytes: number;
        /** GPU memory the engine reports the model needs (weights + KV + workspace). WebGPU
         *  exposes no VRAM figure, so `localModelFit` treats it as advisory. */
        vramBytes?: number;
        /** May run on the engine's CPU backend (no GPU) on a device with at least this much
         *  RAM. Absent = WebGPU only. */
        cpu?: {
            minDeviceMemoryBytes: number;
        };
    };
}

/**
 * Can THIS device run a catalog model — and on which backend? Answered from what the
 * engine reports (WebGPU present, `shader-f16` offered, the largest buffer binding it
 * grants; for `bfi`, its CPU backend's memory budget too) before anyone downloads a
 * gigabyte to find out. Pure: the host asks its engine for the support record
 * (`BfiEngine.support()` or a WebGPU adapter read) and passes it in.
 *
 * WebGPU wins when the model fits it. A row that declares `requires.cpu` may otherwise
 * run on the engine's CPU backend (`bfi` compiled to wasm runs the native kernels in
 * wasm memory) when the device has the memory: its weights + the CPU KV budget + the
 * working set under the memory the browser will grant ({@link cpuMemoryCeiling}), and the
 * device's RAM at least the row's floor. Every constant is Rust's (`kv_plan`, generated
 * into `bfiLimits.generated.ts` at vendor time); the engine applies the same rule.
 */

/** Where a model runs on this device. */
type LocalBackend = 'webgpu' | 'cpu';
/** The engine's CPU backend (`BfiEngine.support().backends.cpu`). */
interface LocalCpuSupport {
    supported: boolean;
    /** Built with WebAssembly SIMD128. */
    simd: boolean;
    /** Threads the kernels run on. */
    threads: number;
    /** The KV-cache budget a CPU load uses by default. */
    kvBudgetBytes?: number;
    /** Weights + KV + working set must fit under this (wasm32: 4 GiB). */
    maxMemoryBytes?: number;
    /** The device's RAM, when the host can read it (`navigator.deviceMemory`, `os.totalmem()`). */
    deviceMemoryBytes?: number;
}
/** The engine's WebGPU backend (`BfiEngine.support().backends.webgpu`). */
interface LocalWebGpuSupport {
    supported: boolean;
    reason?: string;
    maxBufferBytes: number;
    maxStorageBufferBindingSizeBytes?: number;
    f16: boolean;
}
/** What the device offers. The top level is the WebGPU adapter (contract version 2);
 *  `backends` is present when the engine has more than one. Never requires creating a
 *  device. */
interface LocalDeviceSupport {
    /** Version of the cross-language support record. */
    contractVersion?: 2;
    supported: boolean;
    /** Why WebGPU is unavailable, when `supported` is false. */
    reason?: string;
    f16: boolean;
    /** Adapter `maxBufferSize`: the largest allocatable GPU buffer. */
    maxBufferSizeBytes?: number;
    /** Adapter `maxStorageBufferBindingSize`: the largest storage-buffer binding. */
    maxStorageBufferBindingSizeBytes?: number;
    /** @deprecated Version 1 conflated the two limits. Use the explicit fields. */
    maxBufferBytes: number;
    /** Requested adapter preference, not a claim about the selected hardware. */
    requestedPowerPreference?: 'high-performance' | 'low-power';
    backends?: {
        webgpu?: LocalWebGpuSupport;
        cpu?: LocalCpuSupport;
    };
}
/** Why a model cannot run here — a stable code a picker maps to copy. */
type LocalModelUnfit = 'webgpu_unavailable' | 'shader_f16_unavailable' | 'buffer_too_small' | 'vram_too_small' | 'memory_insufficient';
type LocalModelFit = {
    fits: true;
    backend: LocalBackend;
} | {
    fits: false;
    reason: LocalModelUnfit;
    detail?: string;
};

/**
 * Phase 5 — Advanced Model & KV Cache Optimization: shared types.
 *
 * Browser-compatible only: pure TypeScript, no native code, no dependencies.
 * Decoupled from the page engines (which only know HOW to run: `pageEngines/`) and from
 * `execution/adaptive/` (which only decides WHERE/HOW). This module owns KV reuse,
 * quantization-aware execution, and gated advanced decode paths.
 */

/** An opaque, byte-sized snapshot of the KV state covering an exact token prefix. */
interface KvState {
    /** The exact token ids the state covers (the prompt prefix it was computed from). */
    tokens: readonly number[];
    /** Engine-private payload. Only the engine that produced it can restore it. */
    data: unknown;
    /** Resident size of `data`, charged against the prefix store's byte bound. */
    bytes: number;
}
/**
 * KV snapshot/restore port a page engine MAY expose (`PageEngine.kv`). The engine
 * serializes its own turns (the engine queue), so tokenize → generate → snapshot of one
 * turn never interleaves with another's.
 *
 * Contract: after `restore(state)` the NEXT chat whose prompt tokens start with
 * `state.tokens` must prefill only the remaining tokens, and must always re-evaluate at
 * least the final prompt token (so a fully matching prompt still yields logits). A failed
 * `restore` must leave the engine clean (as if never restored).
 */
interface KvStatePort {
    /** The five parts that must ALL match before a state may be restored. */
    compatibility(): CompatibilityParts;
    /** Token ids of the rendered prompt for this request, using the loaded model's tokenizer. */
    tokenize(body: ChatCompletionsRequest): number[] | Promise<number[]>;
    /**
     * State covering the first `upTo` tokens of the most recently tokenized / generated
     * prompt. Called after a completion ends.
     */
    snapshot(upTo: number): Promise<KvState>;
    restore(state: KvState): Promise<void>;
}
/** Quantization formats Phase 5 routes on. `fp16` is local to this module. */
type KvQuantization = 'q4' | 'q5' | 'q8' | 'fp16';
/** Backend kinds a quant plan may target. Matches Phase 1 `BackendKind`. */
type KvBackendKind = 'onnx' | 'wllama' | 'webllm' | 'mock';
/**
 * Everything that MUST match before any KV state is reused.
 * Semantic / approximate retrieval is intentionally NOT a match criterion.
 */
interface CompatibilityParts {
    /** Model identity (id). */
    modelId: string;
    /** Weight-file / checksum identity. Different weights ⇒ no reuse. */
    weightsHash: string;
    /** Tokenizer identity (vocab + special-token layout). */
    tokenizerId: string;
    /** Positional encoding config, e.g. `rope:theta=10000:scale=1`. */
    positionalConfig: string;
    /** Attention config, e.g. `mha:heads=32:kvHeads=8:headDim=64`. */
    attentionConfig: string;
}
/** Compatibility key with a canonical string form used as a map key. */
interface CompatibilityKey extends CompatibilityParts {
    /** Canonical encoding of the five parts. */
    key: string;
}
type OptimizationFlag = 'prefixCache' | 'preconvertQuant' | 'speculativeDecoding' | 'continuousBatching' | 'activationSparsity';
interface AdvancedCapabilities {
    speculativeDecoding: boolean;
    continuousBatching: boolean;
    activationSparsity: boolean;
    /** Draft model present — required for speculative decoding. */
    hasDraftModel: boolean;
    /** Fraction of activations that are zero/skippable (0 = dense). */
    sparsityFraction: number;
    /**
     * Model family. Architecture-specific opts are refused on incompatible
     * families (e.g. speculative decoding is decoder-transformer only).
     */
    architecture: string;
}
interface QuantPlan {
    native: KvQuantization;
    runtime: KvQuantization;
    converted: boolean;
    conversionCost: number;
    bytesPerParam: number;
}
interface KvModelRef {
    id: string;
    quantization: KvQuantization;
    paramsB?: number;
    weightsHash?: string;
}
interface KvGenerateRequest {
    tokens: number[];
    /** Decode steps after prefill. Default 0. */
    maxNewTokens?: number;
    model: KvModelRef;
    tokenizerId: string;
    positionalConfig: string;
    attentionConfig: string;
    /**
     * Session identifier. Compatible sessions SHARE the cache — this is
     * deliberately NOT part of the compatibility key.
     */
    sessionId?: string;
    /** Optional text used by an injectable quality scorer. */
    output?: string;
    baselineOutput?: string;
}
interface KvGenerateResult {
    output: string;
    compatibilityKey: string;
    cachedTokens: number;
    computeTokens: number;
    simulatedMs: number;
    bandwidthBytes: number;
    qualityScore: number;
    withinTolerance: boolean;
    servedFromCache: boolean;
    optimizationsApplied: OptimizationFlag[];
    evictedPages: number;
    quantPlan: QuantPlan;
}
type QualityScorer = (input: {
    output: string;
    baselineOutput: string;
    quantization: KvQuantization;
    baselineQuantization: KvQuantization;
}) => number;
interface KvCostModel {
    cacheHitPerToken: number;
    computePerToken: number;
    conversionPerToken: number;
    draftPerToken: number;
    verifyPerToken: number;
}
interface KvCacheStats {
    hits: number;
    misses: number;
    pages: number;
    bytes: number;
    evictions: number;
    /** Distinct recently seen session ids (bounded by `maxSessions`). */
    sessions: number;
}
interface KvCacheRuntimeOptions {
    maxBytes?: number;
    pageTokens?: number;
    flags?: Partial<Record<OptimizationFlag, boolean>>;
    capabilities?: Partial<AdvancedCapabilities>;
    qualityScorer?: QualityScorer;
    qualityBaseline?: KvQuantization;
    qualityTolerance?: number;
    now?: () => number;
    costs?: Partial<KvCostModel>;
    layers?: number;
    kvDim?: number;
    /** Draft-token block size when speculative decoding is active. */
    draftLen?: number;
    /** 0..1 fraction of draft tokens accepted (injected; tests set 1). */
    draftAccuracy?: number;
    /** Target format when `preconvertQuant` is on. Default `q4`. */
    preconvertTo?: KvQuantization;
    /**
     * Distinct session ids remembered for `stats().sessions`, least recently
     * seen forgotten first. Default 1024.
     */
    maxSessions?: number;
}
interface KvCacheRuntime {
    generate(request: KvGenerateRequest): Promise<KvGenerateResult>;
    generateBatch(requests: KvGenerateRequest[]): Promise<KvGenerateResult[]>;
    lookup(request: KvGenerateRequest): {
        matched: number;
        key: string;
    };
    setEnabled(flag: OptimizationFlag, enabled: boolean): void;
    isEnabled(flag: OptimizationFlag): boolean;
    stats(): KvCacheStats;
    clear(): void;
}

/**
 * THE contract every engine that runs INSIDE the page implements (PRD 34 §3.4) — Chrome's
 * built-in model (Prompt API), WebLLM and our WebGPU `bfi`.
 *
 * An engine answers two questions and nothing else: what it can serve right now (a probe
 * shaped exactly like an HTTP runtime's, so the shared plan reads it unchanged) and a
 * chat completion as OpenAI chunks. Turning that into the `fetch` the shared streamer
 * drives — SSE framing, failover statuses, the non-streaming answer — is the ONE shim's
 * (`pageEnginesFetch`), never an engine's.
 */

/** The request as the streamer sends it: OpenAI `chat.completions` JSON. Gateway-only
 *  fields ride along; an engine reads what it needs and ignores the rest. */
interface ChatCompletionsRequest {
    model?: unknown;
    messages?: unknown;
    tools?: unknown;
    stream?: unknown;
    [field: string]: unknown;
}
/** One OpenAI `chat.completion.chunk` — the shape every engine yields. */
interface ChatCompletionChunk {
    id?: string;
    model?: string;
    choices: Array<{
        index: number;
        delta: {
            role?: string;
            content?: string | null;
            tool_calls?: Array<{
                index: number;
                id?: string;
                type?: string;
                function?: {
                    name?: string;
                    arguments?: string;
                };
            }>;
        };
        finish_reason: string | null;
    }>;
    usage?: Record<string, unknown> | null;
}
interface PageEngine {
    runtime: LocalRuntimeId;
    /** The non-routable root its chat route is answered at (`http://<runtime>.local`). */
    baseUrl: string;
    /** What it can serve right now, or null when nothing is ready. NEVER downloads, never
     *  throws; memoized, so asking per turn is free while nothing moved. */
    probe(options?: {
        fresh?: boolean;
    }): Promise<LocalRuntimeProbe | null>;
    /** Drop the memoized probe — a model was downloaded or removed. */
    invalidate(): void;
    /**
     * The completion as OpenAI chunks. Anything that stops it from STARTING — a refusal,
     * a model not downloaded, an oversized prompt — is thrown before the iterable is
     * returned (or by its first pull) as a {@link PageEngineError}, so the shim answers a
     * non-2xx and the failover moves on before the user saw anything.
     */
    chatCompletions(body: ChatCompletionsRequest, signal?: AbortSignal): Promise<AsyncIterable<ChatCompletionChunk>>;
    /**
     * OPTIONAL KV-state capability. An engine that can snapshot and restore the KV state of
     * a prompt prefix exposes it here (it may be a getter that is `undefined` until a model
     * is loaded, or when the loaded model lacks it). `withPrefixCache`
     * (`execution/kvcache/backendCache.ts`) uses it; engines without it work unchanged.
     */
    readonly kv?: KvStatePort;
}
/** A refusal with the HTTP status the shim answers it with. */
declare class PageEngineError extends Error {
    readonly status: number;
    readonly code: string;
    constructor(status: number, code: string, message?: string);
}

/**
 * THE frames for reaching a page engine that runs somewhere else — ONE declaration for
 * every boundary it crosses (PRD 34 §3.4):
 *
 *  - the editor's extension host ↔ its chat webview (postMessage), and ↔ its own `bfi`
 *    worker (`worker_threads`);
 *  - a page (web, Rovr) ↔ the dedicated Web Worker its `bfi` engine runs in, so CPU
 *    decoding never blocks the page.
 *
 *   caller → engine   `pageEngine.probe` · `pageEngine.chat` · `pageEngine.abort`
 *   engine → caller   `pageEngine.probed` · `pageEngine.chunk` · `pageEngine.end` · `pageEngine.error`
 *                     · `pageEngine.alive` (a chat still running with nothing to send yet — a
 *                       load, a queued turn — so the caller's inactivity timeout is not hit)
 *
 * Every frame carries the request `id` the caller minted. Pure — no DOM, no Node.
 */

/** caller → engine */
type PageEngineRequest = {
    type: 'pageEngine.probe';
    id: string;
    runtime: LocalRuntimeId;
    fresh?: boolean;
} | {
    type: 'pageEngine.chat';
    id: string;
    runtime: LocalRuntimeId;
    body: Record<string, unknown>;
} | {
    type: 'pageEngine.abort';
    id: string;
};
/** engine → caller */
type PageEngineReply = {
    type: 'pageEngine.probed';
    id: string;
    probe: LocalRuntimeProbe | null;
} | {
    type: 'pageEngine.chunk';
    id: string;
    chunk: unknown;
} | {
    type: 'pageEngine.end';
    id: string;
} | {
    type: 'pageEngine.alive';
    id: string;
} | {
    type: 'pageEngine.error';
    id: string;
    status: number;
    code: string;
    message: string;
};
declare const PAGE_ENGINE_REQUEST_TYPES: readonly ["pageEngine.probe", "pageEngine.chat", "pageEngine.abort"];
declare const PAGE_ENGINE_REPLY_TYPES: readonly ["pageEngine.probed", "pageEngine.chunk", "pageEngine.end", "pageEngine.error", "pageEngine.alive"];
/** Whether a caller-received message is one of the engine's replies. */
declare function isPageEngineReply(message: unknown): message is PageEngineReply;
/** Whether an engine-received message is one of the caller's requests. */
declare function isPageEngineRequest(message: unknown): message is PageEngineRequest;

type ReplyPayload<T extends PageEngineReply['type']> = Omit<Extract<PageEngineReply, {
    type: T;
}>, 'type'>;
interface PageEngineServerIo {
    /** Post a reply to the caller. */
    reply<T extends PageEngineReply['type']>(type: T, payload: ReplyPayload<T>): void;
    /** Subscribe to the caller's requests; returns the unsubscribe. */
    listen(onRequest: (request: PageEngineRequest) => void): () => void;
}
/** Serve `engines()` over `io`. The engines are read lazily, on the first request — a
 *  surface that never routes a turn to a page model never builds them. */
declare function servePageEngines(engines: () => readonly PageEngine[], io: PageEngineServerIo): () => void;

/**
 * The CALLER side of a remote page engine: a {@link PageEngine} whose probe and chat run
 * over a port (`protocol.ts`) to engines living elsewhere — the editor host's view of its
 * webview and worker, a page's view of its `bfi` Web Worker. Because each proxy IS a
 * `PageEngine`, nothing downstream changes: the fetch shim (`pageEnginesFetch`) and the
 * local-first plan read it like an in-place engine.
 *
 * Failure is quiet by contract: with no port for a runtime a probe answers null and a
 * chat is refused with a 503 the failover routes around; a port that goes away ends an
 * answer in flight with an error, never a hang; an abort here aborts the engine there.
 * A far side that goes SILENT — no chunk and no `pageEngine.alive` for
 * {@link PAGE_ENGINE_CHAT_IDLE_MS} — ends the answer the same way
 * ({@link PAGE_ENGINE_DETACHED}): a port can vanish without anyone telling the caller.
 */

/** Where a proxy's requests go. */
interface PageEnginePort {
    post(message: PageEngineRequest): void;
}
interface PageEngineClientOptions {
    /** How long a probe waits for an answer before reading as absent. */
    probeTimeoutMs: number;
    newId?: () => string;
    /** The 503 message when no port serves a runtime (host copy, e.g. "the panel is closed"). */
    unavailableMessage?: string;
    /** The error message when a port goes away mid-answer. */
    detachedMessage?: string;
    /** How long a chat may go without a frame (default {@link PAGE_ENGINE_CHAT_IDLE_MS}). */
    chatIdleMs?: number;
    /** A probe on `port` timed out with nothing at all heard from that port meanwhile. */
    onProbeTimeout?: (port: PageEnginePort) => void;
    /** Something arrived from `port` — including a late answer to a timed-out probe. */
    onHeard?: (port: PageEnginePort) => void;
}
interface PageEngineProxyOptions {
    /** This proxy's probe timeout (default the client's). */
    probeTimeoutMs?: number;
}
interface PageEngineClient {
    /** A proxy engine for `runtime`, sending through whatever `portFor()` names now. */
    engine(runtime: LocalRuntimeId, baseUrl: string, portFor: () => PageEnginePort | undefined, proxy?: PageEngineProxyOptions): PageEngine;
    /** Route a received message; true when it was one of the engine's replies. */
    receive(message: unknown): boolean;
    /** `port` is gone: probes in flight on it read null, answers in flight end in an error. */
    drop(port: PageEnginePort): void;
}
declare function createPageEngineClient(options: PageEngineClientOptions): PageEngineClient;

/** A worker with nothing in flight for this long is terminated (it respawns on demand). */
declare const ENGINE_WORKER_IDLE_MS: number;
/** caller → worker: drop memoized probes (a model was downloaded or removed). */
declare const ENGINE_WORKER_INVALIDATE = "engineWorker.invalidate";
/** worker → caller: the engine trapped; terminate me and start a fresh worker. */
declare const ENGINE_WORKER_FATAL = "engineWorker.fatal";
/** A started worker, as the lifecycle drives it. */
interface EngineWorkerHandle {
    post(message: unknown): void;
    terminate(): void;
}
interface EngineWorkerEvents {
    onMessage(message: unknown): void;
    /** The worker errored or exited. */
    onGone(reason: string): void;
}
interface EngineWorkerOptions {
    /** Start a worker (a host's platform: `new Worker(…)`, `new worker_threads.Worker(…)`). */
    spawn(events: EngineWorkerEvents): EngineWorkerHandle | Promise<EngineWorkerHandle>;
    /** Every message from the worker that is not a lifecycle frame. */
    onMessage(message: unknown): void;
    /** A worker stopped: fail what was in flight on `port` (the remote client's `drop`). */
    onStopped(port: PageEnginePort, reason: string): void;
    idleMs?: number;
    /** Logs why a worker went away (a crash, a trap). Default `console.warn`. */
    warn?: (message: string) => void;
    now?: () => number;
}
interface EngineWorker {
    /** The live worker's port, starting one if none runs. */
    port(): PageEnginePort;
    /** Whether a worker runs now. */
    running(): boolean;
    /** Tell a running worker's engines to drop their memos (no worker is started for it). */
    invalidate(): void;
    /** Terminate it; the next `port()` starts a new one. */
    dispose(): void;
    /** Terminate it as a crash would (`reason` is logged) — the next `port()` starts a
     *  fresh one. For a worker that reported it cannot go on (its threads did not start). */
    restart(reason: string): void;
}
declare function createEngineWorker(options: EngineWorkerOptions): EngineWorker;
/** The worker side's transport. */
interface EngineWorkerEndpoint {
    post(message: unknown): void;
    /** Subscribe to the caller's messages; returns the unsubscribe. */
    listen(onMessage: (message: unknown) => void): () => void;
    /** Subscribe to this realm's uncaught errors and unhandled rejections — where a trap
     *  inside an engine's async work surfaces (a Web Worker's `error` /
     *  `unhandledrejection`, Node's `unhandledRejection`). The listener answers true when
     *  the error was a trap it reported, so the host may suppress the realm's default
     *  report (a Web Worker's `preventDefault`, so the page sees one FATAL, not also an
     *  `error` event). */
    onUncaught?(listener: (error: unknown) => boolean): void;
}
interface EngineWorkerServeOptions {
    /** Runs once, before the FATAL frame: forget the poisoned module (`forgetBfiWeb`). */
    onFatal?: () => void;
}
interface ServedEngineWorker {
    /** Report a trap (or any unrecoverable state) — the caller terminates and respawns.
     *  Pass it as an engine's `onTrap`. Only the first report is sent. */
    fatal(error: unknown): void;
}
/**
 * The WORKER half: serve `engines` over `endpoint`, honour INVALIDATE, hand every other
 * message to `onOther` (an engine's own frames, e.g. `bfi.init`), and report a trap —
 * from `fatal`, or uncaught in this realm — as the ONE FATAL frame.
 */
declare function serveEngineWorker(endpoint: EngineWorkerEndpoint, engines: () => readonly PageEngine[], onOther?: (message: unknown) => void, options?: EngineWorkerServeOptions): ServedEngineWorker;
/** Whether `e` is a WebAssembly trap — the instance that threw it is poisoned. */
declare function isWasmTrap(e: unknown): boolean;

/**
 * Which device backend `bfi` opens — WebGPU or the CPU — when a model fits BOTH.
 *
 * `localModelFit` answers "does it fit, and where" with the first backend that holds the
 * model (WebGPU, then CPU). When the device record says the model fits on each, that is a
 * COST question, and it is the adaptive controller's (`execution/adaptive`): its plan
 * picks the backend, its reasoning trail is logged through the engine's decision sink, and
 * the answer's measured speed (ms per generated token, from the engine's own chunk stream)
 * goes to the online learner, whose recommendation moves the controller's config for the
 * next turn (`execution/adaptive/tuning.ts`). The learner stays suggestion-only; the
 * advisor is the caller that applies.
 *
 * When only one backend fits there is nothing to choose: the fit stands, unobserved.
 */

/** Where one turn runs, and how to watch it run. */
interface BfiPlacement {
    fit: LocalModelFit;
    /** The turn's chunks, passed through unchanged; a completed answer is reported to the learner. */
    observe(chunks: AsyncGenerator<ChatCompletionChunk>): AsyncGenerator<ChatCompletionChunk>;
}
interface BfiBackendAdvisor {
    /** `contextFor`: the window each backend would SERVE this model — a turn is never moved to a
     *  backend whose window cannot hold it (the probe reported the fit's backend window). */
    place(row: LocalCatalogModel, servable: LocalDeviceSupport, body: ChatCompletionsRequest, contextFor: (backend: LocalBackend) => Promise<number>): Promise<BfiPlacement>;
}

/**
 * Our transformer — the native `bfi` engine compiled to WebAssembly over WebGPU, or over the CPU
 * where there is no GPU (`bfi-web`, PRD 34 §3.1) — as a page engine answering the `bfi`
 * runtime's chat route. The backend is the fit's: `localModelFit` offers a Bonsai row on
 * WebGPU when the adapter fits it, else on the engine's CPU backend when the device has
 * the memory, and the engine opens exactly that backend (`create({ backend })`) — the
 * probe's predicted context and the load always agree.
 *
 * The wasm package is vendored by the host, so this adapter takes its loader as a
 * dependency (`loadBfi`) rather than importing it: brain-embedded compiles and tests
 * without it, and a host that never offers `bfi` never fetches the wasm.
 *
 * The host owns download and cache (the `hf-file` model store); `bfi` only ever reads
 * weights the store already holds. A probe looks in the store FIRST and answers null
 * without loading the wasm when no Bonsai file is there; a chat call for a model that is
 * not downloaded is a 503 before anything streams. `tools` is honoured for every model —
 * `bfi` grammar-constrains the call.
 *
 * The window a probe reports is the one the engine will SERVE: `bfi` sizes its KV cache
 * to the device (a 2 GiB budget, f16 when the adapter has `shader-f16`), so Bonsai 8B's
 * trained 65,536 tokens become ~14k in a browser; on the CPU an f32 cache under 512 MiB
 * (Bonsai 1.7B ≈ 2.3k). Before a load that is
 * `BfiEngine.contextFor` over the row's KV shape — the engine's own formula, never a
 * copy of it — and after one it is what the load actually allocated.
 *
 * This engine always runs in a WORKER — a page's dedicated Web Worker (`bfiWorker.ts`,
 * every host's page, the editor's webview included) or the editor host's
 * `worker_threads` worker (`hostBfi/worker.ts`). A wasm trap poisons the realm's
 * instance, so `onTrap` reports it and the host starts a fresh worker. Every load,
 * eviction and stream runs through ONE queue (`engineQueue.ts`).
 */

/** `bfi-web`'s model summary (§3.1). */
interface BfiModelInfo {
    arch: string;
    /** The backend the engine runs on. */
    backend?: LocalBackend;
    /** The context the load actually allocated (≤ the trained window). */
    contextTokens: number;
    vocab: number;
    params: number;
    kvF16?: boolean;
}
/** `BfiEngine.contextFor`'s input: a model's attention shape plus the device. */
interface BfiContextShape {
    layers: number;
    kvHeads: number;
    headDim: number;
    trainedContext: number;
    /** Which backend's rule (default WebGPU); `cpu` = f32 KV, no buffer cap. */
    backend?: LocalBackend;
    kvBudgetBytes?: number;
    f16?: boolean;
    maxStorageBufferBindingSizeBytes?: number;
}
/** A live `BfiEngine` (§3.1) — structurally typed so the wasm package is not a build dep. */
interface BfiEngineInstance {
    load(chunks: ReadableStream<Uint8Array>, totalBytes: number, onProgress?: (loaded: number, total: number) => void): Promise<BfiModelInfo>;
    chat(requestJson: string, onChunk: (chunkJson: string) => void, signal?: AbortSignal): Promise<string>;
    unload(): void;
    /** Native (`@seanhogg/bfi-node`) only: stop the engine's thread and free its model. A
     *  wasm engine dies with its worker; a native one lives in the process, so a trap must
     *  end it explicitly. */
    dispose?(): void;
}
/** The `BfiEngine` class's statics (§3.1). */
interface BfiEngineStatic {
    /** `auto` (default) = WebGPU when an adapter exists, else the CPU. */
    create(options?: {
        backend?: LocalBackend | 'auto';
    }): Promise<BfiEngineInstance>;
    support(): Promise<LocalDeviceSupport>;
    /** The context a load will serve on this shape and device (pure; 0 on a bad shape). */
    contextFor(shape: BfiContextShape): number;
}
interface BfiModule {
    BfiEngine: BfiEngineStatic;
}
interface BfiPageEngine extends PageEngine {
    /** The device's support record for the PICKER — every backend, whether or not this
     *  host serves it (`backends` restricts the probe and the chat only). */
    support(): Promise<LocalDeviceSupport>;
}
interface BfiEngineOptions {
    /** Loads the vendored `bfi-web` module (a dynamic import of its URL, in a host). */
    loadBfi: () => Promise<BfiModule>;
    store: Pick<HfModelStore, 'status' | 'open'>;
    /** The device's RAM where the engine cannot read it itself — a Node host passes
     *  `os.totalmem()`; a page leaves it to `navigator.deviceMemory`. */
    deviceMemoryBytes?: number;
    /** The backends this host SERVES `bfi` on (default both): the probe and the chat. The
     *  editor's webview worker serves `['webgpu']`, so CPU decoding never runs beside the
     *  chat UI; the extension host's worker serves both on the native addon (its GPU is
     *  native wgpu) and `['cpu']` on the wasm fallback. `support()` — the picker's record
     *  — is never restricted. */
    backends?: readonly LocalBackend[];
    /** A wasm trap poisoned the instance: the host terminates this worker and starts a
     *  fresh one (`serveEngineWorker`'s `fatal`). A native engine's panic arrives the same
     *  way (`@seanhogg/bfi-node` raises it as a `RuntimeError`). */
    onTrap?: (error: unknown) => void;
    /** The engine's own `support()` is cheap here — a native addon (`@seanhogg/bfi-node`)
     *  has no wasm to compile — so it answers the picker and the probe even before any
     *  model is downloaded, and the record is the real device's (its GPU, its RAM). */
    supportFromEngine?: boolean;
    /** Which backend a model that fits BOTH runs on (default: the adaptive controller's plan,
     *  tuned by the online learner — `bfiBackendAdvisor.ts`). */
    advisor?: BfiBackendAdvisor;
    ttlMs?: number;
    now?: () => number;
}
declare function createBfiEngine(options: BfiEngineOptions): BfiPageEngine;

/**
 * `bfi`'s support record WITHOUT the wasm — for the picker on a device with no Bonsai
 * downloaded yet. Listing the catalog must not start a worker or compile 3.7 MB of wasm
 * just to say "Download (250 MB)", so until a model is in the store the record is built
 * from what the page itself can read: the WebGPU adapter (no device), WebAssembly SIMD
 * (the default artifact needs it to instantiate at all), and the CPU planning constants
 * Rust generates (`BFI_CPU_LIMITS`, `cpuMemoryCeiling`). Once a model is downloaded the
 * engine's own `BfiEngine.support()` answers.
 */

/** The support record `BfiEngine.support()` would give, read without the engine. */
declare function bfiSupportWithoutWasm(deviceMemoryBytes?: number | undefined): Promise<LocalDeviceSupport>;

/**
 * The WORKER half of `bfi` in a dedicated Web Worker (see `bfiWorkerEngine.ts` for the
 * page half and the frames). A host's worker module is one line: `runBfiWorker()`.
 * Lives in the `/bfi` entry because it loads the vendored wasm.
 *
 * What differs per host arrives in the `bfi.init` frame: the wasm URLs, the backends
 * this worker serves, and whether it reads models from this origin's Cache Storage or
 * through the page (`relayStore` — the editor's webview, whose models live in the
 * extension host's file cache and are reached only over the page's bridge).
 *
 * A wasm trap poisons this worker's instance (the glue cannot re-initialize in the same
 * realm), so it is reported as the lifecycle's FATAL frame — `serveEngineWorker` does
 * that for an engine's `onTrap` and for a trap surfacing as an uncaught error or an
 * unhandled rejection — and the page starts a fresh worker. A threaded artifact that
 * does not start is reported as `bfi.threadsFailed`: the page replaces this worker with a
 * single-threaded one.
 */

interface RunBfiWorkerOptions {
    /** The model store the engine reads when the page does not relay one; default this
     *  origin's Cache Storage. */
    store?: Pick<HfModelStore, 'status' | 'open'>;
    /** Load the wasm module; default the vendored `bfi-web` (tests inject). */
    loadBfi?: (wasmUrl: string, threads?: BfiThreadsSource) => Promise<BfiModule>;
}
/** The WORKER half: call once at the top of the worker module. */
declare function runBfiWorker(scope?: MessageEndpointLike, options?: RunBfiWorkerOptions): void;

/**
 * THE `bfi-web` loader — the one way a `bfi` worker (`runBfiWorker`, the editor host's
 * `hostBfi/worker.ts`) loads the wasm.
 *
 * `@seanhogg/bfi-web` is the vendored wasm-pack build of the native `bfi` engine (PRD 34 §3.1,
 * `packages/bfi-web`). This module dynamic-imports it, runs its wasm-bindgen initializer
 * with the wasm URL the HOST's bundler emitted — once, however many engines or calls ask
 * — and hands back the `BfiEngine` class in the shape `bfiEngine.ts` takes. Only the URL
 * differs per host (Next asset, Vite `?url`, `chrome.runtime.getURL`, a file's bytes);
 * everything else lives here. `bfi` never runs on a page's own thread: a wasm trap
 * poisons its realm, and only a worker can be replaced.
 *
 * It is its own entry (`@seanhogg/builderforce-brain-embedded/bfi`), never re-exported
 * from the root: `@seanhogg/bfi-web` is not published, so it stays EXTERNAL in this
 * package's build and only a host that links it may import this entry. An embed that
 * imports the root alone never meets the specifier.
 *
 * The entry also carries the `bfi` page engine itself and the `hf-file` URL rule, for a
 * host that runs the engine OUTSIDE a page (the editor's extension host, in a worker,
 * on the CPU backend) over its own file store — React-free, so that worker stays small.
 */

/** Where the wasm binary comes from: a URL the host's bundler emitted (a page), or its
 *  bytes (a Node host reads the file — Node's `fetch` has no `file:`). */
type BfiWasmSource = string | URL | ArrayBuffer | ArrayBufferView;
/** The slice of the wasm-pack `--target web` module this loader uses. */
interface BfiWebModule extends BfiModule {
    /** wasm-bindgen's initializer: fetches and instantiates the binary at `module_or_path`. */
    default(options: {
        module_or_path: BfiWasmSource;
    }): Promise<unknown>;
    /** The THREADED artifact only: start the rayon pool of `n` workers. */
    initThreads?(n: number): Promise<number>;
}
/**
 * The THREADED artifact (`packages/bfi-web/threads/`, built on a pinned nightly with
 * atomics), which a host SERVES as plain files — its pool workers find the glue by URL —
 * and the loader imports at runtime. CPU-only: it carries no WebGPU backend.
 */
interface BfiThreadsSource {
    /** Absolute URL of the threaded glue (`…/threads/bfi_web.js`). */
    moduleUrl: string;
    /** Absolute URL of its wasm (`…/threads/bfi_web_bg.wasm`). */
    wasmUrl: string;
}
interface BfiLoadOptions {
    /** The threaded artifact, offered when the host serves it. Used only where threads
     *  exist (cross-origin isolated: `SharedArrayBuffer` + `Worker`) and there is no WebGPU
     *  adapter to prefer. */
    threads?: BfiThreadsSource;
    /** Pool size; default `navigator.hardwareConcurrency`. */
    threadCount?: number;
    /** Imports the threaded glue by URL. Injected only by tests. */
    importThreads?: (moduleUrl: string) => Promise<BfiWebModule>;
    /** How long the pool may take to start (default {@link BFI_THREADS_START_TIMEOUT_MS}). */
    threadsTimeoutMs?: number;
}
/** wasm-bindgen-rayon's pool start (`initThreads`) can hang — a helper worker that never
 *  reports in — so it is raced against this. */
declare const BFI_THREADS_START_TIMEOUT_MS = 10000;
/**
 * The threaded artifact applied here and did not start. Its instance may already exist
 * in this realm, and a realm never holds two wasm instances, so the default artifact is
 * NOT loaded beside it: the host replaces the worker with a single-threaded one
 * (`runBfiWorker` reports it; `createBfiWorkerEngine` respawns without `threads`).
 */
declare class BfiThreadsError extends Error {
    constructor(message: string);
}
/** Whether `e` is a {@link BfiThreadsError} (by name: it may cross a realm). */
declare const isBfiThreadsError: (e: unknown) => boolean;
/** Imports the package. Injected only by tests; a host never passes it. */
type BfiWebImporter = () => Promise<BfiWebModule>;
/**
 * Load `bfi-web` with its binary at `wasmUrl`, initializing the wasm once per worker.
 * With `options.threads`, a cross-origin-isolated context without a WebGPU adapter loads
 * the THREADED artifact instead and starts its rayon pool
 * (`initThreads(navigator.hardwareConcurrency)`, raced against
 * {@link BFI_THREADS_START_TIMEOUT_MS}); one that fails or times out rejects with
 * {@link BfiThreadsError} — never a second instance in this realm. A failed load is not
 * cached, so a later call (a retry after going online) tries again.
 */
declare function loadBfiWeb(wasmUrl: BfiWasmSource, importer?: BfiWebImporter, options?: BfiLoadOptions): Promise<BfiModule>;
/**
 * Forget the initialized module — after a wasm trap poisoned it. The next `loadBfiWeb`
 * imports and initializes again; in practice the realm is a worker that is about to be
 * replaced (the glue keeps its instance per realm), so this only guarantees nothing here
 * hands the poisoned module out again.
 */
declare function forgetBfiWeb(): void;

/**
 * `bfi` in a DEDICATED WEB WORKER — on every page host: the web app, Rovr and the
 * editor's chat webview. Never on the page's own thread, for two reasons:
 *
 *  - without WebGPU, `bfi-web` decodes on the CPU synchronously, token by token; on the
 *    page's main thread that freezes the UI for the whole answer;
 *  - a wasm trap poisons the realm's instance for good (the glue cannot re-initialize),
 *    and only a worker can be thrown away and replaced.
 *
 * So the page runs the whole `bfi` page engine (`createBfiEngine`: the wasm, its WebGPU —
 * `navigator.gpu` exists in dedicated workers — or CPU backend, the model store) in a
 * worker, and talks to it over the remote page-engine frames (`remote/protocol.ts`) the
 * editor uses between its host and webview. The worker's life is the ONE engine-worker
 * lifecycle (`remote/engineWorker.ts`): started on first use, respawned after a crash or
 * a wasm trap, torn down after five idle minutes and on `dispose()`, and a model that
 * keeps crashing it is failed for the session.
 *
 *   page → worker   `bfi.init` (the wasm URLs, the backends, the store) · `bfi.support`
 *                   · `bfi.stored` · the lifecycle and page-engine frames
 *   worker → page   `bfi.supported` · `bfi.store` · `bfi.threadsFailed`
 *                   · the lifecycle and page-engine frames
 *
 * Model downloads stay on the page (the picker's store). The worker reads the same
 * origin's Cache Storage — or, with `relayStore`, the page's own store over `bfi.store`
 * frames (the editor's webview, whose models are the extension host's files). A finished
 * download invalidates its memoized probe. With nothing downloaded, `support()` answers
 * from the page itself (`bfiSupportWithoutWasm`) — the picker listing the catalog never
 * starts the worker or compiles the wasm.
 *
 * The THREADED artifact is offered in `bfi.init` until it once fails to start
 * (`bfi.threadsFailed`): the worker is then replaced by a single-threaded one — never two
 * wasm instances in one realm — and a probe, support read or turn the restart cut off is
 * asked again once.
 *
 * This file is the PAGE half (root entry, no wasm import); the worker half is
 * `bfiWorker.ts` (`/bfi` entry). A host provides the worker module — one line,
 * `runBfiWorker()` — through its own bundler.
 */

/** The slice of `DedicatedWorkerGlobalScope` the worker half uses. */
interface MessageEndpointLike {
    postMessage(message: unknown): void;
    addEventListener(type: 'message', listener: (event: {
        data: unknown;
    }) => void): void;
    removeEventListener(type: 'message', listener: (event: {
        data: unknown;
    }) => void): void;
}
/** The slice of a browser `Worker` the page half uses. */
interface WorkerLike {
    postMessage(message: unknown): void;
    addEventListener(type: 'message' | 'error' | 'messageerror', listener: (event: {
        data?: unknown;
        message?: string;
    }) => void): void;
    terminate(): void;
}
interface BfiWorkerEngineOptions {
    /** Start the worker (whose module calls `runBfiWorker`). Called on first real use. */
    create: () => WorkerLike;
    /** The wasm binary's URL, as the host's bundler emitted it (absolute). */
    wasmUrl: () => string | URL | Promise<string | URL>;
    /** The THREADED artifact the host serves (absolute URLs), if any. The worker loads it
     *  instead when cross-origin isolated with no WebGPU adapter (`loadBfiWeb`). */
    threads?: () => BfiThreadsSource | undefined | Promise<BfiThreadsSource | undefined>;
    /** The backends the worker SERVES (default both). The editor's webview passes
     *  `['webgpu']`: its CPU turns go to the extension host's worker. */
    backends?: readonly LocalBackend[];
    /** The support record of whoever serves the OTHER backends (the editor's host worker,
     *  read without its wasm): the picker's record is this worker's backends plus the
     *  peer's (`withPeerBackends`), so a model that fits only there is still offered. */
    peerSupport?: () => Promise<LocalDeviceSupport | undefined>;
    /** The worker reads models through this page's `store` instead of the origin's Cache
     *  Storage. */
    relayStore?: boolean;
    /** The page's view of the model store: whether the wasm is needed yet, and (with
     *  `relayStore`) what the worker reads. Absent: always ask the worker. */
    store?: Pick<HfModelStore, 'status'> & Partial<Pick<HfModelStore, 'open'>>;
    /** How long a probe or support read waits for the worker. A cold worker compiles
     *  ~3.7 MB of wasm first, so this is generous. */
    timeoutMs?: number;
    /** Idle teardown (default `ENGINE_WORKER_IDLE_MS`). */
    idleMs?: number;
}
/** A {@link BfiPageEngine} whose engine runs in a worker, plus its teardown. */
interface BfiWorkerEngine extends BfiPageEngine {
    dispose(): void;
}
/** The PAGE half: a `bfi` page engine whose engine runs in the worker. */
declare function createBfiWorkerEngine(options: BfiWorkerEngineOptions): BfiWorkerEngine;

export { servePageEngines as $, type AdvancedCapabilities as A, type BfiWorkerEngineOptions as B, type CompatibilityParts as C, PAGE_ENGINE_REQUEST_TYPES as D, ENGINE_WORKER_FATAL as E, type PageEngineClient as F, type PageEngineClientOptions as G, type HfModelStore as H, PageEngineError as I, type PageEnginePort as J, type KvState as K, type LocalCatalogModel as L, type PageEngineReply as M, type PageEngineRequest as N, type OptimizationFlag as O, type PageEngine as P, type QuantPlan as Q, type PageEngineServerIo as R, type QualityScorer as S, createBfiWorkerEngine as T, createEngineWorker as U, createPageEngineClient as V, type WorkerLike as W, isPageEngineReply as X, isPageEngineRequest as Y, isWasmTrap as Z, serveEngineWorker as _, type LocalBackend as a, BFI_THREADS_START_TIMEOUT_MS as a0, type BfiEngineOptions as a1, type BfiLoadOptions as a2, type BfiPageEngine as a3, BfiThreadsError as a4, type BfiThreadsSource as a5, type BfiWasmSource as a6, type BfiWebImporter as a7, type BfiWebModule as a8, type RunBfiWorkerOptions as a9, bfiSupportWithoutWasm as aa, createBfiEngine as ab, forgetBfiWeb as ac, hfResolveUrl as ad, isBfiThreadsError as ae, loadBfiWeb as af, runBfiWorker as ag, type LocalModelUnfit as b, type KvCacheRuntimeOptions as c, type KvCacheRuntime as d, type CompatibilityKey as e, type KvQuantization as f, type KvBackendKind as g, type BfiEngineInstance as h, type BfiEngineStatic as i, type BfiModelInfo as j, type BfiModule as k, type BfiWorkerEngine as l, type ChatCompletionChunk as m, type ChatCompletionsRequest as n, ENGINE_WORKER_IDLE_MS as o, ENGINE_WORKER_INVALIDATE as p, type EngineWorker as q, type EngineWorkerEndpoint as r, type EngineWorkerEvents as s, type EngineWorkerHandle as t, type EngineWorkerOptions as u, type KvCacheStats as v, type KvGenerateRequest as w, type KvGenerateResult as x, type KvStatePort as y, PAGE_ENGINE_REPLY_TYPES as z };
