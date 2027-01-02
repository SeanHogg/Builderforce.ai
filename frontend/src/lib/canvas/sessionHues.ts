/**
 * The colours the World gives its sessions, for what shows a session outside it (the menu). The World says them as it lays its
 * ground (`WorldSessionsProvider`), so this stays small enough for every page's first load. A session no World has laid yet has the
 * colour its id gives, which is the World's own rule too.
 */
import { useSyncExternalStore } from 'react';
import { autoHue, sessionTone } from '@builderforce/creation-canvas-contract';

type Hues = ReadonlyMap<string, number>;

let hues: Hues = new Map();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
const now = (): Hues => hues;

export function noteSessionHues(next: Hues): void {
  if (next.size === hues.size && [...next].every(([id, hue]) => hues.get(id) === hue)) return;
  hues = next;
  for (const listener of listeners) listener();
}

/** A session's colour by its id: the one its area has in the World. */
export function useSessionTone(): (id: string) => string {
  const known = useSyncExternalStore(subscribe, now, now);
  return (id) => sessionTone(known.get(id) ?? autoHue(id));
}
