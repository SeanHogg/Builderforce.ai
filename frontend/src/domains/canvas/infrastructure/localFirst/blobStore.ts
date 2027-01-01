/**
 * THE BLOB STORE — the bytes of a board's media, in a database of their own.
 *
 * The journal database holds records and events; a 200 MB video must never ride its snapshots (or
 * its `local_first_snapshot_corrupt` handling). So the bytes live in `builderforce-canvas-blobs`
 * (object store `blob`, key = media id), and a board's `canvas-media` record is only the manifest.
 * Where the browser has the Origin Private File System (`navigator.storage.getDirectory`), large
 * files and video go there instead and the row keeps only their metadata; the `BlobStore` interface
 * is the same either way.
 *
 * CAPS: the per-file and per-video caps are the workspace asset store's own (10 MB, 100 MB: one rule, so
 * the device never accepts a file the server will refuse); 500 MB per partition (a workspace) — the
 * partition cap checked against what the browser says is left (`navigator.storage.estimate()`).
 * Over a cap `put` REFUSES with a `BlobQuotaError` carrying the `quota-exceeded` state the web store
 * already uses (`WebLocalFirstStorageState`); it never stores a smaller copy or an inline data URL.
 *
 * Eviction (a blob whose upload and URL rewrite synced, after a 7-day grace) is the upload queue's
 * decision (`mediaUploadQueue.ts`); this module only stores, reads, deletes and measures.
 */

import { sha256Hex } from '@builderforce/agent-tools/code-shield/sha256';
import { isUploadVideo } from '@builderforce/asset-limits';
import { ASSET_MAX_BYTES, ASSET_MAX_VIDEO_BYTES } from '@seanhogg/builderforce-brain-embedded';

export const BLOB_DB_NAME = 'builderforce-canvas-blobs';
const BLOB_STORE = 'blob';
const MB = 1024 * 1024;

export const BLOB_CAPS = Object.freeze({
  fileBytes: ASSET_MAX_BYTES,
  videoBytes: ASSET_MAX_VIDEO_BYTES,
  partitionBytes: 500 * MB,
});

/** At or above this size a blob goes to OPFS, where there is one. */
export const OPFS_THRESHOLD_BYTES = 8 * MB;

export type BlobRefusal = 'file-too-large' | 'video-too-large' | 'partition-full' | 'storage-full';

/** Same vocabulary as `WebLocalFirstStorageState`: the person is told, the add is refused. */
export class BlobQuotaError extends Error {
  readonly state = 'quota-exceeded' as const;
  constructor(readonly reason: BlobRefusal) {
    super(`quota-exceeded: ${reason}`);
    this.name = 'BlobQuotaError';
  }
}

/** Which `studio.media` message a refusal is told with: a size over the workspace's limit, or no room left on the device. */
export function mediaRefusalKey(error: unknown): 'tooLarge' | 'quotaFull' | undefined {
  if (!(error instanceof BlobQuotaError)) return undefined;
  return error.reason === 'file-too-large' || error.reason === 'video-too-large' ? 'tooLarge' : 'quotaFull';
}

export interface StorageEstimate { quota?: number; usage?: number }

/** Whether a blob of `bytes` may be added, given what this partition already holds. Pure. */
export function admitBlob(
  input: { bytes: number; mimeType: string },
  usageBytes: number,
  estimate?: StorageEstimate,
  caps: typeof BLOB_CAPS = BLOB_CAPS,
): BlobRefusal | undefined {
  const video = isUploadVideo(input.mimeType);
  if (video && input.bytes > caps.videoBytes) return 'video-too-large';
  if (!video && input.bytes > caps.fileBytes) return 'file-too-large';
  if (usageBytes + input.bytes > caps.partitionBytes) return 'partition-full';
  if (estimate?.quota !== undefined && estimate.usage !== undefined && input.bytes > estimate.quota - estimate.usage) return 'storage-full';
  return undefined;
}

export interface StoredBlob {
  id: string;
  bytes: number;
  sha256: string;
  mimeType: string;
  /** The partition (workspace destination key) the bytes are counted against; '' when none was given. */
  partition: string;
}

export interface BlobPutOptions {
  /** The workspace the blob belongs to (a destination key): usage is counted per partition. */
  partition?: string;
  /** Room that must be left on the device AFTER this blob: bytes that matter less than what is stored next. */
  reserveBytes?: number;
  /** The per-file cap in place of the workspace asset store's ordinary one (bytes never uploaded, a 3D model). Video keeps its own. */
  fileBytes?: number;
}

export interface BlobStore {
  /** Store `blob` under `id` (replacing one); refuses over a cap with `BlobQuotaError`. */
  put(id: string, blob: Blob, options?: BlobPutOptions): Promise<StoredBlob>;
  get(id: string): Promise<Blob | undefined>;
  delete(id: string): Promise<void>;
  /** The ids that start with `prefix`, from the key index alone: no other id is visited and no bytes are read. */
  ids(prefix: string): Promise<string[]>;
  /**
   * Bytes held by a partition. Rows written before partitions existed have none and count against
   * every partition (conservative). With no partition: every byte held.
   */
  usage(partition?: string): Promise<number>;
  close(): void;
}

/** The slice of OPFS the store uses (a directory handle). */
export interface OpfsDirectory {
  getFileHandle(name: string, options?: { create?: boolean }): Promise<{
    createWritable(): Promise<{ write(data: Blob): Promise<void>; close(): Promise<void> }>;
    getFile(): Promise<Blob>;
  }>;
  removeEntry(name: string): Promise<void>;
}

export interface BlobStoreOptions {
  indexedDB: IDBFactory;
  dbName?: string;
  /** `undefined`: the browser's OPFS when it has one. `null`: never use OPFS. */
  opfs?: OpfsDirectory | null;
  estimate?: () => Promise<StorageEstimate | undefined>;
  caps?: typeof BLOB_CAPS;
  opfsThresholdBytes?: number;
  /** SHA-256 hex of the bytes; `crypto.subtle` by default. */
  hash?: (data: ArrayBuffer) => Promise<string>;
}

interface BlobRow {
  id: string;
  mimeType: string;
  bytes: number;
  sha256: string;
  /** Absent on rows written before partitions existed. */
  partition?: string;
  location: 'idb' | 'opfs';
  /**
   * The bytes of an IndexedDB-held blob, as an ArrayBuffer rather than a `Blob`: an ArrayBuffer
   * structured-clones the same everywhere (a `Blob` does not cross realms, which a test host is),
   * and the OPFS path is where large files go.
   */
  data?: ArrayBuffer;
  storedAt: string;
}

const settle = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('blob_store_request_failed'));
  });

const completed = (tx: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('blob_store_transaction_failed'));
    tx.onabort = () => reject(tx.error ?? new Error('blob_store_transaction_aborted'));
  });

async function browserOpfs(): Promise<OpfsDirectory | undefined> {
  const storage = (globalThis as { navigator?: { storage?: { getDirectory?: () => Promise<OpfsDirectory> } } }).navigator?.storage;
  try {
    return storage?.getDirectory ? await storage.getDirectory() : undefined;
  } catch {
    // OPFS present but refused (a sandboxed frame): the IndexedDB path is the fallback, and nothing is lost.
    return undefined;
  }
}

async function browserEstimate(): Promise<StorageEstimate | undefined> {
  const storage = (globalThis as { navigator?: { storage?: { estimate?: () => Promise<StorageEstimate> } } }).navigator?.storage;
  return storage?.estimate ? storage.estimate() : undefined;
}

export function createBlobStore(options: BlobStoreOptions): BlobStore {
  const caps = options.caps ?? BLOB_CAPS;
  const threshold = options.opfsThresholdBytes ?? OPFS_THRESHOLD_BYTES;
  let opened: Promise<IDBDatabase> | undefined;

  const database = (): Promise<IDBDatabase> => {
    opened ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = options.indexedDB.open(options.dbName ?? BLOB_DB_NAME, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(BLOB_STORE)) request.result.createObjectStore(BLOB_STORE, { keyPath: 'id' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('blob_store_open_failed'));
      request.onblocked = () => reject(new Error('blob_store_open_blocked'));
    }).catch((error: unknown) => {
      opened = undefined;
      throw error;
    });
    return opened;
  };

  const directory = async (): Promise<OpfsDirectory | undefined> => (options.opfs === undefined ? browserOpfs() : options.opfs ?? undefined);

  const row = async (id: string): Promise<BlobRow | undefined> => {
    const tx = (await database()).transaction(BLOB_STORE, 'readonly');
    return settle(tx.objectStore(BLOB_STORE).get(id) as IDBRequest<BlobRow | undefined>);
  };

  const usage = async (partition?: string): Promise<number> => {
    const tx = (await database()).transaction(BLOB_STORE, 'readonly');
    let total = 0;
    await new Promise<void>((resolve, reject) => {
      const cursor = tx.objectStore(BLOB_STORE).openCursor();
      cursor.onsuccess = () => {
        const at = cursor.result;
        if (!at) return resolve();
        const held = at.value as BlobRow;
        if (partition === undefined || held.partition === undefined || held.partition === partition) total += held.bytes;
        at.continue();
      };
      cursor.onerror = () => reject(cursor.error ?? new Error('blob_store_cursor_failed'));
    });
    return total;
  };

  const remove = async (id: string): Promise<void> => {
    const existing = await row(id);
    if (existing?.location === 'opfs') {
      try {
        await (await directory())?.removeEntry(id);
      } catch (error) {
        // An entry already gone is the outcome asked for; anything else is a real failure.
        if (!(error instanceof Error && error.name === 'NotFoundError')) throw error;
      }
    }
    const tx = (await database()).transaction(BLOB_STORE, 'readwrite');
    tx.objectStore(BLOB_STORE).delete(id);
    await completed(tx);
  };

  return {
    async put(id, blob, putOptions) {
      const partition = putOptions?.partition ?? '';
      const mimeType = blob.type || 'application/octet-stream';
      const held = await row(id);
      const estimate = await (options.estimate ?? browserEstimate)();
      const room = estimate?.usage === undefined ? estimate : { ...estimate, usage: estimate.usage + (putOptions?.reserveBytes ?? 0) };
      const refusal = admitBlob({ bytes: blob.size, mimeType }, (await usage(partition)) - (held && (held.partition === undefined || held.partition === partition) ? held.bytes : 0), room, { ...caps, fileBytes: putOptions?.fileBytes ?? caps.fileBytes });
      if (refusal) throw new BlobQuotaError(refusal);
      const data = await blob.arrayBuffer();
      const sha256 = await (options.hash ?? sha256Hex)(data);
      const opfs = blob.size >= threshold ? await directory() : undefined;
      if (opfs) {
        const writable = await (await opfs.getFileHandle(id, { create: true })).createWritable();
        await writable.write(blob);
        await writable.close();
      }
      const stored: BlobRow = { id, mimeType, bytes: blob.size, sha256, partition, location: opfs ? 'opfs' : 'idb', ...(opfs ? {} : { data }), storedAt: new Date().toISOString() };
      const tx = (await database()).transaction(BLOB_STORE, 'readwrite');
      tx.objectStore(BLOB_STORE).put(stored);
      await completed(tx);
      return { id, bytes: blob.size, sha256, mimeType, partition };
    },
    async get(id) {
      const found = await row(id);
      if (!found) return undefined;
      if (found.location === 'idb') return found.data ? new Blob([found.data], { type: found.mimeType }) : undefined;
      const handle = await (await directory())?.getFileHandle(id);
      return handle ? handle.getFile() : undefined;
    },
    delete: remove,
    async ids(prefix) {
      const cursor = (await database()).transaction(BLOB_STORE, 'readonly').objectStore(BLOB_STORE).openKeyCursor();
      const found: string[] = [];
      return new Promise((resolve, reject) => {
        cursor.onsuccess = () => {
          const at = cursor.result;
          const id = at ? String(at.key) : undefined;
          if (!at || id === undefined) return resolve(found);
          // Keys are ordered: jump to the first one that can match, and stop at the first that no longer does.
          if (id < prefix) return at.continue(prefix);
          if (!id.startsWith(prefix)) return resolve(found);
          found.push(id);
          at.continue();
        };
        cursor.onerror = () => reject(cursor.error ?? new Error('blob_store_cursor_failed'));
      });
    },
    usage,
    close() {
      const pending = opened;
      opened = undefined;
      // A database that never opened has nothing to close; its open failure already reached whoever asked.
      void pending?.then((db) => db.close(), () => undefined);
    },
  };
}
