/**
 * The in-memory {@link ModelStore} — for tests and non-persistent fallbacks. Copies on put
 * and get (see the port's buffer ownership contract).
 */

import type { ModelStore, ModelStoreEntry } from './port.js';
import { collectBytes, streamOfBytes } from './streams.js';

export function createMemoryModelStore(): ModelStore {
  const map = new Map<string, ModelStoreEntry>();
  const store: ModelStore = {
    async get(id) {
      const entry = map.get(id);
      return entry ? { ...entry, bytes: entry.bytes.slice(0) } : undefined;
    },
    async put(id, entry) {
      map.set(id, { ...entry, bytes: entry.bytes.slice(0), id, storedAt: Date.now() });
    },
    async putStream(id, body) {
      const bytes = await collectBytes(body);
      await store.put(id, { bytes, size: bytes.byteLength });
    },
    async open(id) {
      const entry = await store.get(id);
      return entry ? { stream: streamOfBytes(entry.bytes), bytes: entry.size } : undefined;
    },
    async has(id) {
      return map.has(id);
    },
    async size(id) {
      return map.get(id)?.size;
    },
    async delete(id) {
      map.delete(id);
    },
    async keys() {
      return [...map.keys()];
    },
  };
  return store;
}
