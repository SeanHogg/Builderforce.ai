/**
 * Byte-bounded store of backend KV states, indexed for EXACT longest-prefix
 * lookup within one compatibility key.
 *
 * Reuses the existing primitives rather than copying them: `LruCache` owns the
 * states and the byte bound (O(1) eviction), `TokenRadix` indexes the token
 * prefixes, and `compatibility.ts` produces the key. Radix trees are kept per
 * compatibility key, so a state can only ever be found by a query whose five
 * compatibility parts all match; there is no cross-key lookup path at all.
 * The radix cannot delete, so when the LRU evicts, the affected key's tree is
 * rebuilt from the surviving entries (bounded by what the byte budget holds).
 */

import type { KvState } from './types';
import { LruCache } from './lru';
import { TokenRadix } from './radix';

export interface PrefixLookup {
  /** Number of leading query tokens the state covers (always `state.tokens.length`). */
  length: number;
  state: KvState;
}

export interface PrefixStore {
  /** Longest stored state whose tokens are an exact prefix of `tokens`, under this compat key. */
  lookup(compatKey: string, tokens: readonly number[]): PrefixLookup | undefined;
  /** Store a state; returns false when it alone exceeds the byte bound (nothing stored). */
  insert(compatKey: string, state: KvState): boolean;
  clear(): void;
  readonly bytes: number;
  readonly size: number;
  readonly maxBytes: number;
}

export const DEFAULT_PREFIX_STORE_BYTES = 64 * 1024 * 1024;

interface Entry {
  compatKey: string;
  tokens: readonly number[];
}

export function createPrefixStore(options: { maxBytes?: number } = {}): PrefixStore {
  const maxBytes = options.maxBytes ?? DEFAULT_PREFIX_STORE_BYTES;
  const lru = new LruCache<KvState>(maxBytes);
  const trees = new Map<string, TokenRadix<string>>();
  const entries = new Map<string, Entry>();
  let nextId = 1;

  const rebuild = (compatKey: string) => {
    const tree = new TokenRadix<string>();
    for (const [id, entry] of entries) if (entry.compatKey === compatKey) tree.insert(entry.tokens, id);
    if (tree.size > 0) trees.set(compatKey, tree);
    else trees.delete(compatKey);
  };

  const forget = (ids: string[]) => {
    const touched = new Set<string>();
    for (const id of ids) {
      const entry = entries.get(id);
      if (!entry) continue;
      entries.delete(id);
      touched.add(entry.compatKey);
    }
    for (const compatKey of touched) rebuild(compatKey);
  };

  return {
    lookup(compatKey, tokens) {
      const match = trees.get(compatKey)?.longestPrefix(tokens);
      if (!match) return undefined;
      const state = lru.get(match.value);
      return state ? { length: match.length, state } : undefined;
    },
    insert(compatKey, state) {
      if (state.tokens.length === 0) return false; // an empty prefix can never be matched
      // The same token sequence stored again replaces the old state (no orphan in the LRU).
      const same = trees.get(compatKey)?.longestPrefix(state.tokens);
      if (same && same.length === state.tokens.length) {
        lru.delete(same.value);
        forget([same.value]);
      }
      const id = String(nextId++);
      const evicted = lru.set(id, state, state.bytes);
      forget(evicted.filter((k) => k !== id));
      if (evicted.includes(id) || !lru.has(id)) return false;
      entries.set(id, { compatKey, tokens: state.tokens });
      let tree = trees.get(compatKey);
      if (!tree) trees.set(compatKey, (tree = new TokenRadix<string>()));
      tree.insert(state.tokens, id);
      return true;
    },
    clear() {
      lru.clear();
      trees.clear();
      entries.clear();
    },
    get bytes() {
      return lru.bytes;
    },
    get size() {
      return lru.size;
    },
    maxBytes,
  };
}
