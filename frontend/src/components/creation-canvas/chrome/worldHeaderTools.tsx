// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import type { WorldHeaderHost } from '@builderforce/knowledge-graph-view';

interface WorldHeaderToolsSlot {
  slot: HTMLElement | null;
  setSlot: (node: HTMLElement | null) => void;
}

const WorldHeaderToolsContext = createContext<WorldHeaderToolsSlot | null>(null);

/**
 * ONE header on the canvas page: the page's top bar owns it, and the World shell's own header row stands down. The top bar marks
 * where the World's tools (Views, Search with Pinpoint, More) go; the World portals them there. Published around the header and
 * the stage, which are siblings.
 */
export function WorldHeaderToolsProvider({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const value = useMemo(() => ({ slot, setSlot }), [slot]);
  return <WorldHeaderToolsContext.Provider value={value}>{children}</WorldHeaderToolsContext.Provider>;
}

/** The ref the top bar puts on its mount for the World's tools. Undefined outside the provider. */
export function useWorldHeaderToolsMount(): ((node: HTMLElement | null) => void) | undefined {
  return useContext(WorldHeaderToolsContext)?.setSlot;
}

/**
 * Who draws the World's header: the page, when its top bar has mounted the tools slot; else the shell's own row (no top bar on
 * this lens, or the World is embedded outside the canvas page).
 */
export function useWorldHeaderHost(): WorldHeaderHost {
  const slot = useContext(WorldHeaderToolsContext)?.slot;
  return slot ? { tools: slot } : 'shell';
}
