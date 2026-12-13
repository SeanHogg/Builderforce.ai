import { useSyncExternalStore } from 'react';

/**
 * What the board on stage lets the GLOBAL top bar do for it: Share. (Publish and Play/Stop are the object
 * panel's, not the global bar's.)
 *
 * The top bar is drawn by the app shell, outside the board's React tree, so it cannot read the
 * board's action handlers from context. The board on screen publishes the one it owns here
 * (`useCanvasSessionActionHandlers`) and the bar's `CanvasTopBarActions` reads them — the same
 * handlers the command bar presses, so the two can never disagree about what Share does.
 * A tiny external store rather than a provider: the shell has no provider above both.
 *
 * No 'use client' directive: a plain module imported from client boundaries.
 */
export interface BoardTopBarAction {
  run: () => void;
  /** The panel the action owns is open. */
  active?: boolean;
  disabled?: boolean;
  /** False while the action means nothing in the session's current state — drawn nowhere. */
  available?: boolean;
}

export interface BoardTopBarActions {
  sessionId: string;
  share: BoardTopBarAction;
}

let current: BoardTopBarActions | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

/** The board on screen announces its actions (replacing any other board's). */
export function publishBoardTopBarActions(actions: BoardTopBarActions): void {
  current = actions;
  emit();
}

/** The board withdraws — only if its own actions are still the published ones, so a board that
 *  went off screen cannot clear the one that replaced it. */
export function withdrawBoardTopBarActions(sessionId: string): void {
  if (current?.sessionId !== sessionId) return;
  current = null;
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useBoardTopBarActions(): BoardTopBarActions | null {
  return useSyncExternalStore(subscribe, () => current, () => null);
}

/** Test seam: forget everything published. */
export function resetBoardTopBarActions(): void {
  current = null;
  emit();
}
