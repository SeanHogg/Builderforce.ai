/**
 * This host's stable identity on the platform's cross-host workforce store (AE-G093): the `originHost` stamped on every
 * inbox post (each start adds its own claim token to make the checkpoint's `ownerHost`, see `platformWorkforceState.ts`). It must
 * outlive a session, or a restarted host would read its own earlier posts as another host's. A host that knows its device/install passes `hostId`;
 * otherwise one is generated once and kept in `localStorage` under a namespaced key. Only when there is no storage at all
 * (or it refuses) does the id fall back to the per-session one, and that is reported: such a host is a new owner on every launch.
 */
import { randomId } from "./randomId.js";

export const HOST_ID_STORAGE_KEY = "builderforce.workforce.hostId";

export interface HostIdentityStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface HostIdentityOptions {
  /** The storage to keep the id in; default: `localStorage` when the page has one. */
  storage?: HostIdentityStorage | undefined;
  /** Used only when no storage can hold an id. */
  sessionFallback: string;
  /** Told why the id could not be kept (never swallowed). */
  onError(message: string): void;
}


function pageStorage(): HostIdentityStorage | undefined {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage;
  } catch {
    return undefined; // a browser that blocks storage access throws on the property read itself: the same as having none
  }
}

export function stableHostId(options: HostIdentityOptions): string {
  const storage = options.storage ?? pageStorage();
  if (!storage) return options.sessionFallback;
  try {
    const kept = storage.getItem(HOST_ID_STORAGE_KEY);
    if (kept) return kept;
    const id = randomId("host");
    storage.setItem(HOST_ID_STORAGE_KEY, id);
    return id;
  } catch (error) {
    options.onError(`This host's id could not be kept, so this launch is a new host to the platform: ${error instanceof Error ? error.message : String(error)}`);
    return options.sessionFallback;
  }
}
