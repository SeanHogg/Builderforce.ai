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

export interface ModelStoreEntry {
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
export type ModelStoreInput = Omit<ModelStoreEntry, 'id' | 'storedAt'>;

/** A stored model as a byte stream plus its size — what an engine's `load` takes, never held whole. */
export interface ModelStoreStream {
  stream: ReadableStream<Uint8Array>;
  bytes: number;
}

export interface ModelStore {
  get(key: string): Promise<ModelStoreEntry | undefined>;
  put(key: string, entry: ModelStoreInput): Promise<void>;
  /**
   * Store a body as it arrives. All-or-nothing: a stream that errors leaves nothing under
   * `key`. `size` is the declared byte length (recorded for `size`/`open`); an adapter that
   * can only store whole buffers collects the stream first. `sha256` (lowercase hex) is given only
   * for a body that VERIFIES ITSELF against it — one that errors instead of closing on any other
   * bytes (`verifyingTransform`) — so a content-addressed adapter need not hash the bytes again.
   */
  putStream(key: string, body: ReadableStream<Uint8Array>, meta?: { size?: number; sha256?: string }): Promise<void>;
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
export type ModelStoreStage = 'cache_lookup' | 'persist';
export type ModelStoreFailureSink = (stage: ModelStoreStage, error: unknown) => void;
