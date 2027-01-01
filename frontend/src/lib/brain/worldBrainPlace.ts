/**
 * Where the World's page keeps its Brain: an element under the page's header, beside the World. The page marks it
 * (`markWorldBrainPlace` as a ref) and the app's one drawer (`FloatingBrain`) draws itself there, so it starts where the header ends
 * whatever banner stands above, and ends above the phone's bottom bar. Module state, not React context: the drawer stands outside
 * the shell that holds the page (as `inlineBrainHost`).
 */
import { useSyncExternalStore } from 'react';

let place: HTMLElement | null = null;
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

/** The ref of the page's place for Brain. */
export function markWorldBrainPlace(element: HTMLElement | null): void {
  place = element;
  for (const listener of listeners) listener();
}

export const useWorldBrainPlace = (): HTMLElement | null => useSyncExternalStore(subscribe, () => place, () => null);
