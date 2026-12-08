/**
 * A per-isolate, in-memory memo with optional expiry and an optional size cap — the ONE
 * container for state that deliberately lives only in this Worker isolate (a fallback when
 * `AUTH_CACHE_KV` is unbound, a session reused across calls, a "last probed at" stamp).
 *
 * Anything that must be shared across isolates belongs in `readThroughCache` (L1 + KV); this
 * is for the state that must NOT go to KV. Expiry is checked on read (an expired entry is
 * dropped and reads as absent); past `maxEntries` the OLDEST-inserted entry is evicted.
 */
export interface IsolateMemo<V> {
  /** The live value for `key`, or undefined (never set, deleted, evicted or expired). */
  get(key: string): V | undefined;
  /** Store `value`; `expiresAtMs` is an absolute epoch-ms deadline (omit for none). Re-setting moves the key to newest. */
  set(key: string, value: V, expiresAtMs?: number): void;
  delete(key: string): void;
  clear(): void;
  readonly size: number;
}

export function createIsolateMemo<V>(options: { maxEntries?: number; now?: () => number } = {}): IsolateMemo<V> {
  const { maxEntries, now = Date.now } = options;
  const entries = new Map<string, { value: V; expiresAtMs: number | undefined }>();
  return {
    get(key) {
      const entry = entries.get(key);
      if (!entry) return undefined;
      if (entry.expiresAtMs !== undefined && now() >= entry.expiresAtMs) {
        entries.delete(key);
        return undefined;
      }
      return entry.value;
    },
    set(key, value, expiresAtMs) {
      entries.delete(key);
      entries.set(key, { value, expiresAtMs });
      if (maxEntries !== undefined && entries.size > maxEntries) {
        const oldest = entries.keys().next();
        if (!oldest.done) entries.delete(oldest.value);
      }
    },
    delete(key) { entries.delete(key); },
    clear() { entries.clear(); },
    get size() { return entries.size; },
  };
}
