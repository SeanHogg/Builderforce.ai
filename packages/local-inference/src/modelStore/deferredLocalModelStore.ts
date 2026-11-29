/**
 * A {@link LocalModelStore} that reaches the real one only when first used — the picker's
 * port in a host whose engines must stay off first paint (the web composer imports them
 * lazily; the editor's webview builds them on first use). `store` is asked per call and
 * memoized by the host; `subscribe` attaches once it resolves, and an unsubscribe that
 * lands first wins, so a listener is never left attached.
 */

import type { LocalModelStore } from './localModelStoreTypes.js';

export function deferredLocalModelStore(
  store: () => LocalModelStore | Promise<LocalModelStore>,
): LocalModelStore {
  const resolved = async (): Promise<LocalModelStore> => store();
  return {
    listLocalModels: async () => (await resolved()).listLocalModels(),
    download: async (ref, onProgress, signal) => (await resolved()).download(ref, onProgress, signal),
    remove: async (ref) => (await resolved()).remove(ref),
    subscribe(listener) {
      let unsubscribe: (() => void) | undefined;
      let gone = false;
      void resolved().then((real) => {
        if (!gone) unsubscribe = real.subscribe(listener);
      });
      return () => {
        gone = true;
        unsubscribe?.();
      };
    },
  };
}
