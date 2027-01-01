import { useSyncExternalStore } from 'react';

/**
 * How often this page has started its Studio runtime AGAIN (`retryStudioRuntime`): a page that found no storage may find it later.
 * An effect that follows the runtime takes this as a dependency, or it stays with the start that had none and never follows anything.
 */
let boots = 0;
const listeners = new Set<() => void>();

/** Called by `retryStudioRuntime` alone, once the new start is the page's. */
export function noteStudioBootedAgain(): void {
  boots += 1;
  for (const listener of [...listeners]) listener();
}

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export const useStudioBoots = (): number => useSyncExternalStore(subscribe, () => boots, () => 0);
