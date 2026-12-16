// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { WorldHeaderHost, WorldProjectSites, WorldProjectSitesSink } from '@builderforce/knowledge-graph-view';

interface WorldHeaderToolsSlot {
  slot: HTMLElement | null;
  setSlot: (node: HTMLElement | null) => void;
  /** The World's sites, published by its header tools while the page's top bar is its header. */
  sites: WorldProjectSites | null;
  setSites: WorldProjectSitesSink;
  /** The top bar's project picker registers how to open it; the World's `pop:proj` asks through `openProjectMenu`. */
  registerProjectMenu: (open: (() => void) | null) => void;
  openProjectMenu: () => boolean;
}

const WorldHeaderToolsContext = createContext<WorldHeaderToolsSlot | null>(null);

/**
 * ONE header on the canvas page: the page's top bar owns it, and the World shell's own header row stands down. The top bar marks
 * where the World's tools (Views, Search with Pinpoint, More) go; the World portals them there. The shell's project menu is not
 * drawn either, so the top bar's ONE project picker takes its Sites (published here by the World) and answers its `pop:proj`.
 * Published around the header and the stage, which are siblings.
 */
export function WorldHeaderToolsProvider({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [sites, setSites] = useState<WorldProjectSites | null>(null);
  const opener = useRef<(() => void) | null>(null);
  const registerProjectMenu = useCallback((open: (() => void) | null) => { opener.current = open; }, []);
  const openProjectMenu = useCallback(() => {
    if (!opener.current) return false;
    opener.current();
    return true;
  }, []);
  const value = useMemo(() => ({ slot, setSlot, sites, setSites, registerProjectMenu, openProjectMenu }), [slot, sites, registerProjectMenu, openProjectMenu]);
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

/** Where the World publishes its sites for the top bar's picker; null outside the provider. */
export function useWorldProjectSitesSink(): WorldProjectSitesSink | null {
  return useContext(WorldHeaderToolsContext)?.setSites ?? null;
}

/** The World's sites, for the top bar's project picker; null when the World is not on screen or has none. */
export function useWorldProjectSites(): WorldProjectSites | null {
  return useContext(WorldHeaderToolsContext)?.sites ?? null;
}

/** Opens the top bar's project picker (the World's `pop:proj`); false when no picker is drawn (no session, or a phone without the World on screen). */
export function useOpenWorldProjectMenu(): () => boolean {
  const open = useContext(WorldHeaderToolsContext)?.openProjectMenu;
  return useCallback(() => open?.() ?? false, [open]);
}

/** The project picker registers how it opens for as long as it is drawn. */
export function useRegisterWorldProjectMenu(open: () => void): void {
  const register = useContext(WorldHeaderToolsContext)?.registerProjectMenu;
  useEffect(() => {
    if (!register) return undefined;
    register(open);
    return () => register(null);
  }, [register, open]);
}
