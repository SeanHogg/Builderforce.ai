/** World shell inputs for the web and editor, including destinations, activity, review status and replay. */
import type { ReactNode } from 'react';

export const AGENT_WORLD_TABS = ['needsYou', 'chats', 'agents', 'selected', 'editor', 'reviews', 'changes', 'places'] as const;
export type AgentWorldTab = (typeof AGENT_WORLD_TABS)[number];

/** The App kiosk's tabs (mockup: Preview, Files, Voice and media, Versions, Agent, Train, State). */
export const APP_TABS = ['preview', 'files', 'media', 'versions', 'agent', 'train', 'state'] as const;
export type AppTab = (typeof APP_TABS)[number];

/** Per-place tabs inside Places (§4.7). Opening a place switches to one of these. */
export const PLACE_TABS = ['room', 'tests', 'patterns', 'api', 'domains', 'fix', 'simulate', ...APP_TABS] as const;
export type PlaceTab = (typeof PLACE_TABS)[number];

export type PlaceGroupId = 'city' | 'hq' | 'app';
/** The place bar shows only the group of the place you are at (mockup line 652). */
export const PLACE_GROUPS: readonly { id: PlaceGroupId; labelKey: keyof AgentWorldCopy; tabs: readonly PlaceTab[] }[] = [
    { id: 'city', labelKey: 'groupCity', tabs: ['tests', 'patterns', 'api', 'domains', 'fix', 'simulate'] },
    { id: 'hq', labelKey: 'groupHq', tabs: ['room'] },
    { id: 'app', labelKey: 'groupApp', tabs: APP_TABS },
];

export function placeGroupOf(tab: PlaceTab): PlaceGroupId {
    return PLACE_GROUPS.find(group => group.tabs.includes(tab))?.id ?? 'city';
}

/** Full views: opened in the drawer, wide, from More and the header. */
export const FULL_VIEWS = ['board', 'connect', 'whatsWhere', 'designDoc'] as const;
export type FullView = (typeof FULL_VIEWS)[number];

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
    tabEditor: string;
    placeRoom: string;
    placeTests: string;
    placePatterns: string;
    placeApi: string;
    placeDomains: string;
    placeFix: string;
    placeSimulate: string;
    search: string;
    more: string;
    modeGroup: string;
    modeLook: string;
    modeWalk: string;
    modeDesign: string;
    modeLookHint: string;
    modeWalkHint: string;
    modeDesignHint: string;
    projectMenu: string;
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
    emptyEditor: string;
    watch: string;
    notInView: string;
    approve: string;
    deny: string;
    answer: string;
    answerFailed: string;
    askInChat: string;
    plateLead: string;
    plateActiveChat: string;
    plateVsCodeChat: string;
    plateHostChat: string;
    plateHostAcp: string;
    plateHostWorkforce: string;
    plateYou: string;
    plateHere: string;
    askPillQuestion: string;
    askPillApproval: string;
    askVerbQuestion: string;
    askVerbApproval: string;
    askCompactLabel: string;
    signWebsite: string;
    signRunning: string;
    signStopped: string;
    signFiles: string;
    signAgentHere: string;
    signAgentsHere: string;
    signExpandRun: string;
    signExpand: string;
    signInPanel: string;
    siteLod: string;
    siteLodLevel: string;
    focusChat: string;
    showChat: string;
    hideChat: string;
    backToAllChats: string;
    acceptStart: string;
    veilLoadingTitle: string;
    veilLoadingBody: string;
    veilEmptyTitle: string;
    veilEmptyBody: string;
    veilFailedTitle: string;
    veilFailedBody: string;
    veilDetails: string;
    needsYouCount: string;
    replayingCommit: string;
    backToLive: string;
    replaySource: string;
    compareCommits: string;
    brand: string;
    pinpoint: string;
    pinpointToast: string;
    views: string;
    /** The label of the header tools (Views, Search, More) when they sit in a host's page header. */
    headerTools: string;
    diagrams: string;
    projectHeading: string;
    sitesHeading: string;
    library: string;
    openLibrary: string;
    newProject: string;
    share: string;
    saved: string;
    stagesHeading: string;
    whatsWhere: string;
    whatsWhereLead: string;
    whatsWhereSearch: string;
    whatsWhereWas: string;
    whatsWhereNow: string;
    connectAgent: string;
    connectLead: string;
    timelineWaiting: string;
    timelineReview: string;
    pinpointTooLarge: string;
    connectBuilderforceTitle: string;
    connectBuilderforceTag: string;
    connectBuilderforceDetail: string;
    connectClaudeTitle: string;
    connectClaudeTag: string;
    connectClaudeDetail: string;
    connectMcpTitle: string;
    connectMcpTag: string;
    connectMcpDetail: string;
    connectExtensionsTitle: string;
    connectExtensionsTag: string;
    connectExtensionsDetail: string;
    connectWorkforcesTitle: string;
    connectWorkforcesTag: string;
    connectWorkforcesDetail: string;
    connect: string;
    board: string;
    designDoc: string;
    theme: string;
    review: string;
    reviewAll: string;
    flatMap: string;
    threeD: string;
    fit: string;
    colourBy: string;
    height: string;
    openOnGithub: string;
    backToCity: string;
    insideSite: string;
    diagramOn: string;
    copyMermaid: string;
    copiedMermaid: string;
    focusedOn: string;
    clearFocus: string;
    home: string;
    navGroup: string;
    navNorth: string;
    navOut: string;
    navIn: string;
    navTrack: string;
    /** The zoom track's spoken value; {n} is 0 (the flat map) to 100 (nearest). */
    navZoomLevel: string;
    /** The control column before the stage publishes its camera. */
    navPending: string;
    navReset: string;
    navFlat: string;
    nav3d: string;
    navHelp: string;
    coachTitle: string;
    coachStep1Title: string;
    coachStep1: string;
    coachStep2Title: string;
    coachStep2: string;
    coachStep3Title: string;
    coachStep3: string;
    coachProgress: string;
    coachNext: string;
    coachDone: string;
    coachSkip: string;
    noWebgl: string;
    notWired: string;
    object: string;
    play: string;
    publish: string;
    address: string;
    openNewTab: string;
    fullScreen: string;
    exitFullScreen: string;
    device: string;
    deviceDesktop: string;
    deviceTablet: string;
    devicePhone: string;
    selectToEdit: string;
    problems: string;
    terminal: string;
    resize: string;
    addressStarting: string;
    addressStopped: string;
    addressSaved: string;
    notRunning: string;
    notRunningHint: string;
    startingVeil: string;
    selectChip: string;
    openInEditor: string;
    objectNote: string;
    back: string;
    subAgent: string;
    subObject: string;
    subEvents: string;
    eventsNote: string;
    editorFiles: string;
    fromGithub: string;
    srcHint: string;
    budget: string;
    budgetOf: string;
    budgetToday: string;
    budgetMonth: string;
    liveBehind: string;
    liveJumpBack: string;
    replaySpeed: string;
    groupCity: string;
    groupHq: string;
    groupApp: string;
    appPreview: string;
    appFiles: string;
    appMedia: string;
    appVersions: string;
    appAgent: string;
    appTrain: string;
    appState: string;
    hiddenInWorld: string;
    stageIdea: string;
    stageIdeaDesc: string;
    stageMake: string;
    stageMakeDesc: string;
    stageRun: string;
    stageRunDesc: string;
    stageMeasure: string;
    stageMeasureDesc: string;
    stageReach: string;
    stageReachDesc: string;
    /** The interaction grammar's action chips and badge verbs (`stage/interaction/affordances.ts`). */
    actEnter: string;
    actOpen: string;
    actCode: string;
    actWho: string;
    actReview: string;
    actRun: string;
    actStop: string;
    actPublish: string;
    actChat: string;
    actAnswer: string;
    actFollow: string;
    actFollowing: string;
    actPause: string;
    actResume: string;
    actTurnLeft: string;
    actTurnRight: string;
    actRemove: string;
    /** A handle badge's accessible name; {name} is the object, {verb} its primary action. */
    handleLabel: string;
    /** The tooltip's line after the verb. */
    handleHint: string;
    /** The floating action bar's accessible name. */
    actionBar: string;
    /** A Design-mode drag grip's accessible name; {name} is the piece. */
    gripLabel: string;
}

/**
 * What a place stands as in the world (the design's PLACES, M:1096). `site` (a lot), `card` (a flat object), `hq`, `board`
 * and the `app` / `insights` / `terminal` kiosks are drawn by `stage/world/hq|board|kiosk|lots`; every other kind is a
 * landmark of `stage/world/landmarks` (`model`, `scene`, `world3d` and `game` are creations on their plinths).
 */
export type AgentWorldLandmark = 'site' | 'model' | 'card' | 'hq' | 'board' | 'app' | 'insights' | 'terminal'
    | 'launch' | 'gate' | 'office' | 'sources' | 'depot' | 'testlab' | 'gateway' | 'workshop' | 'ops' | 'knowledge' | 'data'
    | 'scene' | 'world3d' | 'game';

export interface AgentWorldRow {
    /** A website's address: its lot sign says "Running · {url}" while it runs. */
    url?: string;
    landmark?: AgentWorldLandmark;
    id: string;
    title: string;
    detail?: string;
    /** A person row that is the viewer: their plate reads "you". */
    you?: boolean;
    /** What this person last sent: a new line shows as a brief bubble over them. */
    said?: string;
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
    /** The live world as it was at `at` (ms): scrubbing the timeline rebuilds it. Absent ⇒ a scrub only moves the cursor. */
    rewind?: (at: number) => import('@builderforce/agent-world/stage').WorldActivityState & { files?: readonly { ts: number; seq: number; agentId: string; path: string }[] };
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
    /** A More item the shell cannot run itself (review, theme); absent ⇒ the item says it is not wired here. */
    onMore?: (id: string) => void;
    /** World HUD bits the host already knows. The shell does not invent them. */
    hud?: { breadcrumb?: string; question?: string; colourBy?: string; height?: string };
    /** Web only: the prompt at the bottom centre. */
    prompt?: ReactNode;
    notInView?: number;
    /** The host can replace the default five methodology stages (§13). */
    stages?: readonly WorldStage[];
    onStage?: (id: string) => void;
    /** Projects the person owns; the header's project menu lists them. */
    projects?: readonly { id: string; title: string; current?: boolean }[];
    onProject?: (id: string) => void;
    onLibrary?: (action: LibraryAction) => void;
    /** Pinpoint: a screenshot finds its code. Absent ⇒ the stage's pinpoint, else a toast explains it. */
    onPinpoint?: () => void;
    /** Host-owned What's where targets (`open:APP`, `insights:health`, `host:web`); true when the host took it. */
    onGo?: (target: string) => boolean;
    onOpenOnGithub?: (selection: ReplaySelection) => void;
    /** The workforce budget meter in the timeline. Absent ⇒ no meter. */
    budget?: WorldBudget;
    /** The branch replayed commits come from ("From GitHub · {branch}"). */
    branch?: string;
    /** The hub's events, one JSON object per line (Selected → Events). */
    events?: readonly string[];
    /** The Editor's file tree (host-rendered). */
    editorTree?: ReactNode;
    /** An opened website, app, game or document (object mode). */
    objectView?: ObjectViewModel;
    /**
     * The host's own opened object (its header, toolbar and body, e.g. the web Canvas's app panel). It fills the Selected tab
     * on its own, with no Agent / Object / Events strip, the way the mockup's object mode does. Absent ⇒ the Selected sub-tabs.
     */
    objectPanel?: ReactNode;
    /**
     * Who draws the header row. 'shell' (the default): the shell's own WorldHeader (brand, project, stages, tools). A host whose
     * page already has a header passes `{ tools }`: the shell draws no header row and portals its tools (Views, Search with
     * Pinpoint, More) into that element. `tools: null` while the host's mount is not attached ⇒ no tools yet.
     */
    header?: WorldHeaderHost;
    /** Full views' content. */
    board?: ReactNode;
    connectHosts?: readonly ConnectHost[];
    onConnect?: (id: string) => void;
    consolidation?: readonly import('./consolidationMap').ConsolidationRow[];
}

export type LibraryAction = 'open' | 'new' | 'share';

/** See `AgentWorldSurfaceProps.header`. */
export type WorldHeaderHost = 'shell' | { tools: HTMLElement | null };

export interface WorldBudget { spent: number; cap: number; period: 'day' | 'month' }

/** A tool agents can come from; its words are copy keys, so every locale names it. */
export interface ConnectHost { id: string; titleKey: keyof AgentWorldCopy; tagKey: keyof AgentWorldCopy; detailKey: keyof AgentWorldCopy; /** Absent ⇒ built in, nothing to connect. */ connectable?: boolean }

export const DEVICES = ['desktop', 'tablet', 'phone'] as const;
export type Device = (typeof DEVICES)[number];

/** Object mode: what is open and the host's actions on it. The panel only calls these; the host authorizes. */
export interface ObjectViewModel {
    title: string;
    /** What it is (Website, App, Game, Document): the tag beside the title. */
    kind?: string;
    url?: string;
    updated?: string;
    running: boolean;
    /** Coming up: the run control waits and the address says Starting. */
    starting?: boolean;
    /** Whether it runs at all. Absent ⇒ it runs when the host can play or stop it; one that does not is Saved, with no veil. */
    runnable?: boolean;
    /** The element picked under Select to edit (`h1`), shown before the chip's hint. */
    selection?: string;
    /** Opens the picked element's file in the ONE Editor. Absent ⇒ the chip's button is disabled. */
    onOpenInEditor?: () => void;
    body: ReactNode;
    problems?: ReactNode;
    problemCount?: number;
    terminal?: ReactNode;
    onRun?: () => void;
    onStop?: () => void;
    onPublish?: () => void;
    onSelectToEdit?: (on: boolean) => void;
    onClose: () => void;
}

export interface WorldStage {
    id: string;
    title: string;
    current?: boolean;
    ready?: boolean;
}
