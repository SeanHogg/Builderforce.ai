/**
 * Which town the person chose in the menu, and the flight that choice still owes. The menu writes it (it is outside every
 * board), and the World on screen reads the flight and says when it has flown.
 */
import { useSyncExternalStore } from 'react';
import type { WorldVisit } from '@builderforce/knowledge-graph-view';
import type { ArcStage } from '@/lib/navGroups';

/** Null ⇒ the whole World. */
export type Town = ArcStage | null;

interface Chosen {
  town: Town;
  /** The address the choice was made for: it names the town there, whatever page that is. */
  at: string;
  /** The flight not flown yet. */
  visit: WorldVisit | undefined;
}

let chosen: Chosen = { town: null, at: '', visit: undefined };
let asks = 0;
const listeners = new Set<() => void>();

function set(next: Chosen): void {
  chosen = next;
  for (const listener of listeners) listener();
}
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/**
 * Choose a town, or the whole World, for the page at `at`. Choosing the same one again is a new flight. `target` is what the
 * camera flies to where that is not the town itself: a place in it, or My account.
 */
export function visitTown(town: Town, at: string, target: string | null = town): void {
  asks += 1;
  set({ town, at, visit: { town: target, nonce: asks } });
}

/** A World flew this ask: no later one repeats it. */
export function townVisited(nonce: number): void {
  if (chosen.visit?.nonce === nonce) set({ ...chosen, visit: undefined });
}

/** The person left the page at `pathname`: a town chosen while standing on it is not that page's when they come back. */
export function leftPage(pathname: string): void {
  if (chosen.at === pathname) set({ ...chosen, at: '' });
}

const pendingVisit = () => chosen.visit;
const nothing = () => undefined;

/** The flight for the World that is on screen; a board kept mounted behind another gets none. */
export function useTownVisit(onScreen: boolean): WorldVisit | undefined {
  return useSyncExternalStore(subscribe, onScreen ? pendingVisit : nothing, nothing);
}

const current = () => chosen;
const START: Chosen = { town: null, at: '', visit: undefined };
const atStart = () => START;

/**
 * The town the menu marks. `onWorld`: the World is on screen, so it is the one chosen last. On a page it is the page's own
 * (`pageTown`), unless the person chose another while standing on it. `undefined` ⇒ neither a town nor the World.
 */
export function useCurrentTown(pathname: string, onWorld: boolean, pageTown: ArcStage | undefined): Town | undefined {
  const { town, at } = useSyncExternalStore(subscribe, current, atStart);
  return onWorld || at === pathname ? town : pageTown;
}
