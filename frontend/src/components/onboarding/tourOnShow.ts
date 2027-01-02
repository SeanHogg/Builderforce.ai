import { useSyncExternalStore } from 'react';

/** ONE tour card on the page: they all stand in the same corner, where a second would lie over the first. */
let shown: { putAway: () => void } | null = null;
const listeners = new Set<() => void>();
const tell = () => { for (const listener of listeners) listener(); };
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

/** Read live, for an effect that runs in the same commit as the one that opened a tour. */
export const isTourOnShow = (): boolean => shown !== null;

/** Whether any tour's card is on the page. */
export const useTourOnShow = (): boolean => useSyncExternalStore(subscribe, isTourOnShow, () => false);

/** A tour goes on show and the one before it is put away. The answer says it is gone. */
export function showTour(putAway: () => void): () => void {
  const mine = { putAway }, before = shown;
  shown = mine;
  before?.putAway();
  tell();
  return () => {
    if (shown !== mine) return;
    shown = null;
    tell();
  };
}
