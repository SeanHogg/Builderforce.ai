/**
 * BUILD, WHILE A PERSON IS AT IT: whether it is on, its mode and what is in hand. One for the page, as there is one World on show. The
 * bar reads and sets it, and the World gets it as its tool (`useWorldBuild`). What was done, for Undo, is `buildHistory.ts`.
 */
import { useSyncExternalStore } from 'react';
import type { DecorationKind } from '@builderforce/creation-canvas-contract';
import type { BuildCarry, BuildMode, BuildMovable, BuildPiece } from '@builderforce/knowledge-graph-view';

export interface BuildState {
  on: boolean;
  /** `object` and `system` move what is on the board; `session` a whole area; `landscape` the scenery and the decorations. */
  mode: BuildMode;
  /** The decoration the next click puts down. */
  paint: DecorationKind | null;
  /** The piece of landscape a click chose. */
  picked: BuildPiece | null;
  /** What "Move here" has in hand. */
  carry: BuildCarry | null;
  /** All that "Move here" can take: told by the World. Empty while Build is off. */
  movables: readonly BuildMovable[];
  /** What came of the last step, in the person's language, in place of the mode's hint. */
  said: string | null;
}

const EMPTY_HAND = { paint: null, picked: null, carry: null } as const;
const OFF: BuildState = { on: false, mode: 'object', ...EMPTY_HAND, movables: [], said: null };

let state: BuildState = OFF;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void): (() => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
function set(patch: Partial<BuildState>): void {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

export const buildState = (): BuildState => state;
export const useBuildState = (): BuildState => useSyncExternalStore(subscribe, buildState, buildState);

export const startBuild = (mode: BuildMode = 'object'): void => set({ ...OFF, on: true, mode, movables: state.movables });
export const leaveBuild = (): void => { if (state.on) set(OFF); };
/** Another mode: what was in hand is let go. */
export const setBuildMode = (mode: BuildMode): void => set({ mode, ...EMPTY_HAND, said: null });
/** One thing in hand at a time. Painting is the Landscape's, so choosing a decoration goes there. */
export const paintWith = (paint: DecorationKind | null): void => set({ ...EMPTY_HAND, paint, said: null, ...(paint && { mode: 'landscape' as const }) });
export const carryHere = (carry: BuildCarry | null): void => set({ ...EMPTY_HAND, carry, said: null });
export const pickPiece = (picked: BuildPiece | null): void => set({ ...EMPTY_HAND, picked, said: null });
/** What was carried is down, or could not be taken: what the World said about it stays, and a piece of the landscape stays chosen. */
export const putDownCarried = (): void => set({ ...EMPTY_HAND, picked: state.carry?.kind === 'piece' ? state.carry.piece : null });
export const offerMovables = (movables: readonly BuildMovable[]): void => { if (state.on) set({ movables }); };
export const sayInBuild = (said: string | null): void => { if (said !== state.said) set({ said }); };
/** Lets go of what is in hand; false when nothing was. */
export function emptyHand(): boolean {
  if (!state.paint && !state.picked && !state.carry) return false;
  set({ ...EMPTY_HAND, said: null });
  return true;
}
