/**
 * The IndexedDB {@link ModelStore}: weights provisioned once are available offline for
 * every later session. Keys are model ids; entries carry the bytes plus a small metadata
 * record (or, with `valueFormat: 'raw'`, just the bytes — see
 * {@link IdbModelStoreOptions.valueFormat}). Same defensive posture as the rest of the
 * runtime: if IndexedDB is unavailable the store is a no-op and provisioning simply
 * re-downloads.
 */

import { lazyIdbStore } from '@seanhogg/builderforce-memory/idb';
import type { ModelStore, ModelStoreEntry } from './port.js';
import { collectBytes, streamOfBytes } from './streams.js';

/**
 * Pass an explicit `indexedDB` in tests (the `fake-indexeddb` package); in the browser it
 * defaults to the global.
 *
 * `dbName` / `storeName` / `dbVersion` let a host adopt an existing weights database
 * (e.g. Builderforce Studio's `builderforce-studio-weights` / `weights` / v1, whose values
 * are raw ArrayBuffers keyed by path) without migrating it.
 */
export interface IdbModelStoreOptions {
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

export type ModelStoreValueFormat = 'entry' | 'raw';

function isArrayBuffer(value: unknown): value is ArrayBuffer {
  return value instanceof ArrayBuffer || Object.prototype.toString.call(value) === '[object ArrayBuffer]';
}

/** Normalise a stored value: a legacy raw ArrayBuffer is wrapped as an entry. */
function toEntry(id: string, value: unknown): ModelStoreEntry | undefined {
  if (value === undefined || value === null) return undefined;
  if (isArrayBuffer(value)) return { id, bytes: value, size: value.byteLength, storedAt: 0 };
  return value as ModelStoreEntry;
}

export function createIdbModelStore(options: IdbModelStoreOptions = {}): ModelStore {
  const factory = options.indexedDB ?? (globalThis as { indexedDB?: IDBFactory }).indexedDB;
  const config = {
    dbName: options.dbName ?? 'bfwc-inference-models',
    storeName: options.storeName ?? 'models',
    version: options.dbVersion ?? 1,
  };
  const raw = options.valueFormat === 'raw';
  const open = lazyIdbStore(factory, config);

  const store: ModelStore = {
    async get(id) {
      const db = await open();
      if (!db) return undefined;
      return toEntry(id, await db.run('readonly', (s) => s.get(id) as IDBRequest<unknown>));
    },
    async put(id, entry) {
      const db = await open();
      if (!db) return;
      const value: ArrayBuffer | ModelStoreEntry = raw ? entry.bytes : { ...entry, id, storedAt: Date.now() };
      await db.run('readwrite', (s) => s.put(value, id));
    },
    async putStream(id, body) {
      // IndexedDB stores whole values: collect first, so a stream that errors writes nothing.
      const bytes = await collectBytes(body);
      await store.put(id, { bytes, size: bytes.byteLength });
    },
    async open(id) {
      const entry = await store.get(id);
      return entry ? { stream: streamOfBytes(entry.bytes), bytes: entry.size } : undefined;
    },
    async has(id) {
      const db = await open();
      if (!db) return false;
      return (await db.run('readonly', (s) => s.count(id))) > 0;
    },
    async size(id) {
      // A value cannot be measured without being read; the read is one request, not a copy.
      return (await store.get(id))?.size;
    },
    async delete(id) {
      await (await open())?.run('readwrite', (s) => s.delete(id));
    },
    async keys() {
      const db = await open();
      if (!db) return [];
      return (await db.run('readonly', (s) => s.getAllKeys())).map(String);
    },
  };
  return store;
}
