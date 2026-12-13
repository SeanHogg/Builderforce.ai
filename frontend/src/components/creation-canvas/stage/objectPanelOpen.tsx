// No 'use client' directive: imported only from inside the `CreationCanvas` client boundary.
import { createContext, useContext } from 'react';

/**
 * Whether the object panel is open. The site inside it stays mounted (and running) when the
 * panel closes, so it asks this before publishing its controls into the panel's header — a
 * closed panel has no header, and a stale contribution would leak onto the board's own bar.
 * True outside a panel, so a surface mounted without one behaves as it always did.
 */
export const ObjectPanelOpenContext = createContext(true);

export function useObjectPanelOpen(): boolean {
  return useContext(ObjectPanelOpenContext);
}
