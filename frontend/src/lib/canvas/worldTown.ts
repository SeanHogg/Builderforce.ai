/**
 * Where the person is in the World: the ONE record of it, and the flight a choice still owes. The menu writes it from outside every
 * board and the World from inside (its signs, its breadcrumb); the World on screen reads the flight, says when it has flown, and says
 * when the person has gone elsewhere. Only the latest choice is kept.
 */
import { useSyncExternalStore } from 'react';
import type { WorldSpot, WorldVisit } from '@builderforce/knowledge-graph-view';
import { ARC_STAGES, type ArcStage } from '@/lib/navGroups';
import { APP_BUILDING } from '@/lib/canvas/appBuilding';
import { GROUND_ROWS, IDEA_ROWS, NAV_PLACES } from '@/lib/navPlaces';

/** Null ⇒ the whole World. */
export type Town = ArcStage | null;

interface Chosen {
  town: Town;
  /** The town, or the place in one, the person is at. Null ⇒ over the whole World. */
  spot: WorldSpot | null;
  /** The address the choice was made for: it names the town there, whatever page that is. */
  at: string;
  /** The flight not flown yet. */
  visit: WorldVisit | undefined;
}

const START: Chosen = { town: null, spot: null, at: '', visit: undefined };
let chosen = START;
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

/** The stage a flight's target is of. Every place is known here, the ones this account lacks too: those are flown to as their town. */
function stageOf(target: string | null): string | null {
  // A place that is listed by its sections is named `place.section` (`railRows`).
  const place = target?.split('.')[0];
  if (target?.startsWith(APP_BUILDING)) return 'reach';
  return IDEA_ROWS.some(({ id }) => id === place) ? 'idea' : [...NAV_PLACES, ...GROUND_ROWS].find(({ id }) => id === place)?.stage ?? target;
}

/** The town of the menu a flight's target is in; null for the whole World and for My account, which the menu keeps elsewhere. */
export function townOf(target: string | null): Town {
  const stage = stageOf(target);
  return ARC_STAGES.find((candidate) => candidate === stage) ?? null;
}

/**
 * Choose a town, or the whole World, for the page at `at`. Choosing the same one again is a new flight. `target` is what the
 * camera flies to where that is not the town itself: a place in it, or My account.
 */
export function visitTown(town: Town, at: string, target: string | null = town): void {
  asks += 1;
  const home = town ?? (stageOf(target) === 'admin' ? 'account' : null);
  const spot: WorldSpot | null = target === null ? null : { town: target, ...(home !== null && home !== target && { within: home }) };
  set({ town, spot, at, visit: { town: null, ...spot, nonce: asks } });
}

/** A choice made in the World itself: a sign, a building, the breadcrumb. */
export function visitFromWorld(target: string | null): void {
  visitTown(townOf(target), chosen.at, target);
}

/** A place was opened by its page: the camera goes to its building, unless the person is at it already (they pressed it). */
export function visitOpened(building: string): void {
  if (chosen.spot?.town !== building) visitFromWorld(building);
}

/** A World flew this ask: no later one repeats it. */
export function townVisited(nonce: number): void {
  if (chosen.visit?.nonce === nonce) set({ ...chosen, visit: undefined });
}

/** The camera left the town, or a session was entered: the person is in no town. A flight still owed stays. */
export function leftTown(): void {
  if (!chosen.visit && (chosen.town !== null || chosen.spot)) set(START);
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

const currentSpot = () => chosen.spot;
const nowhere = () => null;

/** The town or place the person is at, for the World that is on screen and what names where they are. */
export function useWorldSpot(onScreen: boolean): WorldSpot | null {
  return useSyncExternalStore(subscribe, onScreen ? currentSpot : nowhere, nowhere);
}

const current = () => chosen;
const atStart = () => START;

/** My account, or a place in it: the World flew there, and no town of the menu holds it. */
const inAccount = (spot: WorldSpot | null): boolean => spot?.town === 'account' || spot?.within === 'account';

/** The last choice, where it says more than the page at `pathname`: over the World, and on the page it was made on. */
function useChoice(pathname: string, onWorld: boolean): Chosen | null {
  const choice = useSyncExternalStore(subscribe, current, atStart);
  return onWorld || choice.at === pathname ? choice : null;
}

/**
 * The town the menu marks. `onWorld`: the World is on screen, so it is the one chosen last. On a page it is the page's own
 * (`pageTown`), unless the person chose another while standing on it. `undefined` ⇒ neither a town nor the World: My account
 * (`useAtAccount`), or a page of no town.
 */
export function useCurrentTown(pathname: string, onWorld: boolean, pageTown: ArcStage | undefined): Town | undefined {
  const choice = useChoice(pathname, onWorld);
  if (!choice) return pageTown;
  return inAccount(choice.spot) ? undefined : choice.town;
}

/** Whether the menu marks Account, by the same rule; `pageIs`: the page is one of the account's own. */
export function useAtAccount(pathname: string, onWorld: boolean, pageIs: boolean): boolean {
  const choice = useChoice(pathname, onWorld);
  return choice ? inAccount(choice.spot) : pageIs;
}
