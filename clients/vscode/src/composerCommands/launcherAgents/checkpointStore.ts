/**
 * Where the launch page keeps a workforce's checkpoint: IndexedDB on the launcher's own origin, one record per
 * application and environment. Chosen by the environment's state policy (`capabilities.state`, resolved by the
 * runtime): `checkpoints: durable` keeps it across reloads and closed tabs; anything else keeps nothing, so an
 * `ephemeral` environment's workforce starts fresh every launch.
 *
 * A store that cannot open (private browsing, a quota refusal) degrades to no checkpoint, never to a failed launch.
 */
import type { WorkforceSnapshot, WorkforceStore } from "@builderforce/agent-workforce";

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

/** The checkpoint store the policy asks for, or none. `onError` hears why a durable store could not be used. */
export function checkpointStore(options: { durable: boolean; key: string; factory?: IDBFactory | undefined; onError?(message: string): void }): WorkforceStore | undefined {
  const factory = options.factory ?? (typeof indexedDB === "undefined" ? undefined : indexedDB);
  if (!options.durable || !factory) return undefined;
  let db: Promise<IDBDatabase | undefined> | undefined;
  const database = () =>
    (db ??= open(factory).catch((error: unknown) => {
      options.onError?.(error instanceof Error ? error.message : String(error));
      return undefined;
    }));
  return {
    async load() {
      const handle = await database();
      if (!handle) return undefined;
      const saved = await request(handle.transaction(STORE, "readonly").objectStore(STORE).get(options.key)).catch(() => undefined);
      return saved && typeof saved === "object" && (saved as WorkforceSnapshot).version === 1 ? (saved as WorkforceSnapshot) : undefined;
    },
    async save(snapshot) {
      const handle = await database();
      if (!handle) return;
      await request(handle.transaction(STORE, "readwrite").objectStore(STORE).put(snapshot, options.key)).catch((error: unknown) => options.onError?.(error instanceof Error ? error.message : String(error)));
    },
  };
}
