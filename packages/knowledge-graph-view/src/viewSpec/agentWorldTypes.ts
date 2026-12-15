/** World shell inputs for the web and editor, including destinations, activity, review status and replay. */
import type { ReactNode } from 'react';

export const AGENT_WORLD_TABS = ['needsYou', 'chats', 'agents', 'selected', 'reviews', 'changes', 'places'] as const;
export type AgentWorldTab = (typeof AGENT_WORLD_TABS)[number];

/** Per-place tabs inside Places (§4.7). Opening a place switches to one of these. */
export const PLACE_TABS = ['room', 'tests', 'patterns', 'api', 'domains', 'fix', 'simulate', 'app'] as const;
export type PlaceTab = (typeof PLACE_TABS)[number];

export function isPlaceTab(value: string): value is PlaceTab {
    return (PLACE_TABS as readonly string[]).includes(value);
}

export const SITE_STATUSES = [
    'loading', 'idle', 'empty', 'not-here', 'error', 'load-failed', 'stale', 'refreshFailed', 'layout-pending', 'view-crashed', 'ready',
] as const;
export type SiteStatus = (typeof SITE_STATUSES)[number];

/** Folded review/load status for the construction sign. See the file comment. */
export interface SiteSignState {
    status: SiteStatus;
    canSeed?: boolean;
    /** "Now: {phase}" while loading. */
    phase?: string;
    /** Construction step name (Count, Read and save, Judge, …). */
    step?: string;
    filesDone?: number;
    filesTotal?: number;
    rate?: string;
    eta?: string;
    /** Loading has been slow (>10s): offer copy diagnostics. */
    slow?: boolean;
}

export const REPLAY_MODES = ['live', 'commit', 'range'] as const;
export type ReplayMode = (typeof REPLAY_MODES)[number];

export interface ReplaySelection {
    mode: ReplayMode;
    commit?: string;
    from?: string;
    to?: string;
}

export interface AgentWorldCopy {
    aria: string;
    openPanel: string;
    closePanel: string;
    close: string;
    tabNeedsYou: string;
    tabChats: string;
    tabAgents: string;
    tabSelected: string;
    tabReviews: string;
    tabChanges: string;
    tabPlaces: string;
    placeRoom: string;
    placeTests: string;
    placePatterns: string;
    placeApi: string;
    placeDomains: string;
    placeFix: string;
    placeSimulate: string;
    placeApp: string;
    search: string;
    more: string;
    live: string;
    commit: string;
    range: string;
    commitId: string;
    from: string;
    to: string;
    signTitle: string;
    files: string;
    rate: string;
    eta: string;
    now: string;
    loading: string;
    idle: string;
    empty: string;
    notHere: string;
    error: string;
    loadFailed: string;
    stale: string;
    refreshFailed: string;
    layoutPending: string;
    viewCrashed: string;
    ready: string;
    retry: string;
    run: string;
    reviewFolder: string;
    useServer: string;
    copyDiagnostics: string;
    backToWorld: string;
    stop: string;
    emptyNeedsYou: string;
    emptyChats: string;
    emptyAgents: string;
    emptySelected: string;
    emptyReviews: string;
    emptyChanges: string;
    emptyPlaces: string;
    watch: string;
    notInView: string;
    approve: string;
    deny: string;
    answer: string;
    answerFailed: string;
    focusChat: string;
    showChat: string;
    hideChat: string;
    backToAllChats: string;
    acceptStart: string;
}

export interface AgentWorldRow {
    landmark?: 'site' | 'model' | 'card';
    id: string;
    title: string;
    detail?: string;
}

/** Structural ViewSpec focus. Hosts pass the agent-tools spec; this package does not import it. */
export interface ViewSpecShellFocus {
    chat?: string | { id: string; watch?: boolean };
    agents?: readonly string[] | { ids?: readonly string[]; focus?: string };
    replay?: ReplaySelection;
}

function isIdList(value: unknown): value is readonly string[] {
    return Array.isArray(value);
}

export function focusFromViewSpec(spec: ViewSpecShellFocus | null | undefined): {
    chats: Array<AgentWorldRow & { watching?: boolean }>;
    agents: AgentWorldRow[];
    replay?: ReplaySelection;
    initialTab: AgentWorldTab;
} {
    if (!spec) return { chats: [], agents: [], initialTab: 'needsYou' };
    const chats: Array<AgentWorldRow & { watching?: boolean }> = [];
    const chat = spec.chat;
    if (typeof chat === 'string' && chat) chats.push({ id: chat, title: chat, watching: true });
    else if (chat && typeof chat === 'object' && chat.id) chats.push({ id: chat.id, title: chat.id, watching: chat.watch === true });
    const agents: AgentWorldRow[] = [];
    const raw = spec.agents;
    if (isIdList(raw)) {
        for (const id of raw) if (id) agents.push({ id, title: id });
    } else if (raw && typeof raw === 'object') {
        const ids = isIdList(raw.ids) ? raw.ids.filter((id) => id.length > 0) : [];
        for (const id of ids) agents.push({ id, title: id });
        if (raw.focus && !ids.includes(raw.focus)) agents.unshift({ id: raw.focus, title: raw.focus });
    }
    const mode = spec.replay?.mode;
    const replay = mode === 'live' || mode === 'commit' || mode === 'range' ? spec.replay : undefined;
    const initialTab: AgentWorldTab = chats.length > 0 ? 'chats' : agents.length > 0 ? 'agents' : 'needsYou';
    return { chats, agents, ...(replay ? { replay } : {}), initialTab };
}

export interface AgentWorldSurfaceProps {
    people?: readonly AgentWorldRow[];
    /** Agents already shown by a host-provided Agents panel. The shared list shows the remaining agents. */
    listedAgentIds?: readonly string[];
    worldState?: import('@builderforce/agent-world/stage').WorldActivityState & {
        files?: readonly { ts: number; seq: number; agentId: string; path: string }[];
    };
    replayHistory?: (commits: readonly import('../sourceTypes').Commit[]) => import('@builderforce/agent-world/stage').WorldActivityState;
    onAnswer?: (decision: import('@builderforce/agent-world/stage').AskDecision) => Promise<void>;
    copy?: Partial<AgentWorldCopy>;
    /** The world. Opening a tab never unmounts this. */
    stage?: ReactNode;
    /**
     * Review/load status, folded by the host. Documented because the state machine
     * is outside this package's `viewSpec/` tree (and stage files must not be edited).
     */
    site?: SiteSignState;
    onSiteAction?: (action: string) => void;
    replay?: ReplaySelection;
    onReplay?: (next: ReplaySelection) => void;
    initialTab?: AgentWorldTab;
    initiallyOpen?: boolean;
    widePanel?: boolean;
    stageLabels?: import('../labels').KnowledgeGraphLabels;
    onTab?: (tab: AgentWorldTab) => void;
    /**
     * Host ask to show a tab (a run's changes, an opened place). Identity must change
     * only when the host wants the drawer to move — a new object every render would lock the tab.
     */
    /** Whether the shell can take keyboard shortcuts. */
    interactive?: boolean;
    focusTab?: { tab: AgentWorldTab; nonce: number };
    asks?: readonly AgentWorldRow[];
    chats?: readonly (AgentWorldRow & { watching?: boolean })[];
    agents?: readonly AgentWorldRow[];
    selected?: AgentWorldRow | null;
    reviews?: readonly AgentWorldRow[];
    changes?: readonly AgentWorldRow[];
    places?: readonly AgentWorldRow[];
    /** Host-rendered tab bodies (the change tree, the canvas places). */
    tabPanels?: Partial<Record<AgentWorldTab, ReactNode>>;
    /** Bodies for the per-place tabs. Absent ⇒ the place list. */
    placePanels?: Partial<Record<PlaceTab, ReactNode>>;
    onPlace?: (id: string) => void;
    /** Header site name. Not a status chip. */
    siteName?: string;
    onSearch?: (query: string) => void;
    /** More is omitted until a host has a menu — a button that opens nothing is not a control. */
    onMore?: () => void;
    /** World HUD bits the host already knows. The shell does not invent them. */
    hud?: { breadcrumb?: string; question?: string; colourBy?: string; height?: string };
    /** Web only: the prompt at the bottom centre. */
    prompt?: ReactNode;
    notInView?: number;
}
