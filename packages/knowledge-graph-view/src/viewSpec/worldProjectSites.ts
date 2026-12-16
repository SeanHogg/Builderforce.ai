/**
 * The project menu's Sites, for a host whose page header has its own project picker (the web Canvas's top bar). The shell's own
 * header lists the sites in its project menu; with a host header there is no such row, so the shell publishes the same list to
 * the host through this context and the host's ONE picker draws it. No provider ⇒ nothing is published (the shell's menu has it).
 */
import { createContext, useContext, useEffect } from 'react';
import type { GraphChrome } from './worldGraph';

export interface WorldProjectSites {
    /** The heading the stage names its sites by (its `sitesLabel`). */
    heading: string;
    sites: readonly { rootId: string; title: string }[];
    /** The site on screen. */
    current: string | null;
    selectRoot(rootId: string): void;
}

/** Called with the stage's sites while it has them, and null when they go. */
export type WorldProjectSitesSink = (sites: WorldProjectSites | null) => void;

export const WorldProjectSitesContext = createContext<WorldProjectSitesSink | null>(null);

/** Publishes the stage's sites to the host's picker for as long as the caller is mounted. */
export function usePublishProjectSites(graph: GraphChrome | null, fallbackHeading: string): void {
    const sink = useContext(WorldProjectSitesContext);
    const sites = graph?.sites;
    const current = graph?.root ?? null;
    const heading = graph?.sitesLabel ?? fallbackHeading;
    const selectRoot = graph?.selectRoot;
    useEffect(() => {
        if (!sink) return undefined;
        sink(sites && selectRoot ? { heading, sites, current, selectRoot } : null);
        return () => sink(null);
    }, [sink, sites, current, heading, selectRoot]);
}
