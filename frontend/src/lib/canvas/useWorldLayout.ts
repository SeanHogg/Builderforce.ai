/*
 * No `'use client'`: hooks, imported only from inside the stage's and the World page's client boundaries.
 */
import { useEffect, useSyncExternalStore } from 'react';
import type { WorldLayout } from '@builderforce/creation-canvas-contract';
import { followWorldLayout, openWorldLayout, subscribeWorldLayout, worldLayoutState, type WorldLayoutState } from './worldLayoutStore';

/** The layout as it is now, and whether the person may change it. */
export const useLayoutState = (): WorldLayoutState => useSyncExternalStore(subscribeWorldLayout, worldLayoutState, worldLayoutState);

/**
 * Opens this ground's layout and keeps it read while it is `shown`. Null until it is known where things stand, so nothing is laid out
 * round a town that stands elsewhere. The same object between renders until something in it changes.
 */
export function useWorldLayout(whose: string | null, shown: boolean): WorldLayout | null {
  const ground = useLayoutState();
  useEffect(() => { openWorldLayout(whose); }, [whose]);
  useEffect(() => (whose === null || !shown ? undefined : followWorldLayout(whose)), [shown, whose]);
  return ground.whose === whose && ground.known ? ground.layout : null;
}
