/**
 * The workforce's checkpoint in the page's own IndexedDB: the store a host that is not signed in (or keeps no platform
 * checkpoint) uses when the environment's state policy keeps checkpoints. Re-exported by `browser.ts`.
 */
import type { WorkforceSnapshot, WorkforceStore } from "./workforce.js";

const DB_NAME = "builderforce-workforce";
const STORE = "checkpoints";

/** The record's key: what identifies a workforce across launches of the same project. */
export const checkpointKey = (application: string, environment: string): string => `${application}\u0000${environment}`;

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB request failed."));
  });
}

function open(factory: IDBFactory): Promise<IDBDatabase> {
  const req = factory.open(DB_NAME, 1);
  req.onupgradeneeded = () => {
    if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
  };
  return request(req);
}

/**
 * The checkpoint store the state policy asks for (`checkpoints: durable`), or none: IndexedDB on the page's own origin,
 * one record per `key`. A store that cannot open (private browsing, a quota refusal) degrades to no checkpoint, never to
 * a failed launch; `onError` hears why.
 */
export function checkpointStore(options: { durable: boolean; key: string; factory?: IDBFactory | undefined; onError?(message: string): void }): WorkforceStore | undefined {
  const factory = options.factory ?? (typeof indexedDB === "undefined" ? undefined : indexedDB);
  if (!options.durable || !factory) return undefined;
  const report = (error: unknown) => options.onError?.(error instanceof Error ? error.message : String(error));
  let db: Promise<IDBDatabase | undefined> | undefined;
  const database = () =>
    (db ??= open(factory).catch((error: unknown) => {
      report(error);
      return undefined;
    }));
  return {
    async load() {
      const handle = await database();
      if (!handle) return undefined;
      const saved = await request(handle.transaction(STORE, "readonly").objectStore(STORE).get(options.key)).catch((error: unknown) => {
        report(error);
        return undefined;
      });
      return saved && typeof saved === "object" && (saved as WorkforceSnapshot).version === 1 ? (saved as WorkforceSnapshot) : undefined;
    },
    async save(snapshot) {
      const handle = await database();
      if (!handle) return;
      await request(handle.transaction(STORE, "readwrite").objectStore(STORE).put(snapshot, options.key)).catch(report);
    },
  };
}
