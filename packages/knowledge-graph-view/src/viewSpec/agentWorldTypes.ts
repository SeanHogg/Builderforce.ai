/** World shell inputs for the web and editor, including destinations, activity, review status and replay. */
import type { ReactNode } from 'react';
import type { CanvasRoomDesign, RoomFurniture, RoomFurnitureModel } from '@builderforce/creation-canvas-contract';
import type { ReadModelFile } from '@builderforce/stage3d';
import type { RoomView } from '../roomDesigner/roomView';
import type { ObjectViewModel } from './objectViewModel';
import type { AgentWorldCopy } from './agentWorldCopyTypes';
import type { RecordedReplay } from './recordedReplay';
import type { WorldBuild } from './build/worldBuild';
import type { WorldEditing, WorldObjectPlacement } from './worldEditing';
import type { InteriorSource } from './interior/interiorSource';
import type { WorldNotice } from './worldNotices';
import type { WorldSessions } from './sessions/worldSessions';
import type { FocusTab } from './usePanelFront';
import type { WorldSession, WorldViewsPlace } from './useSessionDetails';
import type { WorldBrain } from './HeaderBrain';
import type { WorldFullScreen } from './WorldNavRail';
import type { WorldSpot, WorldVisit } from './useWorldVisit';
import type { TownFacts, WorldTown } from './worldTowns';
import type { WorldPlaceView } from './places/worldPlaceView';

export const AGENT_WORLD_TABS = ['needsYou', 'sessions', 'systems', 'map', 'chats', 'agents', 'selected', 'editor', 'reviews', 'changes'] as const;
export type AgentWorldTab = (typeof AGENT_WORLD_TABS)[number];

/** The App kiosk's tabs (mockup: Preview, Files, Voice and media, Versions, Agent, Train, State). */
export const APP_TABS = ['preview', 'files', 'media', 'versions', 'agent', 'train', 'state'] as const;

/**
 * Per-place tabs (§4.7). Opening a place switches to one of these. `room` is the HQ's Room design: it opens in the ONE object
 * panel (Design mode), never in the drawer, so it has no place-bar tab.
 */
export const PLACE_TABS = ['room', 'tests', 'patterns', 'api', 'domains', 'fix', 'simulate', ...APP_TABS] as const;
export type PlaceTab = (typeof PLACE_TABS)[number];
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
    /** What the person should do first (already translated), said by the site sign in place of the status' own words. */
    guidance?: { title: string; body: string };
}

export const REPLAY_MODES = ['live', 'commit', 'range'] as const;
export type ReplayMode = (typeof REPLAY_MODES)[number];

export interface ReplaySelection {
    mode: ReplayMode;
    commit?: string;
    from?: string;
    to?: string;
}

export type { AgentWorldCopy } from './agentWorldCopyTypes';

/**
 * What a place stands as in the world (the design's PLACES, M:1096). Each kind is ONE entry of the place registry
 * (`stage/world/placeRegistry.ts`), which says the layer that draws it: `site` (a lot), `card` (a flat object), `hq`, `board`
 * and the `app` / `insights` / `terminal` kiosks are drawn by `stage/world/hq|board|kiosk|lots`; every other kind is a
 * landmark of `stage/world/landmarks` (`model`, `scene`, `world3d` and `game` are creations on their plinths).
 */
export type AgentWorldLandmark = 'site' | 'model' | 'card' | 'hq' | 'board' | 'app' | 'insights' | 'terminal'
    | 'launch' | 'gate' | 'office' | 'sources' | 'depot' | 'testlab' | 'gateway' | 'workshop' | 'ops' | 'knowledge' | 'data'
    | 'scene' | 'world3d' | 'game'
    /** The connector docks, each its own landmark (the web Canvas's Files, Outline, Environments, Miro, Social, Paid media). */
    | 'files' | 'outline' | 'environments' | 'miro' | 'social' | 'ads'
    /** On the field: a fenced area that holds objects, and ink drawn on the ground. */
    | 'frame' | 'ink'
    /** A town, and a building in one (`worldTowns.ts`). */
    | 'town' | 'townPlace';

export interface AgentWorldRow {
    /** A town's or its building's own facts (`townRows`). Absent ⇒ it is neither. */
    town?: TownFacts;
    /** Where a person put it on the ground. Absent ⇒ its layer's own slot. */
    object?: WorldObjectPlacement;
    /** Where the workspace's layout has it, design units (`rowsAsLaid`; never a host's to give). Absent ⇒ where the design has it. */
    laid?: { readonly x: number; readonly z: number };
    /** A website's address: its lot sign says "Running · {url}" while it runs. */
    url?: string;
    /** A 3D model's own file: it stands on its plinth, read with the room's `readModel`. Absent ⇒ the plinth's usual figure. */
    model?: RoomFurnitureModel;
    landmark?: AgentWorldLandmark;
    id: string;
    title: string;
    detail?: string;
    /** A person row that is the viewer: their plate reads "you". */
    you?: boolean;
    /** What this person last sent: a new line shows as a brief bubble over them. */
    said?: string;
    /** The place or piece this person stands at (an agent's `focus`). Absent ⇒ a seat, or the crowd. */
    at?: string;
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
    /** What was recorded, replayed by date beside Live and the commits (needs `rewind`). Absent ⇒ the timeline offers no dates. */
    recorded?: RecordedReplay;
    onAnswer?: (decision: import('@builderforce/agent-world/stage').AskDecision) => Promise<void>;
    /**
     * Pause (`paused: true`) or resume an agent's run at its next step boundary: the host maps the agent to its run key and calls the
     * run store's `setRunPaused`. Absent ⇒ the world offers no Pause chip.
     */
    onPause?: (agentId: string, paused: boolean) => void;
    /** Whether the host has a run to hold behind this agent (a launcher-workforce agent has none). Absent ⇒ every working agent. */
    canPause?: (agentId: string) => boolean;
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
    /** Whether the drawer starts open. Absent ⇒ open, except where it would cover the site's guidance (a narrow screen). */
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
    /** A host panel is open over the whole World: the first-visit coach waits until it is gone. Absent ⇒ nothing covers it. */
    covered?: boolean;
    focusTab?: FocusTab;
    asks?: readonly AgentWorldRow[];
    chats?: readonly (AgentWorldRow & { watching?: boolean })[];
    agents?: readonly AgentWorldRow[];
    selected?: AgentWorldRow | null;
    reviews?: readonly AgentWorldRow[];
    changes?: readonly AgentWorldRow[];
    /** The places that stand in the world, each an object to click (the header search finds them too); never listed in a menu. */
    places?: readonly AgentWorldRow[];
    /** The towns and the places that stand in them, each place opened by its own `open`. Absent ⇒ no town stands. Keep it between renders. */
    towns?: readonly WorldTown[];
    /** The host's page open in the left panel, over the world: a town's place, or any other. Absent ⇒ none is. */
    place?: WorldPlaceView | undefined;
    /** Host-rendered menu tab bodies (the change tree, the roster). A host's place is never one: it opens in `objectView`. */
    tabPanels?: Partial<Record<AgentWorldTab, ReactNode>>;
    /** How many requests the host lists in its own `tabPanels.needsYou`: added to the agents' asks in the count. */
    hostNeedsCount?: number;
    /** Object panel bodies for places. The embedded stage supplies its own graph panels. */
    placePanels?: Partial<Record<PlaceTab, ReactNode>>;
    onPlace?: (id: string) => void;
    /** Header site name. Not a status chip. */
    siteName?: string;
    onSearch?: (query: string) => void;
    /** A More item the shell cannot run itself (review, theme); absent ⇒ the item says it is not wired here. */
    onMore?: (id: string) => void;
    /** World HUD bits the host already knows. The shell does not invent them. */
    hud?: { breadcrumb?: string; question?: string; colourBy?: string; height?: string };
    /** The bar at the bottom centre where no session is entered; with one it is the session's (`WorldSession.tools`). */
    tools?: ReactNode;
    notInView?: number;
    /** The host can replace the default five methodology stages (§13) What's where goes to. No header lists them: the menu's towns do. */
    stages?: readonly WorldStage[];
    onStage?: (id: string) => void;
    /** The host's menu asks to visit a town, or the whole World: the camera flies there once per ask, and `onVisited` says so. */
    visit?: WorldVisit;
    onVisited?: (nonce: number) => void;
    /** The town or place the person is at, by the host's ONE record of it: the breadcrumb says it. Absent or null ⇒ over the whole World. */
    spot?: WorldSpot | null;
    /** A sign, a building or the breadcrumb asks for a visit (null ⇒ the whole World): the host records it and answers with `visit`. */
    onVisit?: (target: string | null) => void;
    /** The camera came to rest off the town's ground, or a session was entered: the person is at `spot` no longer. */
    onLeftTown?: () => void;
    /** Projects the person owns; the header's project menu lists them. */
    projects?: readonly { id: string; title: string; current?: boolean }[];
    workspacePicker?: { label: string; projectLabel: string; open(): void };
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
    /** The HQ's room design and its ONE writer (the host's room designer). Absent ⇒ the stand-up room; no `onChange` ⇒ read-only. */
    room?: WorldRoom;
    /** Lets a person arrange the placed objects on the ground (`AgentWorldRow.object`). Absent ⇒ the World only shows and opens places. */
    editing?: WorldEditing;
    /** What places are made of, so a person can go inside one. Keep it between renders. Absent ⇒ places only open. */
    interior?: InteriorSource;
    /** The person's sessions, each an area on the ground (`worldHostContract.tsx`). Absent ⇒ no areas and no All sessions tab. */
    sessions?: WorldSessions;
    /** Where the workspace has things on the ground, and Build while it is on. Keep it between renders. Absent ⇒ everything stands as designed. */
    build?: WorldBuild;
    /**
     * Who draws the header row (`WorldHeader` in both). 'shell' (the default): the shell does, with its own project menu. A host
     * whose page has the header passes `{ tools }`: the shell draws no row and portals what only the World knows (where you are,
     * what needs you) into that element. `tools: null` while the host's mount is not attached ⇒ nothing yet.
     */
    header?: WorldHeaderHost;
    /** What the World has to tell, over its stage (`worldHostContract.tsx`). */
    notices?: readonly WorldNotice[];
    /** The product's mark, in the shell's own header: pressed, it shows the whole World. */
    logo?: ReactNode;
    /** The session's own parts of the shell's header: saved and people (Share is the session's, `WorldSession.share`). */
    controls?: ReactNode;
    /** The session this World is of: its name in the location, its details in the left panel, its tools at the bottom centre. */
    session?: WorldSession;
    /** Where a bar over the whole World takes the Views menu; with a session it is the session's (`WorldSession.views`). Absent ⇒ on the right edge. */
    viewsPlace?: WorldViewsPlace | undefined;
    /** Told what opens the World's own search while it is on show, and null when it goes: for a Search outside it. Keep it between renders. */
    onSearchReady?: ((open: (() => void) | null) => void) | undefined;
    /** The header's Brain button (the shell's own header only). */
    brain?: WorldBrain;
    /** The page's full screen, in the view controls. */
    fullScreen?: WorldFullScreen;
    /** Why something is not offered, where a person looks for it: in the More menu, and in the timeline's list of times. */
    absent?: { more?: ReactNode; timeline?: ReactNode };
    /** Full views' content. */
    board?: ReactNode;
    connectHosts?: readonly ConnectHost[];
    onConnect?: (id: string) => void;
    consolidation?: readonly import('./consolidationMap').ConsolidationRow[];
}

export type LibraryAction = 'open' | 'new' | 'share';

/** See `AgentWorldSurfaceProps.header`. */
export type WorldHeaderHost = 'shell' | {
    tools: HTMLElement | null;
    /** Where what needs you stands, when it is not beside the location. Null while it is not attached. */
    needs?: HTMLElement | null;
    /** Where a phone's Search stands. */
    search?: HTMLElement | null;
};

export interface WorldBudget { spent: number; cap: number; period: 'day' | 'month' }

/** A tool agents can come from; its words are copy keys, so every locale names it. */
export interface ConnectHost { id: string; titleKey: keyof AgentWorldCopy; tagKey: keyof AgentWorldCopy; detailKey: keyof AgentWorldCopy; /** Absent ⇒ built in, nothing to connect. */ connectable?: boolean }

export { DEVICES, type Device, type ObjectReadings, type ObjectViewModel } from './objectViewModel';

/** See `AgentWorldSurfaceProps.room`. Design mode moves, turns and removes furniture through `onChange`. */
export interface WorldRoom {
    design: CanvasRoomDesign;
    onChange?: (next: CanvasRoomDesign) => void;
    /** A piece's name in the host's words (its grip and tooltip). Absent ⇒ the copy's "Furniture". */
    pieceName?: (piece: RoomFurniture) => string;
    /**
     * The ONE picked piece (the mockup's `ui.piece`), shared by the stage and the host's Room design tab: a piece picked in the
     * world shows in the tab's Selected section, and one the tab picks (or adds) is picked in the world. Absent ⇒ the stage's own.
     */
    picked?: string | null;
    /** The stage picked a piece, or let go of it (null). */
    onPick?: (id: string | null) => void;
    /** Reads an uploaded model's file with the host's credentials. Keep it between renders. Absent ⇒ a model is its box. */
    readModel?: ReadModelFile;
    /** Why a model's file cannot be shown, in the Room design tab's words (`refusalText`); null for an error it has no words for. Keep it between renders. */
    modelProblem?: (error: unknown) => string | null;
    /** The level on show and the piece a person is inside of (`useRoomView`), shared with the Room design tab. Absent ⇒ the whole building. */
    view?: RoomView;
}

export interface WorldStage {
    id: string;
    title: string;
    current?: boolean;
    ready?: boolean;
}
