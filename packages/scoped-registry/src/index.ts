/** The slice of a `Map` / `WeakMap` a binding needs. */
export interface BindingStore<K, V> {
  get(key: K): V | undefined;
  set(key: K, value: V): unknown;
  delete(key: K): unknown;
}

/**
 * Binds `value` to `key` in `store` (a later bind of the same key replaces it) and returns the unbind: it releases the key
 * only while `value` is still the one bound, so an earlier owner's teardown never evicts the owner that took the key after it.
 */
export function bindOwned<K, V>(store: BindingStore<K, V>, key: K, value: V): () => void {
  store.set(key, value);
  return () => { if (store.get(key) === value) store.delete(key); };
}
