// No `'use client'`: this module exports stores and hooks, not a component, so a directive marks no boundary (the `domainExtras.tsx` rule).

import { useSyncExternalStore } from 'react';

/**
 * How a destination panel and the Brain dock KNOW about each other.
 *
 * The panel opens OVER the work, and when a board is open it opens to the right
 * of a LEFT-docked Brain so the one composer stays live beside it. Two facts have
 * to cross between components that do not share a tree: the dock's live geometry
 * (the panel needs its right edge) and whether the panel is currently anchored
 * beside it (the stage needs to know the dock is NOT to be inerted). Both are
 * tiny external stores here rather than a context, because the dock is mounted
 * deep inside the stage and the panel is its sibling at the shell.
 */

export interface BrainDockLive {
  side: 'left' | 'right';
  /** Rendered width in px, including a width mid-drag. */
  width: number;
  /** The dock's right edge in viewport px — where an anchored panel's left edge sits. */
  right: number;
}

type Listener = () => void;

function createStore<T>(initial: T, same: (a: T, b: T) => boolean) {
  let current = initial;
  const listeners = new Set<Listener>();
  return {
    get: () => current,
    set(next: T) {
      if (same(current, next)) return;
      current = next;
      for (const listener of listeners) listener();
    },
    subscribe(listener: Listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

const dockStore = createStore<BrainDockLive | null>(
  null,
  (a, b) => a === b || (a != null && b != null && a.side === b.side && a.width === b.width && a.right === b.right),
);
const anchoredStore = createStore<boolean>(false, (a, b) => a === b);

/**
 * Every mounted dock, by owner — a board kept mounted behind the one on screen has a
 * dock of its own, and one of them unmounting must not erase another's geometry.
 * The most recently published one is the one reported.
 */
const docks = new Map<symbol, BrainDockLive>();

/**
 * A dock announces itself (and its width, live); `null` withdraws it when it unmounts or
 * its board leaves the screen. A dock with no real right edge (`right` of 0 or not a
 * number — a hidden kept board that is not laid out) is a withdrawal too, so it can
 * neither be reported nor take the "latest" slot from the dock that is on screen.
 */
export function publishBrainDockLive(owner: symbol, next: BrainDockLive | null): void {
  docks.delete(owner);
  if (next && Number.isFinite(next.right) && next.right > 0) docks.set(owner, next);
  let latest: BrainDockLive | null = null;
  for (const dock of docks.values()) latest = dock;
  dockStore.set(latest);
}

/** The dock as it stands outside React. */
export function getBrainDockLive(): BrainDockLive | null {
  return dockStore.get();
}

/** The Brain dock's live geometry; `null` while no dock is on screen. */
export function useBrainDockLive(): BrainDockLive | null {
  return useSyncExternalStore(dockStore.subscribe, dockStore.get, () => null);
}

/** The panel announces whether it currently sits beside a live Brain. */
export function setPanelAnchored(anchored: boolean): void {
  anchoredStore.set(anchored);
}

/** True while a panel is anchored beside the Brain dock (the dock stays interactive). */
export function usePanelAnchored(): boolean {
  return useSyncExternalStore(anchoredStore.subscribe, anchoredStore.get, () => false);
}

/**
 * The CSS length an anchored panel's left edge sits at — or `null` when it must
 * not anchor: no board is open, no dock is on screen, or the dock is not on the
 * left (a right-docked Brain already sits on the panel's own edge).
 */
export function brainAnchorStart(dock: BrainDockLive | null, boardActive: boolean): string | null {
  if (!boardActive || !dock || dock.side !== 'left') return null;
  return `${Math.round(dock.right)}px`;
}
