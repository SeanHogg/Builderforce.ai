// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { WorldHeaderHost, WorldProjectSites, WorldProjectSitesSink } from '@builderforce/knowledge-graph-view';

type Mount = (node: HTMLElement | null) => void;

interface WorldHeaderToolsSlot {
  slot: HTMLElement | null;
  setSlot: Mount;
  /** Where what needs you and a phone's Search stand, in a header that gives each a place of its own. */
  needs: HTMLElement | null;
  setNeeds: Mount;
  search: HTMLElement | null;
  setSearch: Mount;
  setSites: WorldProjectSitesSink;
  /** The top bar's project picker registers how to open it; the World's `pop:proj` asks through `openProjectMenu`. */
  registerProjectMenu: (open: (() => void) | null) => void;
  openProjectMenu: () => boolean;
}

const WorldHeaderToolsContext = createContext<WorldHeaderToolsSlot | null>(null);
/**
 * The World's sites, published by its view tools while the page's top bar is its header. Apart from the rest: the World reads the
 * rest to draw itself, and must not be drawn again for what it has just said.
 */
const WorldProjectSitesValue = createContext<WorldProjectSites | null>(null);

/**
 * ONE header on the canvas page: the page's top bar owns it, and the World shell's own header row stands down. The top bar marks
 * where the World's location and what needs you go; the World portals them there. The shell's project menu is not
 * drawn either, so the top bar's ONE project picker takes its Sites (published here by the World) and answers its `pop:proj`.
 * Published around the header and the stage, which are siblings.
 */
export function WorldHeaderToolsProvider({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [needs, setNeeds] = useState<HTMLElement | null>(null);
  const [search, setSearch] = useState<HTMLElement | null>(null);
  const [sites, setSites] = useState<WorldProjectSites | null>(null);
  const opener = useRef<(() => void) | null>(null);
  const registerProjectMenu = useCallback((open: (() => void) | null) => { opener.current = open; }, []);
  const openProjectMenu = useCallback(() => {
    if (!opener.current) return false;
    opener.current();
    return true;
  }, []);
  const value = useMemo(() => ({ slot, setSlot, needs, setNeeds, search, setSearch, setSites, registerProjectMenu, openProjectMenu }), [slot, needs, search, registerProjectMenu, openProjectMenu]);
  return <WorldHeaderToolsContext.Provider value={value}>
    <WorldProjectSitesValue.Provider value={sites}>{children}</WorldProjectSitesValue.Provider>
  </WorldHeaderToolsContext.Provider>;
}

/** The ref the top bar puts on its mount for the World's location (and what needs you, where that has no mount of its own). Undefined outside the provider. */
export function useWorldHeaderToolsMount(): ((node: HTMLElement | null) => void) | undefined {
  return useContext(WorldHeaderToolsContext)?.setSlot;
}

/** The refs of the other two mounts; absent outside the provider. */
export function useWorldHeaderSideMounts(): { needs?: Mount; search?: Mount } {
  const slots = useContext(WorldHeaderToolsContext);
  return { needs: slots?.setNeeds, search: slots?.setSearch };
}

/**
 * Who draws the World's header: the page, when its top bar has mounted that slot; else the shell's own row (no top bar on
 * this lens, or the World is embedded outside the canvas page).
 */
export function useWorldHeaderHost(): WorldHeaderHost {
  const slots = useContext(WorldHeaderToolsContext);
  const { slot, needs, search } = slots ?? {};
  return useMemo(() => (slot ? { tools: slot, ...(needs && { needs }), ...(search && { search }) } : 'shell'), [slot, needs, search]);
}

/** Where the World publishes its sites for the top bar's picker; null outside the provider. */
export function useWorldProjectSitesSink(): WorldProjectSitesSink | null {
  return useContext(WorldHeaderToolsContext)?.setSites ?? null;
}

/** The World's sites, for the top bar's project picker; null when the World is not on screen or has none. */
export function useWorldProjectSites(): WorldProjectSites | null {
  return useContext(WorldProjectSitesValue);
}

/** Opens the top bar's project picker (the World's `pop:proj`); false when no picker is drawn (no session). */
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
