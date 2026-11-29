/**
 * The runtime REGISTRY — every runtime a client on the user's machine can drive
 * directly, as data.
 *
 * Membership means "the CLIENT performs this call itself", not "the weights are on this
 * disk". Six entries are on-device engines (the native `bfi` engine over `bfi serve`, Ollama, FreeToken,
 * and three engines inside the page: our `bfi` compiled to WebAssembly over WebGPU,
 * WebLLM, and the browser's own built-in model): no account, no metering, available
 * offline, and the only ones local-first routing will try. `kimi-code` is Kimi's hosted API and belongs here anyway: its edge
 * refuses a hosted gateway before reading a credential, while the identical request
 * from the developer's own machine is the personal client the subscription is licensed
 * for. Same mechanism, different reason — hence `onDevice`.
 *
 * Kept as DATA so a host never branches on a runtime id: the picker, the probe, the
 * plan and the catalog binding all read the fields below.
 */
/**
 * The runtime ids and the kinds they fall into are DERIVED from the registry rows below
 * (`RUNTIME_DATA`), never restated: add a row and every id union follows. Hosts that need
 * "the engines that run on this device" or "the engines the server stamps" take
 * {@link OnDeviceRuntimeId} / {@link ServerStampedRuntimeId} instead of writing a literal union.
 */
type RuntimeRow = (typeof RUNTIME_DATA)[number];
type LocalRuntimeId = RuntimeRow['id'];
/** Runtimes whose inference runs on the user's own CPU/GPU (`onDevice: true`). */
type OnDeviceRuntimeId = Extract<RuntimeRow, {
    readonly onDevice: true;
}>['id'];
/** Runtimes reached INSIDE the page (`reach: 'page'`): no server, no URL, nothing to probe over HTTP. */
type PageRuntimeId = Extract<RuntimeRow, {
    readonly reach: 'page';
}>['id'];
/** Runtimes the server accepts as a client result's engine (`serverStamped: true`). */
type ServerStampedRuntimeId = Extract<RuntimeRow, {
    readonly serverStamped: true;
}>['id'];
/**
 * Where a runtime's calls go, and what (if anything) authenticates them. An on-device
 * engine normally leaves `token` unset; `bfi serve --api-key` and a signed-in Kimi
 * install carry one. Callers never branch on which — they pass the endpoint through.
 */
interface LocalEndpoint {
    /** Runtime root (unnormalized is fine — every consumer normalizes). */
    baseUrl: string;
    /** Bearer credential, when this runtime needs one. */
    token?: string;
    /**
     * A bearer that outlives no run — a fifteen-minute Kimi token — asked for afresh before
     * every request (`fetchLocal`), so a long run never sends one that expired mid-way.
     * `rejected` is the token the provider just answered 401 to: drop it and get another,
     * or null when there is none better.
     */
    credential?: (rejected?: string) => Promise<string | null>;
}
/** The endpoints a host resolved, per runtime. An absent runtime is simply not offered. */
type LocalEndpoints = Readonly<Partial<Record<LocalRuntimeId, LocalEndpoint>>>;
/**
 * How the registry decides whether a runtime's model may take a TOOL turn.
 *
 *  - `all`: the runtime grammar-constrains tool calls for every model it serves
 *    (`bfi-server` parses `tools` into decode constraints regardless of the model);
 *  - `probe`: the runtime reports it per model (Ollama's `POST /api/show` →
 *    `capabilities: ["completion", "tools", …]`);
 *  - `unknown`: nothing says — treated as NOT tool-capable. A model that silently
 *    ignores `tools` answers an agent turn with prose about calling a tool, which is a
 *    worse failure than not trying it.
 */
type LocalToolSupport = 'all' | 'probe' | 'unknown';
/**
 * How a runtime is REACHED.
 *
 *  - `http`: a server on this machine (or Kimi's API) answering the OpenAI routes. It has
 *    a URL a user may configure, and an HTTP prober asks it what it serves;
 *  - `page`: an engine INSIDE the page itself (our WebGPU `bfi`, WebLLM, Chrome's
 *    built-in model via the Prompt API). There is no server, no URL to configure and nothing to probe over HTTP — the
 *    host asks the page API directly and answers the chat route with an in-page shim
 *    (brain-embedded's `pageEnginesFetch`). Every HTTP prober, settings form and endpoint
 *    builder skips it by reading this field, never by comparing ids.
 *
 * A page runtime may also declare {@link LocalRuntime.fallbackReach} `host`: the SAME
 * engine run by the client host process itself, with no page (the editor's extension
 * host loads `bfi-web`'s wasm, CPU backend, in a worker thread).
 */
type LocalRuntimeReach = 'http' | 'page';
interface LocalRuntimeShape<Id extends string> {
    id: Id;
    /**
     * Automatic local-first preference, lowest first. Explicit model pins never consult it.
     * The engines we ship and size ourselves come first — WebLLM and our `bfi` on WebGPU,
     * then the native `bfi` engine (`bfi serve`) — then the browser's built-in model. A third-party server
     * the person runs (Ollama, FreeToken) is tried LAST: it is still a real local engine,
     * but only as good as the window it reports (`probe.ts` reads the one it SERVES) and
     * the tool-call dialect its model writes (`xmlToolCalls.ts` lifts the inline ones).
     */
    automaticRank: number;
    /** Brand token, deliberately NOT localized — "Ollama" is "Ollama" in every catalog. */
    label: string;
    /** The runtime serves ONE vendor-named model, so its probe row's `label` ("Gemini Nano
     *  (Chrome)") is also the runtime's display name — see `localModelLabel`. */
    labelFromProbe?: true;
    /** Inference runs on the user's own CPU/GPU: residency `local`, zero cost, offline, and
     *  eligible for local-first routing. */
    onDevice: boolean;
    /** Where the runtime listens out of the box, or undefined when the host must DISCOVER
     *  it (`bfi serve` announces its port in `bfi.json`; Kimi's endpoint is in its install's config). */
    defaultBaseUrl?: string;
    /** `probe` = ask its OpenAI `/v1/models` route; `declared` = the host already holds the
     *  catalog (Kimi's install config), so probing would be a needless round trip. */
    catalog: 'probe' | 'declared';
    tools: LocalToolSupport;
    /** How it is reached — see {@link LocalRuntimeReach}. */
    reach: LocalRuntimeReach;
    /** How a host may still serve it when its primary reach is unavailable — `host`: a
     *  page runtime whose engine the host can run itself (`bfi`, whose wasm has a CPU
     *  backend), so a pinned model keeps running locally with the page closed. */
    fallbackReach?: 'host';
    /** The `owned_by` this runtime stamps on its `/v1/models` rows, when distinctive.
     *  `bfi serve` starts at Ollama's port 11434 and walks upward when it is taken, so the
     *  Ollama URL can be answered by bfi; this is how a probe tells them apart. */
    ownedBy?: string;
    /** The gateway vendor (`direct/<vendor>/<model>`) whose models this runtime serves when
     *  the CLIENT must make the call — Kimi Code, whose edge refuses the gateway. A gateway
     *  ref on that vendor is dispatched from the user's machine (`clientPinOf`). */
    gatewayVendor?: string;
    /**
     * A HOSTED runtime's model ids (the part after `local/<runtime>/`) → the priced catalog id they bill as.
     * Data, not a string rewrite: the device's price book knows `moonshotai/kimi-k3`, never `kimi-code/k3`.
     * Required of every runtime that is not `onDevice` (a registry test holds that line); a hosted model
     * with no entry here is UNPRICED, which the spend cap and ledger report as unknown, never as free.
     */
    catalogAliases?: Readonly<Record<string, string>>;
    /** The provider chooses sampling per model, so a client sends no `temperature` —
     *  Kimi K3 accepts only `1` and 400s anything else. */
    providerSampling?: true;
    /** The workspace's connected-account provider whose short-lived credential this runtime
     *  is called with (`@builderforce/provider-connect/accounts`) — Kimi Code ↔ `kimi`. */
    accountProvider?: string;
    /** The server's whitelist of a client result's engine (`clientResult.provenance.engine`):
     *  a result served by this runtime is stamped with its own id. A runtime the server does not
     *  list (Ollama, FreeToken) is stamped with the host's own provenance instead. */
    serverStamped?: true;
}
type LocalRuntime = LocalRuntimeShape<LocalRuntimeId>;
/**
 * The non-routable roots the in-page engines' shim answers, one per page runtime.
 * `.local` never resolves to a real origin, so a request that somehow missed the shim
 * fails rather than leaving the page.
 */
declare const BROWSER_ENGINE_BASE_URL = "http://browser.local";
declare const BFI_ENGINE_BASE_URL = "http://bfi.local";
declare const WEBLLM_ENGINE_BASE_URL = "http://webllm.local";
/**
 * The registry rows, literally typed (`as const`) so {@link LocalRuntimeId} and the kind
 * unions above are read off them. `automaticRank`, not array position, owns automatic preference.
 */
declare const RUNTIME_DATA: readonly [{
    readonly id: "bfi-serve";
    readonly automaticRank: 30;
    readonly label: "Synapse";
    readonly onDevice: true;
    readonly catalog: "probe";
    readonly tools: "all";
    readonly reach: "http";
    readonly ownedBy: "bfi";
    readonly serverStamped: true;
}, {
    readonly id: "ollama";
    readonly automaticRank: 50;
    readonly label: "Ollama";
    readonly onDevice: true;
    readonly defaultBaseUrl: "http://127.0.0.1:11434";
    readonly catalog: "probe";
    readonly tools: "probe";
    readonly reach: "http";
}, {
    readonly id: "freetoken";
    readonly automaticRank: 60;
    readonly label: "FreeToken";
    readonly onDevice: true;
    readonly defaultBaseUrl: "http://127.0.0.1:1919";
    readonly catalog: "probe";
    readonly tools: "unknown";
    readonly reach: "http";
}, {
    readonly id: "bfi";
    readonly automaticRank: 20;
    readonly label: "Builderforce engine";
    readonly onDevice: true;
    readonly defaultBaseUrl: "http://bfi.local";
    readonly catalog: "declared";
    readonly tools: "all";
    readonly reach: "page";
    readonly fallbackReach: "host";
    readonly serverStamped: true;
}, {
    readonly id: "webllm";
    readonly automaticRank: 10;
    readonly label: "WebLLM";
    readonly onDevice: true;
    readonly defaultBaseUrl: "http://webllm.local";
    readonly catalog: "declared";
    readonly tools: "unknown";
    readonly reach: "page";
    readonly serverStamped: true;
}, {
    readonly id: "browser";
    readonly automaticRank: 40;
    readonly label: "Built-in model";
    readonly labelFromProbe: true;
    readonly onDevice: true;
    readonly defaultBaseUrl: "http://browser.local";
    readonly catalog: "declared";
    readonly tools: "unknown";
    readonly reach: "page";
    readonly serverStamped: true;
}, {
    readonly id: "kimi-code";
    readonly automaticRank: number;
    readonly label: "Kimi Code";
    readonly onDevice: false;
    readonly catalog: "declared";
    readonly tools: "all";
    readonly reach: "http";
    readonly gatewayVendor: "kimi-code";
    readonly catalogAliases: Readonly<Record<string, string>>;
    readonly providerSampling: true;
    readonly accountProvider: "kimi";
}];
/** Runtime metadata, in registry order. */
declare const LOCAL_RUNTIMES: readonly LocalRuntime[];
/** The runtimes reached over HTTP — what a prober, a settings form or an endpoint
 *  builder iterates. */
declare const HTTP_LOCAL_RUNTIMES: readonly LocalRuntime[];
declare const LOCAL_RUNTIME_IDS: readonly LocalRuntimeId[];
declare function isLocalRuntimeId(value: unknown): value is LocalRuntimeId;
/** The runtimes that run inference on this device — read off the registry's `onDevice` flag. */
declare const ON_DEVICE_RUNTIME_IDS: readonly OnDeviceRuntimeId[];
/** The runtimes the server accepts as a client result's engine — read off `serverStamped`. */
declare const SERVER_STAMPED_RUNTIME_IDS: readonly ServerStampedRuntimeId[];
declare function isOnDeviceRuntimeId(value: unknown): value is OnDeviceRuntimeId;
declare function isServerStampedRuntimeId(value: unknown): value is ServerStampedRuntimeId;
/**
 * Retired spellings of a runtime id, still read from data written before the rename (saved model refs,
 * settings, telemetry from older clients). `synapse` was the `bfi serve` engine's id; the label stays "Synapse".
 * INF-G019 drops this table one release after the rename.
 */
declare const LEGACY_RUNTIME_IDS: Readonly<Record<string, LocalRuntimeId>>;
/**
 * THE one reader of a runtime id arriving from outside (a ref segment, a setting, a telemetry field): a
 * current id passes through, a retired spelling maps to its current id, anything else is undefined.
 */
declare function normalizeLocalRuntimeId(id: string): LocalRuntimeId | undefined;
/** The registry entry for an id. Total over {@link LocalRuntimeId}. */
declare function localRuntime(id: LocalRuntimeId): LocalRuntime;
/** The page runtimes a host process can serve itself when no page is open. */
declare const HOST_FALLBACK_RUNTIMES: readonly LocalRuntime[];

/**
 * Callback-to-async-iterable queue — THE one adapter between a producer that reports
 * values through callbacks (wllama's `onNewToken`, `BfiEngine.chat`'s chunk callback)
 * while one promise runs, and a consumer that wants an `AsyncIterable<T>`.
 *
 * Generic over the item; knows nothing of tokens, chunks or engines. A producer calls
 * `push` per value, then `end` (clean finish) or `fail` (it errored); the consumer
 * drains whatever was queued, then finishes or throws. A consumer that stops early
 * (a `break`, a cancelled body) runs `onClose`, which is where the producer is aborted.
 * There is no back-pressure: engines generate at their own pace and the queue is
 * bounded by the turn.
 */
interface PushStream<T> {
    push(value: T): void;
    /** No more values; the iterator drains the queue then finishes. */
    end(): void;
    /** The producer failed; the iterator drains the queue then throws. */
    fail(error: unknown): void;
    /** Single-consumer iterable. `onClose` runs if the consumer stops early. */
    iterate(onClose?: () => void): AsyncIterable<T>;
}
declare function createPushStream<T>(): PushStream<T>;

/**
 * The ONE model-weight store PORT — where downloaded weights live, whichever browser
 * (or host) mechanism holds them. Adapters: IndexedDB (`idbModelStore.ts`), Cache Storage
 * (`cacheStorageModelStore.ts`), memory (`memoryModelStore.ts`). The editor host's file
 * cache is a fourth, implemented where Node's `fs` is allowed, and satisfies the
 * catalog-keyed {@link HfModelStore} view (`hfModelStore.ts`) directly.
 *
 * A store is keyed by an opaque string (a model id, a resolve URL, a path); the catalog's
 * `ref` grammar is a layer above it (`createHfModelStore`).
 *
 * Buffer ownership contract (every implementation): `put` must not retain the caller's
 * `bytes` buffer (IndexedDB structured-clones it; the memory store copies it), and `get`
 * returns a buffer the caller owns and may transfer.
 */
interface ModelStoreEntry {
    /** The key the entry is stored under, e.g. `builderforce/tiny-instruct-q4`. */
    id: string;
    /** Absent on legacy entries stored as raw bytes. */
    quantization?: string;
    /** Absent on legacy entries stored as raw bytes. */
    paramsB?: number;
    bytes: ArrayBuffer;
    /** Byte length of `bytes`, recorded at put time for bookkeeping. */
    size: number;
    /** When the entry was written, epoch ms (0 for legacy raw-bytes entries). */
    storedAt: number;
}
/** What a caller supplies to `put`: the entry minus what the store stamps. */
type ModelStoreInput = Omit<ModelStoreEntry, 'id' | 'storedAt'>;
/** A stored model as a byte stream plus its size — what an engine's `load` takes, never held whole. */
interface ModelStoreStream {
    stream: ReadableStream<Uint8Array>;
    bytes: number;
}
interface ModelStore {
    get(key: string): Promise<ModelStoreEntry | undefined>;
    put(key: string, entry: ModelStoreInput): Promise<void>;
    /**
     * Store a body as it arrives. All-or-nothing: a stream that errors leaves nothing under
     * `key`. `size` is the declared byte length (recorded for `size`/`open`); an adapter that
     * can only store whole buffers collects the stream first.
     */
    putStream(key: string, body: ReadableStream<Uint8Array>, meta?: {
        size?: number;
    }): Promise<void>;
    /** The stored model as a stream, or undefined when absent. */
    open(key: string): Promise<ModelStoreStream | undefined>;
    has(key: string): Promise<boolean>;
    /** Stored byte length without reading the bytes, or undefined when absent. */
    size(key: string): Promise<number | undefined>;
    delete(key: string): Promise<void>;
    /** Keys currently held, for capacity management and diagnostics. */
    keys(): Promise<string[]>;
}
/** Where a store admits a failure it chose not to throw (a lookup that read as a miss, a refused persist). */
type ModelStoreStage = 'cache_lookup' | 'persist';
type ModelStoreFailureSink = (stage: ModelStoreStage, error: unknown) => void;

/**
 * The IndexedDB {@link ModelStore}: weights provisioned once are available offline for
 * every later session. Keys are model ids; entries carry the bytes plus a small metadata
 * record (or, with `valueFormat: 'raw'`, just the bytes — see
 * {@link IdbModelStoreOptions.valueFormat}). Same defensive posture as the rest of the
 * runtime: if IndexedDB is unavailable the store is a no-op and provisioning simply
 * re-downloads.
 */

/**
 * Pass an explicit `indexedDB` in tests (the `fake-indexeddb` package); in the browser it
 * defaults to the global.
 *
 * `dbName` / `storeName` / `dbVersion` let a host adopt an existing weights database
 * (e.g. Builderforce Studio's `builderforce-studio-weights` / `weights` / v1, whose values
 * are raw ArrayBuffers keyed by path) without migrating it.
 */
interface IdbModelStoreOptions {
    indexedDB?: IDBFactory;
    /** Default `bfwc-inference-models`. */
    dbName?: string;
    /** Default `models`. */
    storeName?: string;
    /** Default 1. The upgrade only creates the store when it is missing. */
    dbVersion?: number;
    /**
     * How `put` stores a value. Default `'entry'`.
     * - `'entry'`: a `ModelStoreEntry` object (bytes + metadata).
     * - `'raw'`: the `ArrayBuffer` itself, with no wrapper — byte-identical to Builderforce
     *   Studio's legacy weights format, so older builds on the same origin keep reading what
     *   this store writes. `quantization` / `paramsB` are NOT persisted in raw mode; `get`
     *   returns `{ id, bytes, size, storedAt: 0 }`.
     *
     * `get` reads both shapes in either mode.
     */
    valueFormat?: ModelStoreValueFormat;
}
type ModelStoreValueFormat = 'entry' | 'raw';
declare function createIdbModelStore(options?: IdbModelStoreOptions): ModelStore;

/**
 * The in-memory {@link ModelStore} — for tests and non-persistent fallbacks. Copies on put
 * and get (see the port's buffer ownership contract).
 */

declare function createMemoryModelStore(): ModelStore;

/**
 * The Cache Storage {@link ModelStore}. Weights land in a named bucket under their key
 * (the catalog's resolve URL), so they survive reloads, are evictable by the browser like
 * any site data, and stream back out without ever being held in memory whole.
 *
 * Cache Storage `put` is all-or-nothing: a body that errors mid-way leaves nothing behind.
 * Lookups only look — no bucket is created to answer `has`, `size`, `open` or `get`.
 */

/** The Cache Storage bucket the page engines' own downloads live in. */
declare const LOCAL_MODEL_CACHE = "builderforce-local-models";
interface CacheStorageModelStoreOptions {
    caches?: CacheStorage;
    /** The bucket to hold the weights. Default {@link LOCAL_MODEL_CACHE}. */
    bucket?: string;
}
declare function createCacheStorageModelStore(options?: CacheStorageModelStoreOptions): ModelStore;

/**
 * The ONE IndexedDB open/run helper for single-store databases (the IndexedDB model
 * store, and any host persistence that wants the same posture). Defensive posture: when
 * IndexedDB is missing, fails to open, or is blocked, `openIdbStore` resolves
 * `undefined` and the caller degrades to a no-op store.
 *
 * Every request settles on its TRANSACTION, not the request: a write is only
 * durable once `tx.oncomplete` fires, and an abort after `req.onsuccess`
 * (quota, a constraint, a crash in a later request) must reject, not report
 * success. Reads run in 'readonly' transactions so they never serialize behind
 * writers.
 */
interface IdbStoreConfig {
    dbName: string;
    storeName: string;
    /** Requested schema version. An existing database at a higher version is opened as-is. */
    version: number;
}
interface IdbStore {
    /** Run one request in its own transaction; resolves with its result once the transaction commits. */
    run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T>;
    /** Close the connection (tests, teardown). */
    close(): void;
}
/**
 * Open `config.dbName` and make sure `config.storeName` exists. A database that
 * already exists at (or above) the requested version without the store is
 * reopened one version up so the store can be added; nothing existing is
 * dropped or migrated.
 */
declare function openIdbStore(factory: IDBFactory | undefined, config: IdbStoreConfig, onClosed?: () => void): Promise<IdbStore | undefined>;
/**
 * A lazily opened, memoised store for one database — what every IndexedDB-backed
 * cache uses. Only a SUCCESSFUL open is memoised: a missing/blocked/failed open
 * yields `undefined` for that call and is retried on the next one, so one
 * transient block cannot turn the cache into a permanent no-op. When the
 * connection closes (versionchange, browser close, `close()`), the memo is
 * dropped and the next call reopens.
 */
declare function lazyIdbStore(factory: IDBFactory | undefined, config: IdbStoreConfig): () => Promise<IdbStore | undefined>;
/** One request's result (for hand-built transactions; a write is durable only once its transaction is `done`). */
declare function request<T>(req: IDBRequest<T>): Promise<T>;
/** Resolves when `tx` commits; rejects when it errors or aborts. */
declare function done(tx: IDBTransaction): Promise<void>;

/**
 * The ONE download pipeline into a {@link ModelStore}: fetch a published file, count its
 * bytes through to a 0..1 progress, hand the body to the store, and verify the count.
 * A failed or cancelled download leaves nothing behind (the store's `putStream` is
 * all-or-nothing; a short body is deleted).
 *
 * Downloads happen only when a picker asks (PRD 34 §3.4) — never from a chat turn. The
 * fetch carries no credentials: the files are public, and a credential-free cross-origin
 * request is also what a `COEP: credentialless` page may make. `fetch` is injected.
 */

type ModelFetch = (input: string, init: RequestInit) => Promise<Response>;
/** What to fetch, and the size to expect when the response states none. */
interface ModelDownloadSource {
    url: string;
    bytes: number;
}
interface ModelDownloadOptions {
    fetch?: ModelFetch;
    onProgress?: (fraction: number) => void;
    signal?: AbortSignal;
    /** Told when durable storage is refused: the download goes on, but an evicted model is the likeliest consequence. */
    onFailure?: ModelStoreFailureSink;
}
declare function downloadModel(store: ModelStore, key: string, source: ModelDownloadSource, options?: ModelDownloadOptions): Promise<void>;

/**
 * The catalog-keyed VIEW of a {@link ModelStore} for models published as ONE Hugging Face
 * file (the `hf-file` source — the Bonsai GGUFs the `bfi` engine loads): a picker speaks
 * `ref`s, the store speaks keys, and this maps one to the other (the key is the resolve
 * URL). {@link HfModelStore} is the shape every host's store satisfies — the editor's file
 * cache implements it directly over Node's `fs`.
 */

/** Where a published file is fetched from (Hugging Face redirects to its CDN). */
declare function hfResolveUrl(repo: string, file: string): string;
type HfFetch = ModelFetch;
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
interface HfModelStoreOptions {
    /** The store holding the weights. Default: Cache Storage over `caches`. */
    store?: ModelStore;
    /** Used only when no `store` is given. */
    caches?: CacheStorage;
    fetch?: HfFetch;
    /** Told of a lookup that read as a miss and of a refused durable-storage request. */
    onFailure?: ModelStoreFailureSink;
}
declare function createHfModelStore(options?: HfModelStoreOptions): HfModelStore;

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
/** One file-backed catalog row: the id the picker and the router share, plus its format. */
interface LocalModelEntry {
    id: string;
    format: LocalModelFormat;
    file: string;
}
/** gguf stays on bfi; onnx goes to the ONNX engine. One map, both formats. */
declare const ENGINE_BY_FORMAT: Record<LocalModelFormat, 'bfi' | 'onnx'>;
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
/** The engine a catalog row runs on. GGUF stays on bfi. ONNX does not. */
declare function localEngineFor(row: {
    format?: LocalModelFormat;
    runtime: string;
}): 'bfi' | 'onnx' | string;
/**
 * MK-49-ONNX: the ONNX Bonsai rows, held OUT of {@link LOCAL_MODEL_CATALOG} until the ONNX engine
 * is a registered page runtime. No runtime in `LOCAL_RUNTIMES` loads an ONNX graph today — WebLLM
 * serves only its MLC prebuilts and `bfi` only GGUF — so offering these to the picker would hand
 * a download no engine can run. The routing work (`localEngineFor`) reads them from here.
 */
declare const ONNX_BONSAI_CATALOG: readonly LocalCatalogModel[];
/** Every model a page engine offers, smallest-first within each engine. */
declare const LOCAL_MODEL_CATALOG: readonly LocalCatalogModel[];
/**
 * May this row take a CHAT turn? Embedding builds feed the on-device embedder, never the
 * composer; vision-only builds wait until chat carries image input (PRD 34 §4). Both stay
 * in the catalog as data — `localCatalogModel` still finds them.
 */
declare function isLocalChatModel(row: Pick<LocalCatalogModel, 'uses'>): boolean;
/** The catalog row for a ref, or undefined. */
declare function localCatalogModel(ref: string): LocalCatalogModel | undefined;
/** The CHAT rows one engine offers — what its probe may serve a turn from. */
declare function localCatalogFor(runtime: LocalRuntimeId): LocalCatalogModel[];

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
 * WebGPU reports no VRAM figure, only the largest single allocation (`maxBufferSize`).
 * A model whose stated GPU memory need exceeds this many such buffers is clearly beyond
 * the adapter; anything under it is left to the engine (advisory, never a false refusal).
 */
declare const VRAM_PER_MAX_BUFFER = 8;
/** The slice of `navigator` the mobile test reads (a window's or a worker's). */
interface DeviceNavigatorLike {
    userAgent?: string;
    maxTouchPoints?: number;
    userAgentData?: {
        mobile?: boolean;
    };
}
/**
 * The RAM assumed where nobody reports it (no `navigator.deviceMemory`: Safari, Firefox):
 * Rust's conservative `ASSUMED_DEVICE_MEMORY_BYTES` on a phone or tablet, so it is never
 * offered a model it cannot hold, and `ASSUMED_DESKTOP_MEMORY_BYTES` on a desktop (or a
 * host with no navigator) — whose half is wasm32's 4 GiB cap. Both are generated
 * constants (`bfiLimits.generated.ts`).
 */
declare function assumedDeviceMemoryBytes(nav?: DeviceNavigatorLike | undefined): number;
/**
 * The memory the CPU backend may plan to use on a device with `deviceMemoryBytes` of RAM:
 * wasm32's cap, or the device's share when smaller — an unreported RAM reads as
 * {@link assumedDeviceMemoryBytes} (a phone's conservative size, a desktop's 8 GiB).
 * Rust's `kv_plan::cpu_memory_ceiling`, over the same generated constants.
 */
declare function cpuMemoryCeiling(deviceMemoryBytes?: number): number;
/** Whether a model's memory need fits what the device reports. */
type DeviceMemoryFit = {
    fits: true;
} | {
    fits: false;
    availableBytes: number;
    requiredBytes: number;
};
/**
 * THE "does this model fit in device memory" comparison for a host that holds its own
 * figures (Studio's ONNX engines state a `minVramMb` per model; the catalog states
 * `requires.*`). An unreported device (`null` / `undefined`) is NOT refused: attempting and
 * surfacing a real error beats blocking on an unknown. Each host words its own message from
 * the returned figures; the comparison itself lives only here.
 */
declare function deviceMemoryFit(availableBytes: number | null | undefined, requiredBytes: number): DeviceMemoryFit;
declare function localModelFit(model: Pick<LocalCatalogModel, 'requires'> & Partial<Pick<LocalCatalogModel, 'bytes'>>, support: LocalDeviceSupport): LocalModelFit;

/**
 * What the runtimes on this machine serve RIGHT NOW, and what each model can do.
 *
 * A runtime that is not running is the NORMAL case — a developer with only Ollama still
 * opens the picker — so every failure (refused, wedged, non-OK, malformed) reads as "no
 * models" and the probe never throws. A short timeout keeps a wrong-port endpoint from
 * stalling the caller: this is localhost, where a healthy answer is immediate.
 *
 * `fetch` is injected, never the global: the same probe runs in the editor's Node host,
 * a web page and an MV3 service worker, and a test pins it without patching globals.
 */

/** The `fetch` shape the package needs — satisfied by the global in every host. */
type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;
/** One model a runtime serves. */
interface LocalModel {
    /** The full `local/<runtime>/<model>` ref. */
    ref: string;
    /** The runtime serving it (named `provider` because every stored ref and picker row
     *  already says so). */
    provider: LocalRuntimeId;
    /** The bare id the runtime itself knows, e.g. `qwen3:8b`. */
    model: string;
    /** The runtime's own human label, when it publishes one (Kimi declares "K2.7 Coding");
     *  a picker falls back to the id. */
    label?: string;
    /** May take a TOOL turn. Absent/false = no — see `LocalToolSupport`: unknown is never
     *  read as capable. */
    tools?: boolean;
    /** Context window in tokens, when the runtime reports one. Absent = unknown. */
    contextTokens?: number;
    /**
     * Readiness of a model the runtime can see but not serve yet — `downloadable` (present
     * but not fetched) or `downloading` (a fetch is in flight). Absent/`ready` = servable
     * now. Routing only ever serves `ready` rows; the others exist so a picker can offer an
     * opt-in Download (PRD 42 · Part A2). Only the `browser` built-in runtime reports these.
     */
    state?: 'ready' | 'downloadable' | 'downloading';
}
/**
 * May this row take a turn NOW? Absent `state` = a runtime that has no notion of one
 * (every HTTP runtime) = servable; otherwise only `ready`. THE filter every consumer of a
 * probe's `models` applies before routing, counting or shadowing by id.
 */
declare function isServableLocalModel(m: Pick<LocalModel, 'state'>): boolean;
/** The runtime's display name for a probed row: for a runtime that serves one
 *  vendor-named model (`labelFromProbe`) the row's own label ("Gemini Nano (Chrome)"),
 *  else the registry's brand label. A multi-model runtime's row label is a MODEL name and
 *  is never used as the runtime's. */
declare function localModelLabel(row: Pick<LocalModel, 'label'> | undefined, runtimeId: LocalRuntimeId): string;
/** One runtime's answer. */
interface LocalRuntimeProbe {
    provider: LocalRuntimeId;
    endpoint: LocalEndpoint;
    /** Its catalog route answered OK. False = not running / wrong port / refused. */
    reachable: boolean;
    models: LocalModel[];
}
interface LocalProbeOptions {
    /** Per-request timeout. Default {@link DEFAULT_PROBE_TIMEOUT_MS}. */
    timeoutMs?: number;
    /**
     * Also learn per-model capabilities (one extra localhost call per model on a runtime
     * whose tool support is `probe`). A picker listing rows does not need it; a router
     * deciding whether a model may take a tool turn does.
     */
    capabilities?: boolean;
}
declare const DEFAULT_PROBE_TIMEOUT_MS = 2000;
/** One model Ollama holds resident (`GET /api/ps` row). */
interface OllamaLoadedModel {
    /** The ids it answers to (`name`, then `model`), first = the one to request it by. */
    ids: string[];
    /** The weights' digest, when reported — a re-pull under the same name changes it. */
    digest?: string;
    /** The window it was loaded with, when reported. */
    contextLength?: number;
}
/**
 * The models Ollama holds resident right now (`GET /api/ps`) — the ONE reader of that
 * route. Empty when none is loaded or the runtime is not answering. Never loads a model.
 */
declare function ollamaLoadedModels(fetchImpl: FetchLike, endpoint: LocalEndpoint, timeoutMs?: number): Promise<OllamaLoadedModel[]>;
/**
 * The model Ollama has RESIDENT right now (`GET /api/ps`), or undefined when none is
 * loaded or the runtime is not answering — what the tier-3 logprob port's `warm()` reads
 * (`residentModelTracker`). Asking never loads a model.
 */
declare function ollamaResidentModel(fetchImpl: FetchLike, endpoint: LocalEndpoint, timeoutMs?: number): Promise<string | undefined>;
/**
 * Probe every PROBED runtime that has an endpoint, concurrently (localhost round trips
 * must not queue behind one another). A runtime with a blank or absent endpoint is not
 * contacted at all; a `declared` runtime (Kimi) is the host's to list, and a `page`
 * runtime (the browser's built-in model) has no HTTP surface to ask. Never throws.
 *
 * One de-duplication: a model whose `owned_by` names ANOTHER configured runtime is that
 * runtime's, not this one's — `bfi serve` on the Ollama port must not list each `bfi`
 * model twice (once as `local/ollama/…`, once as `local/bfi-serve/…`; saved `local/synapse/…` refs still resolve). When the owner is
 * not configured the row stays where it was found, so it remains servable.
 */
declare function probeLocalRuntimes(fetchImpl: FetchLike, endpoints: LocalEndpoints, options?: LocalProbeOptions): Promise<LocalRuntimeProbe[]>;
/**
 * A memoizing prober — the shape a per-turn router wants. Probing on every turn would
 * add a localhost round trip (plus a capability card per model) to each one, and the
 * answer changes only when the user starts, stops or pulls something. Concurrent callers
 * share one in-flight probe; `fresh` forces a re-probe (a picker being opened).
 */
interface LocalRuntimeProber {
    probe(endpoints: LocalEndpoints, options?: {
        fresh?: boolean;
    }): Promise<LocalRuntimeProbe[]>;
    invalidate(): void;
}
declare function createLocalRuntimeProber(fetchImpl: FetchLike, config?: LocalProbeOptions & {
    ttlMs?: number;
    now?: () => number;
}): LocalRuntimeProber;

/**
 * The contract of THE local model store — the ONE API a picker drives for every on-device
 * model, whichever engine and whichever cache holds it. The implementation is
 * `localModelStore.ts`; hosts bind the backends it is handed.
 */

type LocalModelState = 'absent' | 'downloading' | 'ready' | 'unsupported';
type LocalModelRow = LocalCatalogModel & {
    state: LocalModelState;
    /** Where it runs on this device (the fit's choice), when it can: `webgpu` or the
     *  engine's `cpu`. The picker labels `bfi` rows by it. */
    backend?: LocalBackend;
    /** 0..1 while `downloading`. */
    progress?: number;
    /** Why it is `unsupported`: a fit code, or `engine_unavailable` when this host does not
     *  carry the engine. */
    reason?: LocalModelUnfit | 'engine_unavailable';
    /** An `unsupported` row whose bytes are still cached here — listed, and removable. */
    downloaded?: boolean;
};
interface LocalModelStore {
    listLocalModels(): Promise<LocalModelRow[]>;
    /** Start (or join) a download. Rejects with the failure; the row returns to `absent`. */
    download(ref: string, onProgress?: (fraction: number) => void, signal?: AbortSignal): Promise<void>;
    remove(ref: string): Promise<void>;
    /** Notified on every state or progress change; returns the unsubscribe. */
    subscribe(listener: () => void): () => void;
}
/**
 * A backend that holds models by the engine's OWN id (WebLLM's cache: the engine library
 * owns the bytes, so the store only asks it). The library-specific implementation stays
 * with the host that carries the library.
 */
interface EngineModelCache {
    has(modelId: string): Promise<boolean>;
    /** Fetch the weights into the engine's cache (by loading the model), reporting 0..1. */
    download(modelId: string, onProgress?: (fraction: number) => void, signal?: AbortSignal): Promise<void>;
    remove(modelId: string): Promise<void>;
}
/** The browser's built-in model as a picker row, in the browser prober's state. */
interface BuiltInModelEntry {
    row: LocalCatalogModel;
    state: NonNullable<LocalModel['state']>;
}
interface BuiltInModelsPort {
    /** This browser's built-in model row with its state, or null when it has none. */
    entry(): Promise<BuiltInModelEntry | null>;
    /** Download it (inside a user activation). Rejects on refusal or abort. */
    download(onProgress: (fraction: number) => void, signal?: AbortSignal): Promise<void>;
}
interface LocalModelStoreOptions {
    /** The `hf-file` backend (Bonsai on `bfi`). */
    hf?: HfModelStore;
    /** The WebLLM backend (an engine-owned cache). */
    webllm?: EngineModelCache;
    /** Each engine's device support — a runtime absent here is `engine_unavailable`. Never
     *  rejects: a failure reads as an unsupported record carrying its reason. */
    support: Partial<Record<LocalRuntimeId, () => Promise<LocalDeviceSupport>>>;
    /** Engines whose probes a download or removal invalidates. */
    engines?: readonly {
        invalidate(): void;
    }[];
    catalog?: readonly LocalCatalogModel[];
    /** The browser's own model (PRD 42 · A2): listed beside the catalog from the browser
     *  prober's `state`, downloaded through this same store. Absent = this host has none. */
    builtIn?: BuiltInModelsPort;
    /** Told of a cache lookup that read as "not there" — a catch reports, never just skips. */
    onFailure?: (runtime: LocalRuntimeId, stage: 'cache_lookup', error: unknown) => void;
}

/**
 * THE local model store — the ONE API the picker drives for every on-device model a page
 * engine can run, whichever engine and whichever cache holds it.
 *
 * Each catalog row's `source` picks the backend: an `hf-file` model streams into our own
 * store (`createHfModelStore`); a `webllm` model goes through the engine library's own
 * cache APIs (an {@link EngineModelCache} the host that carries the library supplies). The
 * picker never sees the difference: it lists rows with a state (`absent`, `downloading`,
 * `ready`, `unsupported`), starts and cancels downloads, removes models and subscribes to
 * changes. A finished download or a removal invalidates the engines' memoized probes, so
 * the very next turn can be served by the new model.
 *
 * Downloads start only here (PRD 34 §3.4) — a chat turn never downloads.
 */

declare function createLocalModelStore(options: LocalModelStoreOptions): LocalModelStore;

/**
 * A {@link LocalModelStore} that reaches the real one only when first used — the picker's
 * port in a host whose engines must stay off first paint (the web composer imports them
 * lazily; the editor's webview builds them on first use). `store` is asked per call and
 * memoized by the host; `subscribe` attaches once it resolves, and an unsubscribe that
 * lands first wins, so a listener is never left attached.
 */

declare function deferredLocalModelStore(store: () => LocalModelStore | Promise<LocalModelStore>): LocalModelStore;

/**
 * The `local/<runtime>/<model>` ref grammar — THE one spelling of "a model this machine
 * serves directly", wherever the ref is stored (settings, session state, a trace).
 *
 * Mirrors the gateway's `direct/<vendor>/<model>` grammar so a pinned ref is
 * self-describing, and so it can never be confused for a gateway catalog id — which
 * matters because a local ref must NOT be entitlement-checked against a tenant's plan
 * (it spends nothing).
 */

declare const LOCAL_MODEL_PREFIX = "local/";
/** Compose the ref for a model on a local runtime. */
declare function formatLocalModelRef(runtime: LocalRuntimeId, model: string): string;
/**
 * Split `local/<runtime>/<model>` back apart, or null when `ref` is not a local ref
 * (a gateway catalog id, an Evermind pin, or undefined).
 *
 * Splits on the first two separators ONLY: an Ollama id legitimately contains both `:`
 * and `/` (`qwen3:8b`, `hf.co/user/repo:q4`), so the model segment is whatever remains
 * after the runtime — never re-split.
 */
declare function parseLocalModelRef(ref: string | undefined): {
    provider: LocalRuntimeId;
    model: string;
} | null;
/**
 * `ref` with its runtime segment in the current spelling (`local/synapse/x` → `local/bfi-serve/x`), or `ref`
 * unchanged when it is not a local ref. Every comparison of a STORED ref against a probed one goes through this.
 */
declare function canonicalLocalModelRef(ref: string): string;
declare function canonicalLocalModelRef(ref: string | undefined): string | undefined;
/**
 * Where a ref runs when a client on the user's machine must make the call: a `local/…`
 * ref, or a gateway `direct/<vendor>/<model>` ref whose vendor a runtime serves
 * (registry `gatewayVendor`). The picker lists a connected Kimi account's models under
 * the gateway spelling (`direct/kimi-code/k3`), and the gateway cannot reach Kimi — so
 * every client resolves a pin through this, never through {@link parseLocalModelRef}
 * alone, or that pick goes to a Worker that answers `local_egress_required`.
 */
declare function clientPinOf(ref: string | undefined): {
    provider: LocalRuntimeId;
    model: string;
} | null;
/** Whether a ref names a locally-served model (so it must bypass gateway entitlement). */
declare function isLocalModelRef(ref: string | undefined): boolean;
/**
 * Whether a ref names a model served ON THIS DEVICE — read from the runtime registry's
 * `onDevice`, never a per-runtime branch: a hosted runtime dispatched from here (Kimi
 * Code) is local in grammar but leaves the device.
 */
declare function runsOnDevice(ref: string | undefined): boolean;
/**
 * The `target` a local-first attempt summary carries when the gateway served and named no model
 * (`localFirstTransport` passes the cloud leg no model). It is a placeholder for "the cloud", never a
 * model id: nothing may price, route or name a call by it.
 */
declare const GATEWAY_ATTEMPT_TARGET = "gateway";
/** What a completion reports of how it was served: the local-first attempts and the model that answered. */
interface ServedResult {
    resolvedModel?: string | undefined;
    localFirst?: ReadonlyArray<{
        target: string;
        outcome: string;
    }> | undefined;
}
/** Who answered a completion: whether it ran on this device, and the model that answered. */
interface ServedIdentity {
    /** The completion ran ON THIS DEVICE — and so cost nothing. */
    onDevice: boolean;
    /** The model that answered, for pricing, routing and the ledger; undefined when the result names none. */
    name: string | undefined;
}
/**
 * THE one reading of who answered a completion. The SERVED attempt decides when there is one (a gateway
 * attempt included — it says the cloud answered); with no attempt the stream's `resolvedModel` does.
 *   - A served LOCAL attempt names the model by its target; whether it runs on the device is the
 *     registry's `onDevice` ({@link runsOnDevice}), so a hosted local-grammar runtime (Kimi Code) is not.
 *   - A served cloud attempt carries only the placeholder {@link GATEWAY_ATTEMPT_TARGET}, so the model
 *     comes from `resolvedModel` — else from the attempt's own target when that is a real model id, else
 *     it is unnamed (and never on the device).
 * The model ASKED FOR (`requested`) is never an answer — a picked local model can fall back to the cloud without
 * a word, so it never decides `onDevice` — and it stands in for the NAME only when the result says nothing of
 * how the call was served: no served attempt AND no resolved model. Once an attempt served, an unnamed answer
 * (a gateway placeholder with nothing resolved) stays unnamed: the request must not name a call the cloud answered.
 */
declare function servedIdentity(result: ServedResult, requested?: string): ServedIdentity;
/** Whether the completion was answered on this device (see {@link servedIdentity}). */
declare function servedOnDevice(result: ServedResult): boolean;
/** The model that answered (see {@link servedIdentity}). */
declare function servedRef(result: ServedResult): string | undefined;
/**
 * The gateway's `direct/<vendor>/<model>` spelling of a HOSTED runtime's ref — from either spelling
 * (`local/kimi-code/k3` or `direct/kimi-code/k3`, both resolved by {@link clientPinOf}) — or undefined for
 * any other ref. That is the person's own account at a hosted runtime: capped and booked like a direct
 * (BYO) call, never as the device's free work.
 */
declare function hostedDirectRef(ref: string | undefined): string | undefined;
/**
 * The catalog id a HOSTED runtime's model is priced under (`local/kimi-code/k3` and `direct/kimi-code/k3`
 * both → `moonshotai/kimi-k3`), from the registry's alias DATA through {@link clientPinOf}. Undefined for
 * any other ref and for a hosted model the registry does not know: that call is unpriced — unknown — and
 * must be reported so, not valued at zero.
 */
declare function hostedCatalogId(ref: string | undefined): string | undefined;
/**
 * The id a call is PRICED under: a hosted runtime's registry catalog alias, else its direct spelling (a live
 * gateway book may know it), else the ref itself. The ONE place that decision is made — the cost and the
 * ledger's valuation both use it.
 */
declare function pricedId(ref: string): string;

/**
 * URL composition for a local runtime's OpenAI-compatible surface, and the fence that
 * says which URLs a host may proxy to.
 *
 * Every runtime in the registry speaks the OpenAI wire format (`/v1/models`,
 * `/v1/chat/completions`), which is what lets the SHARED brain-embedded streamer drive
 * them unchanged — the whole adaptation is a URL rewrite plus the endpoint's own token.
 */

/**
 * Normalize a configured base to the runtime's ROOT, tolerating the two forms a user is
 * likely to paste: the bare origin (`http://127.0.0.1:1919`) and the OpenAI-compatible
 * base most docs show (`http://127.0.0.1:1919/v1`). Both land on the same root, because
 * every path built here appends `/v1` itself. Trailing slashes are stripped.
 *
 * Deliberately mirrors `normalizeOllamaBaseUrl` in the cloud vendor module: a tenant who
 * saved the `.../v1` form there gets the same forgiveness here.
 */
declare function normalizeLocalBaseUrl(raw: string): string;
/** The OpenAI-compatible chat endpoint for a runtime root. */
declare function localChatCompletionsUrl(baseUrl: string): string;
/** The OpenAI-compatible catalog endpoint for a runtime root. */
declare function localModelsUrl(baseUrl: string): string;
/**
 * The gateway path the shared `streamChatCompletion` builds, and the local path it must
 * become. The streamer hard-codes `POST {baseUrl}/llm/v1/chat/completions` — right for
 * the gateway, wrong for a runtime serving the plain OpenAI route. Rather than fork the
 * streamer (a second client to keep in step forever), a local transport rewrites the one
 * path it will ever be handed. Exported so a host's tests can pin the rewrite against
 * the constant the streamer actually uses.
 */
declare const GATEWAY_COMPLETIONS_PATH = "/llm/v1/chat/completions";
declare const LOCAL_COMPLETIONS_PATH = "/v1/chat/completions";
/** Rewrite the gateway completions URL onto the runtime's OpenAI route. Any other URL
 *  passes through untouched, so a future streamer call to a different path fails loudly
 *  at the runtime rather than being silently mangled here. */
declare function rewriteToLocalUrl(url: string): string;
/**
 * One request to a local runtime with the endpoint's CURRENT bearer. An endpoint with a
 * `credential` is asked for its token right before the call, and a 401 gets one retry with
 * a replacement — the token a run was routed with can expire before its last step. Every
 * other endpoint keeps the headers it was given.
 */
declare function fetchLocal(endpoint: LocalEndpoint, fetchImpl: (input: string, init: RequestInit) => Promise<Response>, url: string, init: RequestInit): Promise<Response>;
/** The Authorization header an endpoint takes, or none — never an empty Bearer. */
declare function localAuthHeaders(endpoint: LocalEndpoint): Record<string, string>;
/**
 * The endpoint `url` is the chat route of, or null when no configured runtime serves it.
 *
 * The destination fence for a host-performed fetch on behalf of an untrusted context (a
 * VS Code webview, an extension page): a proxy that forwards whatever URL it is handed
 * is a request forwarder into the user's machine. It returns the ENDPOINT rather than a
 * boolean because "may this be called?" and "with which credential?" must come from one
 * lookup — two lookups can disagree, and either disagreement leaks a credential to the
 * wrong origin or sends none to the right one.
 *
 * Exact match on the chat route only: `/v1/models`, `/api/pull` and any other path on a
 * configured origin are refused. A `page` runtime is never matched — it has no server
 * for a host to proxy to; its route is answered inside the page.
 */
declare function matchLocalChatEndpoint(endpoints: LocalEndpoints, url: string): {
    provider: LocalRuntimeId;
    endpoint: LocalEndpoint;
} | null;

/**
 * The native `bfi` engine (`bfi serve`) announces where it listens — this reads that
 * announcement. Parse only: READING the file is the host's job (Node `fs` in the editor;
 * a browser extension has no disk and relies on the probe instead).
 *
 * `bfi serve` binds Ollama's port 11434 and walks upward when it is taken, so a fixed
 * default would be wrong exactly when both are installed. After binding it writes
 * `~/.builderforce/bfi.json` = `{ port, pid, version, token }` (user-only perms; path
 * overridable with `BFI_DISCOVERY`) and withdraws it on exit — see
 * `builderforce-inference/crates/bfi-server/src/discovery.rs`. This file is the only
 * discovery source: a bare `bfi serve` is found here, with no other app to publish it.
 */

/** Path of the announcement under the user's home directory. */
declare const BFI_DISCOVERY_RELATIVE_PATH = ".builderforce/bfi.json";
/** Env var that overrides the announcement's full path (same name `bfi` reads). */
declare const BFI_DISCOVERY_ENV = "BFI_DISCOVERY";
/**
 * The endpoint a parsed `bfi.json` names, or null when it is not one. Loopback only —
 * the file carries no host, and `bfi serve` binds `127.0.0.1` unless told otherwise. An
 * empty `token` means the server was started without `--api-key`.
 */
declare function parseBfiDiscovery(raw: unknown): LocalEndpoint | null;

/**
 * Per-token PRICE — the input the router needs to compare models by what a call will
 * actually cost, BEFORE it is dispatched (the ledger prices it again, after, from the
 * provider's reported usage).
 *
 * Units are USD per token, the unit upstream catalogs publish, so a price book built
 * from them needs no conversion and the ledger and the router read the same number.
 */
/**
 * A LONG-CONTEXT price tier: once a request's input exceeds `aboveInputTokens`, the
 * WHOLE request (input and output) bills at these rates — how Google and Anthropic
 * both price their long-context bands. USD per token, like {@link ModelPrice}.
 */
interface PriceTier {
    aboveInputTokens: number;
    input: number;
    output: number;
}
interface ModelPrice {
    /** USD per input (prompt) token. */
    input: number;
    /** USD per output (completion) token. */
    output: number;
    /** Long-context tiers, ascending by boundary (cost PRD C9). Absent = flat price. */
    priceTiers?: readonly PriceTier[];
}

/**
 * The model TIER ladder — what a model costs to serve, as a coarse band.
 *
 * FREE models are served at no marginal cost to the tenant (free upstream keys, the
 * platform's own floor); STANDARD → PREMIUM → ULTRA climb in price and, broadly, in
 * capability. A tier is catalog DATA attached to each model entry, never inferred
 * from a vendor name.
 */

type ModelTier = 'FREE' | 'STANDARD' | 'PREMIUM' | 'ULTRA';

/**
 * The CatalogView port — how a pure router reads a host's model catalog without
 * importing it.
 *
 * The Worker binds it to its vendor registry plus a price book built from the live
 * provider catalog; an on-prem or editor host binds it to whatever catalog it holds.
 * The router never learns where the answers came from, which is what lets the same
 * ranking code run in the cloud, in the editor and offline.
 */

/** Where a model executes. `local` = the user's own machine (CPU/GPU) — no network,
 *  no metered cost, available offline. `cloud` = any hosted provider. */
type ModelResidency = 'local' | 'cloud';
interface CatalogView {
    /** The vendor id that serves this model (health and cooldown are per vendor). */
    vendorOf(model: string): string;
    /** Catalog tier; `undefined` when the model is unknown to the catalog. */
    tierOf(model: string): ModelTier | undefined;
    /** Per-token price, when known. Absent = the router falls back to the tier. */
    priceOf?(model: string): ModelPrice | undefined;
    /** Where it runs. Absent = `cloud`. */
    residencyOf?(model: string): ModelResidency;
    /**
     * The model's rung on the role's ladder (`roleLadders.ts`, 0 leads), `undefined` when
     * the role has no ladder or the model is off it. Absent = the host orders every role
     * by tier and price alone.
     */
    ladderRankOf?(role: string, model: string): number | undefined;
}

/**
 * The `CatalogView` binding for locally-served models — how `@builderforce/model-router`
 * learns that a `local/<on-device runtime>/…` ref runs on the user's own CPU/GPU.
 *
 * Residency `local` is what makes the router price such a model at exactly zero
 * (`expectedCostUsd`), so a cost-first ordering of a mixed list puts it ahead of every
 * hosted model. The answer is read off the ref grammar and the registry — not off a
 * probe — because WHERE a model runs is a property of its runtime, not of whether that
 * runtime happens to be up this second. Every other ref is delegated to the host's own
 * view untouched, so this composes in front of whatever catalog the host already binds.
 */

/**
 * Layer local residency over `base`. A `kimi-code` ref is locally DISPATCHED but hosted,
 * so it stays `cloud` and keeps whatever price/tier `base` knows for it.
 */
declare function localCatalogView(base?: CatalogView): CatalogView;

/** The bfi CPU backend's planning constants: the KV budget, the working set, wasm32's
 *  cap, and the device-memory rule (`cpu_memory_ceiling`: min(wasm32 cap, device RAM /
 *  divisor), an unreported RAM reading as `assumedDeviceMemoryBytes` on a phone and
 *  `assumedDesktopMemoryBytes` on a desktop — the host decides which, `fit.ts`). */
declare const BFI_CPU_LIMITS: {
    readonly cpuKvBudgetBytes: 536870912;
    readonly cpuWorkingSetBytes: 268435456;
    readonly wasm32MemoryBytes: 4294967296;
    readonly deviceMemoryShareDivisor: 2;
    readonly assumedDeviceMemoryBytes: 2147483648;
    readonly assumedDesktopMemoryBytes: 8589934592;
};

/**
 * How a picker lays the page-engine catalog out — the ONE rule every host's on-device
 * list renders (the web composer, the editor's webview, Rovr's side panel all reach it
 * through brain-ui's `LocalModelList`).
 *
 * Eighty-odd downloadable builds is a catalog, not a menu. So a picker shows the curated
 * rows first, grouped by what they are for, and keeps the rest behind "All models":
 *  - only CHAT rows are offered (`isLocalChatModel`): embedding builds feed the embedder,
 *    vision-only builds wait for image input;
 *  - a row this device cannot run is HIDDEN from the sections — a caller passes `fits`,
 *    and the hidden rows come back (behind "All models", each with its reason, and for
 *    the "nothing runs here, because …" notice);
 *  - a row the person already has (downloaded, downloading, pinned) is ALWAYS listed in
 *    its group — even when this device cannot run it, so it shows why and can still be
 *    removed — a caller passes `pinned`.
 *
 * Generic over the row type so a host's richer row (brain-embedded's `LocalModelRow`,
 * with its download state) passes through untouched. Pure.
 */

/** A picker section. `tools` gathers the rows that may take an agent (tool) turn. */
declare const LOCAL_PICKER_GROUPS: readonly ["tools", "chat", "coding", "reasoning", "math"];
type LocalPickerGroup = (typeof LOCAL_PICKER_GROUPS)[number];
type LocalPickerRow = Pick<LocalCatalogModel, 'uses' | 'recommended' | 'tools'>;
interface LocalPickerView<T> {
    /** The curated (and pinned) rows by section, in `LOCAL_PICKER_GROUPS` order; empty
     *  sections omitted. */
    groups: Array<{
        group: LocalPickerGroup;
        rows: T[];
    }>;
    /** Every other offered row, catalog order — behind "All models". */
    more: T[];
    /** Chat rows refused by `fits` that the person does not hold — listed behind "All
     *  models" with their reason, and for the "nothing runs here, because …" notice. */
    hidden: T[];
}
interface LocalPickerOptions<T> {
    /** Can this device run the row? Default: every row fits. */
    fits?: (row: T) => boolean;
    /** Lift the row out of "All models" (already downloaded, downloading, or pinned). */
    pinned?: (row: T) => boolean;
}
/** The section a row is listed under: a tool-capable row under `tools`, otherwise its
 *  most specific use. Callers pass only chat rows (see {@link isLocalChatModel}). */
declare function localPickerGroup(row: LocalPickerRow): LocalPickerGroup;
declare function localPickerView<T extends LocalPickerRow>(rows: readonly T[], options?: LocalPickerOptions<T>): LocalPickerView<T>;

/**
 * Model-footprint arithmetic, spelled ONCE (beside `fit.ts`, which sizes the same weights
 * against a device): bytes per parameter by quantization bucket and the estimated weight
 * footprint. Consumers — brain-embedded's KV quantization planner and adaptive controller,
 * the webcontainers residency estimates — import it from here.
 */
/** Bytes per parameter by quantization bucket. */
declare function bytesPerParam(quantization: string): number;
/**
 * Estimated weight footprint for a model, in bytes. `paramsB` is billions of parameters;
 * headroom (default 20%) covers KV and activations so an admission does not under-count.
 */
declare function estimateWeightBytes(paramsB: number, quantization: string, headroom?: number): number;

/**
 * LOCAL FIRST — the ordered attempts for one call: capable on-device model(s), then the
 * cloud gateway.
 *
 * "Capable" is decided from what the runtime REPORTED, conservatively:
 *  - a TOOL turn goes only to a model the runtime says can take tools; unknown is no.
 *    A model that ignores `tools` answers an agent turn with prose about calling one —
 *    that is not a failure the failover can see, so it must never be attempted;
 *  - a model whose reported context window cannot hold the prompt plus the expected
 *    completion is skipped. An UNREPORTED window is not disqualifying: an overflow there
 *    is an HTTP error from the runtime, which the failover does see and recovers from.
 *
 * Only `onDevice` runtimes take part, in the registry's `automaticRank` — our engines
 * first, a third-party server (Ollama, FreeToken) last. `kimi-code` is locally dispatched
 * but hosted, so it is reachable by an explicit pin and never by local-first. Pure.
 */

/**
 * The slice of `@builderforce/workload`'s `WorkloadProfile` this plan reads. Structural
 * on purpose: a `WorkloadProfile` is assignable to it, and the package stays free of
 * the workload package's own dependency graph — it is bundled into the editor's webview
 * and a browser extension, where that graph would have to be resolved too.
 */
interface LocalFirstWorkload {
    /** The call carries tools (an agent turn). */
    agentic: boolean;
    inputTokens: number;
    outputTokens: number;
}
type LocalFirstAttempt = {
    kind: 'local';
    /** Full `local/<runtime>/<model>` ref — what a trace and a provenance chip show. */
    ref: string;
    provider: LocalRuntimeId;
    /** The bare id the runtime knows. */
    model: string;
    endpoint: LocalEndpoint;
} | {
    kind: 'cloud';
    /** The host's cloud choice; undefined = let the gateway route. */
    model?: string;
    /**
     * This leg's routing, overriding the call's; absent = the call's own. `byo_pool` is the
     * account-first leg of {@link LocalFirstInput.accountFirst}: the tenant's other connected
     * accounts only (strict), never the plan pool.
     */
    routingMode?: 'auto' | 'byo_pool';
};
/**
 * A connected subscription this host calls ITSELF because its provider refuses our cloud
 * (Kimi Code — registry `accountProvider`). It takes its place IN the tenant's BYO
 * precedence rather than always leading: see {@link LocalFirstAccount.placement}.
 */
type LocalFirstAccount = Omit<Extract<LocalFirstAttempt, {
    kind: 'local';
}>, 'kind'> & {
    /**
     * Where the account sits relative to the gateway, from the tenant's precedence:
     *  - `lead` (absent = lead): its provider is the tenant's first HEALTHY account and the
     *    tenant funds its accounts first, so it is tried after this device and BEFORE the cloud;
     *  - `trail`: another account ranks ahead of it, which only the gateway can call — or the
     *    tenant funds the FREE tier first, which the gateway tries before any connected
     *    account — so the cloud goes first (cascading over the tenant's server-reachable
     *    accounts in order), and this account is tried only when the cloud fails before any
     *    output.
     */
    placement?: 'lead' | 'trail';
};
/**
 * The call's context a host reads the tenant's BYO order with (`GET /llm/byo-order`): the
 * server ranks per role, and may refine that by project, arc stage and whether the turn
 * carries tools.
 */
interface ByoOrderQuery {
    /** The turn role; absent = none — the tenant's precedence, as the gateway orders a
     *  role-less call (never read as a coding turn). */
    role?: string;
    projectId?: number;
    arcStage?: string;
    /** The call carries tools (an agent turn); absent = no. */
    agentic?: boolean;
}
/** The connected accounts placed for one call, with the tenant's cloud funding order. */
interface LocalFirstAccounts {
    accounts: readonly LocalFirstAccount[];
    /**
     * The tenant's funding order from the same read: `true` = the free pool first, `false` =
     * the tenant's connected accounts first (see {@link LocalFirstInput.accountFirst}); absent
     * = unknown (the order was unreadable — every account then leads).
     */
    freeFirst?: boolean;
}
interface LocalFirstInput {
    probes: readonly LocalRuntimeProbe[];
    /** Connected accounts: each `lead` one after the device attempts and before the cloud,
     *  each `trail` one after the cloud (see {@link LocalFirstAccount.placement}). */
    accounts?: readonly LocalFirstAccount[];
    workload: LocalFirstWorkload;
    /** The cloud fallback, or null when there is none (signed out: local-only). */
    cloud: {
        model?: string;
    } | null;
    /**
     * The tenant funds ACCOUNT-first (its order's `freeFirst: false`) and the cloud leg is the
     * gateway's Auto. With a trailing account, Auto would fall back to the plan pool — which
     * almost never fails — so the trailing account would never be reached. Instead the cloud
     * is tried twice: first over the tenant's other connected accounts only
     * (`routingMode: 'byo_pool'`, strict), then the trailing accounts, then the cloud as given
     * (the pool) last. Without a trailing account (or a cloud) it changes nothing.
     */
    accountFirst?: boolean;
    /** A local ref to try before the registry order, when it is capable. */
    preferred?: string;
    /** How many local models to try before the cloud. Default 1 — each failed local
     *  attempt is latency the user waits through before the cloud answers. */
    maxLocalAttempts?: number;
}
/** Why a reported model may not serve this call, or null when it may. */
declare function localModelUnfitReason(model: Pick<LocalModel, 'tools' | 'contextTokens'>, workload: LocalFirstWorkload): 'tools' | 'context' | null;
/** The ordered attempt list. Empty only when no local model fits AND there is no cloud. */
declare function localFirstPlan(input: LocalFirstInput): LocalFirstAttempt[];

/**
 * Run a local-first plan: each attempt in order, falling over to the next when one fails
 * BEFORE the user saw anything, and recording every attempt so a trace shows which
 * served.
 *
 * The rule that makes the failover transparent rather than merely automatic is
 * COMMITMENT. The moment an attempt has streamed output to the user (a text delta, a
 * tool-call fragment) it owns the turn: replaying the turn elsewhere would show the user
 * two answers spliced together, so a failure after that point is rethrown, not retried.
 * Before it, a failure — refused connection, HTTP error, a runtime that rejects the
 * model, an empty answer — is invisible, and the next attempt runs as if it were first.
 *
 * A Stop is never failed over: an aborted signal rethrows whatever the attempt threw.
 * Transport-agnostic: the host supplies `run`, so the same rule drives the editor's
 * transport seam and a browser extension's.
 */

type LocalFirstOutcome = 'served' | 'failed' | 'refused';
interface LocalFirstAttemptRecord {
    attempt: LocalFirstAttempt;
    outcome: LocalFirstOutcome;
    /** Why it did not serve (`failed`: the error's message; `refused`: an empty answer). */
    detail?: string;
}
interface LocalFirstRunOptions<T> {
    signal?: AbortSignal;
    /** Did this result actually answer? A `false` before commitment fails over as
     *  `refused` (a runtime that returns 200 and nothing at all). Default: always yes. */
    accept?: (result: T) => boolean;
    /** Each attempt as it settles — the hook a host's trace/log hangs on. */
    onAttempt?: (record: LocalFirstAttemptRecord) => void;
}
interface LocalFirstRunResult<T> {
    result: T;
    served: LocalFirstAttempt;
    attempts: LocalFirstAttemptRecord[];
}
/** Thrown when a plan is empty: nothing local fits the call and there is no cloud. */
declare class LocalFirstUnavailableError extends Error {
    constructor();
}
/**
 * `run(attempt, commit)` performs one attempt and calls `commit()` the moment it emits
 * anything user-visible. Resolves with the first accepted result; rejects with the
 * attempt's own error when it committed, was aborted or was the last one.
 */
declare function runLocalFirst<T>(plan: readonly LocalFirstAttempt[], run: (attempt: LocalFirstAttempt, commit: () => void) => Promise<T>, options?: LocalFirstRunOptions<T>): Promise<LocalFirstRunResult<T>>;

/**
 * Label LOG-PROBABILITIES from a warm on-device model — the PreFetch gate's tier 3
 * (`@builderforce/prefetch`, DONE.md, deterministic-first PreFetch archive).
 *
 * One forward pass: the labels are given single-letter codes, the model is asked for the
 * code with `max_tokens: 1`, and the first token's `top_logprobs` are read back per code.
 * Every engine speaks the OpenAI chat route, so the request and the reading are shared;
 * an engine only supplies `complete` (one non-streaming call) and `warm` (a model is
 * ALREADY resident — the port never loads one to answer).
 *
 * Which engines can: WebLLM (`logprobs` + `top_logprobs` ≤ 5 on a non-streaming call) and
 * Ollama (`/v1/chat/completions` returns `logprobs` since 0.12). `bfi serve` is first
 * in {@link LOGPROB_ENGINE_ORDER} but has no adapter: the bfi engine's chat contract
 * returns no logprobs today, so it is not in the chain until it does.
 *
 * `createLogprobPort` structurally implements `@builderforce/prefetch`'s `LogprobPort`
 * (kept structural so this package does not depend on the gate's).
 */

/** Tier 3's engine preference — our engines first, a third-party server last. */
declare const LOGPROB_ENGINE_ORDER: readonly LocalRuntimeId[];
interface LogprobEngine {
    runtime: LocalRuntimeId;
    /** A model is resident right now. Must not load one. */
    warm(): boolean;
    /** The most alternatives per token the engine returns (WebLLM: 5; Ollama: 20). */
    maxTopLogprobs: number;
    /** One non-streaming OpenAI chat completion on the resident model; the parsed body. */
    complete(body: Record<string, unknown>, signal?: AbortSignal): Promise<unknown>;
}
/** The structural twin of `@builderforce/prefetch`'s `LogprobPort`. */
interface LabelLogprobPort {
    warm(): boolean;
    logprobs(prompt: string, labels: string[], signal?: AbortSignal): Promise<Record<string, number>>;
}
/** The single-token classification request: the prompt plus the label → code table. */
declare function labelLogprobsRequest(prompt: string, labels: readonly string[], maxTopLogprobs: number): Record<string, unknown>;
/** Per-label log-probabilities from a completion body; a label whose code was not among the alternatives is absent. */
declare function readLabelLogprobs(body: unknown, labels: readonly string[]): Record<string, number>;
/** An OpenAI-route runtime on this machine (Ollama), warm while `model()` names a resident model. */
declare function httpLogprobEngine(runtime: LocalRuntimeId, endpoint: LocalEndpoint, options: {
    fetch: FetchLike;
    model: () => string | undefined;
    maxTopLogprobs?: number;
}): LogprobEngine;
/**
 * The ONE tier-3 port: warm engines in {@link LOGPROB_ENGINE_ORDER}; the first whose
 * answer carries label logprobs wins. `warm()` is true only while some engine already
 * has a model resident. Never throws: a failing engine hands over to the next, and none
 * answering is `{}` (the gate then keeps its tier-2 reading).
 */
declare function createLogprobPort(engines: readonly LogprobEngine[]): LabelLogprobPort;
/**
 * A resident-model reading refreshed in the background — what an HTTP engine's `warm()`
 * reads synchronously. `read` asks the runtime (Ollama: `ollamaResidentModels`); a stale
 * reading starts one refresh and answers with what it last knew. Never loads a model.
 */
declare function residentModelTracker<T = string>(read: () => Promise<T | undefined>, ttlMs?: number, now?: () => number): () => T | undefined;

/**
 * Ollama as a dense EMBEDDER for a host's knowledge index
 * (DONE.md, deterministic knowledge index archive, "Where it runs") — only while Ollama
 * already holds an EMBEDDING model resident (`/api/ps`, its card's `capabilities`
 * naming `embedding`). Asking never loads a model: a host's index reads warmth through
 * {@link residentModelTracker} and embeds only through what is already resident.
 *
 * The embedder's fingerprint names the engine, the model, its weights' digest and its
 * width, so an index coded under another model (or a re-pull under the same name) is
 * re-embedded on idle, never mixed. Structurally an `EmbedderPort`
 * (`@seanhogg/builderforce-memory/knowledge`) — this package stays free of that import.
 */

/** The resident embedding model: the id to request it by and its weights' digest. */
interface ResidentEmbedModel {
    model: string;
    digest?: string;
}
/** A batch embedder over one resident model — an `EmbedderPort` by shape. */
interface LocalTextEmbedder {
    fingerprint: string;
    dims: number;
    embed(texts: string[]): Promise<Float32Array[]>;
}
/** An embed batch is real work, unlike a localhost catalog read. */
declare const OLLAMA_EMBED_TIMEOUT_MS = 60000;
/**
 * The embedding model Ollama holds resident right now, or undefined when none is (or
 * the runtime is not answering). A resident CHAT model is not an embedder.
 */
declare function ollamaResidentEmbedModel(fetchImpl: FetchLike, endpoint: LocalEndpoint, timeoutMs?: number): Promise<ResidentEmbedModel | undefined>;
/** `POST /api/embed` — one vector per text, or a throw naming why there are none. */
declare function ollamaEmbed(fetchImpl: FetchLike, endpoint: LocalEndpoint, model: string, texts: readonly string[], timeoutMs?: number): Promise<Float32Array[]>;
/** The fingerprint of an Ollama embedder: engine, model, weights' digest, width. */
declare function ollamaEmbedFingerprint(resident: ResidentEmbedModel, dims: number): string;
/**
 * The embedder over a RESIDENT model — its width learned by one probe embed. Undefined
 * when the probe fails (the model unloaded since it was read as resident).
 */
declare function ollamaEmbedder(fetchImpl: FetchLike, endpoint: LocalEndpoint, resident: ResidentEmbedModel): Promise<LocalTextEmbedder | undefined>;
/**
 * A knowledge index's warm-embedder source over one Ollama endpoint (by shape the
 * `WarmEmbedderSource` of `@builderforce/agent-tools/knowledge-index`): warm while an
 * EMBEDDING model is resident there (`/api/ps`, read in the background), its port the
 * {@link ollamaEmbedder} over that model — one width probe per resident model. The ONE
 * Ollama source every Node host (the editor, on-prem) puts in the shared chain.
 */
declare function ollamaEmbedderSource(fetchImpl: FetchLike, endpoint: LocalEndpoint): {
    id: 'ollama';
    warm(): boolean;
    port(): Promise<LocalTextEmbedder | undefined> | undefined;
};

export { BFI_CPU_LIMITS, BFI_DISCOVERY_ENV, BFI_DISCOVERY_RELATIVE_PATH, BFI_ENGINE_BASE_URL, BROWSER_ENGINE_BASE_URL, type BuiltInModelEntry, type BuiltInModelsPort, type ByoOrderQuery, type CacheStorageModelStoreOptions, DEFAULT_PROBE_TIMEOUT_MS, type DeviceMemoryFit, type DeviceNavigatorLike, ENGINE_BY_FORMAT, type EngineModelCache, type FetchLike, GATEWAY_ATTEMPT_TARGET, GATEWAY_COMPLETIONS_PATH, HOST_FALLBACK_RUNTIMES, HTTP_LOCAL_RUNTIMES, type HfFetch, type HfModelStore, type HfModelStoreOptions, type IdbModelStoreOptions, type IdbStore, type IdbStoreConfig, LEGACY_RUNTIME_IDS, LOCAL_COMPLETIONS_PATH, LOCAL_MODEL_CACHE, LOCAL_MODEL_CATALOG, LOCAL_MODEL_PREFIX, LOCAL_MODEL_USES, LOCAL_PICKER_GROUPS, LOCAL_RUNTIMES, LOCAL_RUNTIME_IDS, LOGPROB_ENGINE_ORDER, type LabelLogprobPort, type LocalBackend, type LocalCatalogModel, type LocalCpuSupport, type LocalDeviceSupport, type LocalEndpoint, type LocalEndpoints, type LocalFirstAccount, type LocalFirstAccounts, type LocalFirstAttempt, type LocalFirstAttemptRecord, type LocalFirstInput, type LocalFirstOutcome, type LocalFirstRunOptions, type LocalFirstRunResult, LocalFirstUnavailableError, type LocalFirstWorkload, type LocalModel, type LocalModelEntry, type LocalModelFit, type LocalModelFormat, type LocalModelRow, type LocalModelSource, type LocalModelState, type LocalModelStore, type LocalModelStoreOptions, type LocalModelUnfit, type LocalModelUse, type LocalPickerGroup, type LocalPickerOptions, type LocalPickerRow, type LocalPickerView, type LocalProbeOptions, type LocalRuntime, type LocalRuntimeId, type LocalRuntimeProbe, type LocalRuntimeProber, type LocalRuntimeReach, type LocalTextEmbedder, type LocalToolSupport, type LocalWebGpuSupport, type LogprobEngine, type ModelDownloadOptions, type ModelDownloadSource, type ModelFetch, type ModelStore, type ModelStoreEntry, type ModelStoreFailureSink, type ModelStoreInput, type ModelStoreStage, type ModelStoreStream, type ModelStoreValueFormat, OLLAMA_EMBED_TIMEOUT_MS, ONNX_BONSAI_CATALOG, ON_DEVICE_RUNTIME_IDS, type OllamaLoadedModel, type OnDeviceRuntimeId, type PageRuntimeId, type PushStream, type ResidentEmbedModel, SERVER_STAMPED_RUNTIME_IDS, type ServedIdentity, type ServedResult, type ServerStampedRuntimeId, VRAM_PER_MAX_BUFFER, WEBLLM_ENGINE_BASE_URL, assumedDeviceMemoryBytes, bytesPerParam, canonicalLocalModelRef, clientPinOf, cpuMemoryCeiling, createCacheStorageModelStore, createHfModelStore, createIdbModelStore, createLocalModelStore, createLocalRuntimeProber, createLogprobPort, createMemoryModelStore, createPushStream, deferredLocalModelStore, deviceMemoryFit, downloadModel, estimateWeightBytes, fetchLocal, formatLocalModelRef, hfResolveUrl, hostedCatalogId, hostedDirectRef, httpLogprobEngine, done as idbDone, request as idbRequest, isLocalChatModel, isLocalModelRef, isLocalRuntimeId, isOnDeviceRuntimeId, isServableLocalModel, isServerStampedRuntimeId, labelLogprobsRequest, lazyIdbStore, localAuthHeaders, localCatalogFor, localCatalogModel, localCatalogView, localChatCompletionsUrl, localEngineFor, localFirstPlan, localModelFit, localModelLabel, localModelUnfitReason, localModelsUrl, localPickerGroup, localPickerView, localRuntime, matchLocalChatEndpoint, normalizeLocalBaseUrl, normalizeLocalRuntimeId, ollamaEmbed, ollamaEmbedFingerprint, ollamaEmbedder, ollamaEmbedderSource, ollamaLoadedModels, ollamaResidentEmbedModel, ollamaResidentModel, openIdbStore, parseBfiDiscovery, parseLocalModelRef, pricedId, probeLocalRuntimes, readLabelLogprobs, residentModelTracker, rewriteToLocalUrl, runLocalFirst, runsOnDevice, servedIdentity, servedOnDevice, servedRef };
