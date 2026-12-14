import { createContext } from 'react';
import type { Commit } from '../sourceTypes';
import type { AgentWorldCopy, AgentWorldTab, PlaceTab, ReplaySelection, SiteSignState } from './agentWorldTypes';

export const placePanelIds: Partial<Record<PlaceTab, string>> = {
    tests: 'coverage', patterns: 'patterns', api: 'api', domains: 'domains', fix: 'resolve', simulate: 'simulate',
};

/** The mounted knowledge view renders its existing controls and panel bodies into these shell slots. */
export interface WorldGraph {
    copy: AgentWorldCopy;
    replay: ReplaySelection;
    tab: AgentWorldTab;
    placeTab: PlaceTab;
    open: boolean;
    views: HTMLDivElement | null;
    panel: HTMLDivElement | null;
    choose(tab: AgentWorldTab): void;
    place(tab: PlaceTab): void;
    publish(data: GraphChrome | null): void;
}
export interface GraphChrome {
    site: SiteSignState;
    act: ((id: string) => void) | undefined;
    search(query: string): void;
    commits: readonly Commit[];
    sites: readonly { rootId: string; title: string }[];
    root: string | null;
    sitesLabel: string;
    viewsLabel: string;
    diagnostics: import('react').ReactNode;
    historyMessage: string | undefined;
    plan: { summary: string; changeLabel: string } | undefined;
    selectRoot(id: string): void;
    hasChanges: boolean;
}
export const WorldGraphContext = createContext<WorldGraph | null>(null);

/** Resolve history against the loaded root, inclusive of both ends in either order. */
export function replayCommits(history: readonly Commit[], selection: ReplaySelection): readonly Commit[] {
    const index = (sha?: string) => sha ? history.findIndex(c => c.sha === sha) : -1;
    if (selection.mode === 'commit') {
        const at = index(selection.commit);
        return at < 0 ? [] : [history[at]!];
    }
    if (selection.mode !== 'range') return [];
    const from = index(selection.from), to = index(selection.to);
    return from < 0 || to < 0 ? [] : history.slice(Math.min(from, to), Math.max(from, to) + 1);
}

export function rangeCommit(commits: readonly Commit[]): Commit | undefined {
    const first = commits[0], last = commits.at(-1);
    if (!first || !last || first === last) return first;
    const { parent: _parent, ...end } = last;
    return { ...end, ...(first.parent ? { parent: first.parent } : {}), refs: [...new Set(commits.flatMap(commit => commit.refs))] };
}
