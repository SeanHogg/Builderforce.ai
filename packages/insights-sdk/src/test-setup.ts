/**
 * Newer Node versions ship an experimental global `localStorage` that shadows the
 * jsdom one (and is `undefined` without `--localstorage-file`). Replay code reads
 * `window.localStorage`, so when it is missing install a minimal in-memory Storage.
 */
function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key) => (map.has(key) ? map.get(key)! : null),
    key: (index) => Array.from(map.keys())[index] ?? null,
    removeItem: (key) => void map.delete(key),
    setItem: (key, value) => void map.set(key, String(value)),
  };
}

if (typeof window !== 'undefined' && !window.localStorage) {
  const storage = memoryStorage();
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true });
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
}
