import { createContext } from 'react';
import type { Commit } from '../sourceTypes';
import type { ReviewCrewRun } from '@builderforce/agent-world/stage';
import type { AgentWorldCopy, AgentWorldTab, PlaceTab, ReplaySelection, SiteSignState } from './agentWorldTypes';

export const placePanelIds: Partial<Record<PlaceTab, string>> = {
    tests: 'coverage', patterns: 'patterns', api: 'api', domains: 'domains', fix: 'resolve', simulate: 'simulate',
};

/** The mounted knowledge view renders its existing controls and panel bodies into these shell slots. */
export interface WorldGraph {
    copy: AgentWorldCopy;
    replay: ReplaySelection;
    tab: AgentWorldTab | 'object';
    placeTab: PlaceTab | null;
    open: boolean;
    views: HTMLDivElement | null;
    hud: HTMLDivElement | null;
    panel: HTMLDivElement | null;
    /** The world's elevator mount (mockup `#elevator`): the stage portals its floor list here instead of drawing its own rail. */
    elevator: HTMLDivElement | null;
    /** The Editor tab's mount: the stage portals its code pane here while the tab is open (one pane, never two). */
    editor: HTMLDivElement | null;
    choose(tab: AgentWorldTab): void;
    place(tab: PlaceTab): void;
    publish(data: GraphChrome | null): void;
    /** The stage host's part: breadcrumbs, the diagram on show, the site you are inside. */
    publishScene(data: SceneChrome | null): void;
    /** The camera's part: the zoom rail's actions and the compass heading, published when the view settles. */
    publishRig(data: RigChrome | null): void;
    /**
     * The site sign's mount (WP-F): the stage publishes the gate-anchored element it positions each frame (give it the
     * `aw-sign-anchor` class), and the shell portals its ONE site sign into it. Null puts the sign back in the stage's corner.
     */
    publishSiteSign(anchor: HTMLElement | null): void;
    /**
     * The object panel's share of the stage's width now (0..1; 0 at phone width, where it covers the world): the stage frames
     * an opened object beside it (mockup `frameBeside`). Absent ⇒ 0.
     */
    panelShare?(): number;
}

/** The zoom rail's camera actions (mockup 618-624). Flat / 3D and help are the shell's and the knowledge view's. */
export type NavAction = 'north' | 'in' | 'out' | 'reset';

/** A drilled level (`depthCrumbs`): 0 is the city. */
export interface WorldCrumb { depth: number; name: string }

export interface SceneChrome {
    /** The city first, then each drilled level; one crumb (the city alone) hides the trail. */
    crumbs: readonly WorldCrumb[];
    /** Climb to a crumb's depth (0 is the city). */
    climb(depth: number): void;
    diagram: { name: string; mermaid(): string; close(): void } | null;
    /** Opens a diagram by catalog id or a mockup alias (`class`); false when there is no such diagram. */
    showDiagram(id: string): boolean;
    /** The stage has a code pane, which the Editor tab shows. */
    code: boolean;
}

export interface RigChrome {
    nav(action: NavAction): void;
    /** Compass rotation in degrees (0 faces north). */
    heading: number;
    /** 0 is the flat map, 1 is full 3D. */
    depth: number;
    /**
     * The zoom, 0 (farthest: the flat map, the track's top) to 1 (nearest: 3D, the track's bottom): the rail's knob
     * (mockup 3727). Until the stage publishes it, the knob reads `depth`.
     */
    zoom?: number;
    /**
     * A press on the track: fly to the distance the point `fromTop` (0 the flat map, 1 3D) stands for, the inverse of
     * `zoom`. Absent ⇒ the rail steps the rig through its nav instead.
     */
    track?(fromTop: number): void;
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
    /** The ONE Flat / 3D switch (the knowledge view's). */
    flat: boolean;
    setFlat(flat: boolean): void;
    /** Switches the view (a camera id: 'list', 'system', 'graph'…); false when that view is not available here. */
    showView(id: string): boolean;
    /** WebGL is missing: the 3D world cannot draw (the List view still can); the HUD says so. */
    noWebgl: boolean;
    /** Colour by a mockup preset (changes | tests | risk | agent); false when the id is unknown. */
    colourBy(id: string): boolean;
    /** Building height by a mockup metric (lines | parts | changes); false when the id is unknown. */
    heightBy(id: string): boolean;
    /** Ask a question (a question id or a mockup alias: cleanup, missing); false when the id is unknown. */
    ask(id: string): boolean;
    /** When each review run started (ms since epoch): the timeline's flags. */
    reviewMarks: readonly number[];
    /** The live review run's workers (P7.1): the shell stands them in the World as crew. Null when no run is live. */
    reviewCrew: ReviewCrewRun | null;
    /** Pinpoint a screenshot; absent when the source cannot. */
    pinpoint: ((file: Blob) => void) | undefined;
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
