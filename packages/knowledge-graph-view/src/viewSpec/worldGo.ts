/** Where a "go to" target leads (What's where rows, stages): one prefix table, the mockup's goTo vocabulary. */
import { AGENT_WORLD_TABS, FULL_VIEWS, isPlaceTab, type AgentWorldTab, type FullView, type PlaceTab } from './agentWorldTypes';
import { DEFAULT_STAGES } from './worldMenus';
import type { GraphChrome, RigChrome, SceneChrome } from './worldGraph';

export interface GoContext {
    choose(tab: AgentWorldTab): void;
    openPlace(id: string): void;
    openFull(view: FullView): void;
    focusSearch(): void;
    graph: GraphChrome | null;
    rig: RigChrome | null;
    scene: SceneChrome | null;
    /** Opens the timeline's replay source picker. */
    openSource(): void;
    /** Opens a header menu by its mockup id (`proj`, `q`); false when there is none here. */
    openMenu(id: string): boolean;
    pickStage(id: string): void;
    /** Runs a More item the host owns (`keepNow`). */
    more: ((id: string) => void) | undefined;
    /** Host-owned targets (`open:APP`, `insights:health`, `host:web`, a `pop:` menu the host draws); true when the host took it. */
    host: ((target: string) => boolean) | undefined;
    /** The host takes world places (HQ, the Terminal kiosk, a website); absent ⇒ they are not reachable here. */
    hasPlace(id: string): boolean;
    /**
     * The host's world place standing as a landmark (the mockup's `place:APP` → the row whose landmark is `app`), so a go-to
     * opens the object in the world the person would click; absent or undefined ⇒ the shell's own alias, else the host.
     */
    landmarkPlace?(landmark: string): string | undefined;
    hasEditor: boolean;
    hasBoard: boolean;
}

/** The mockup's tab ids where they differ from the shell's. */
const TAB_ALIASES: Readonly<Record<string, AgentWorldTab | PlaceTab>> = { needs: 'needsYou', agent: 'selected', 'app-files': 'files' };
const PANEL_VIEWS: Readonly<Record<string, FullView>> = { whats: 'whatsWhere', design: 'designDoc', connect: 'connect', board: 'board' };
/** The mockup's view ids where the camera is named differently. */
const VIEW_CAMERAS: Readonly<Record<string, string>> = { world: 'transit', mind: 'map' };

/** The shell's own tab for a mockup place, when the host has no object in the world standing as it. */
const PLACE_ALIASES: Readonly<Record<string, AgentWorldTab | PlaceTab>> = {
    TESTLAB: 'tests', GATEWAY: 'api', WORKSHOP: 'fix',
    OFFICE: 'reviews', GATE: 'reviews', DEPOT: 'reviews', SOURCES: 'reviews', CODE: 'editor',
};
/**
 * Mockup places the shell names exactly, ahead of the host's landmark rows: the `hq` landmark stands for several rows (Chat
 * first, then Room design), and the HQ place is the room with its Look, Walk and Design modes.
 */
const EXACT_PLACES: Readonly<Record<string, PlaceTab>> = { HQ: 'room' };
/** Mockup places that are the world itself where the host has no landmark for them: its camera, never an empty tab. */
const PLACE_VIEWS: Readonly<Record<string, string>> = { KNOWLEDGE: 'world' };

const isShellTab = (id: string): id is AgentWorldTab => (AGENT_WORLD_TABS as readonly string[]).includes(id);

const openTab = (arg: string, ctx: GoContext): boolean => {
    const id = TAB_ALIASES[arg] ?? arg;
    if (id === 'editor' && !ctx.hasEditor) return false;
    if (isShellTab(id)) { ctx.choose(id); return true; }
    if (isPlaceTab(id)) { ctx.openPlace(id); return true; }
    return false;
};

/** A review action when the stage takes it, else the Reviews tab where its status shows. */
const runReview = (id: string, ctx: GoContext): boolean => {
    if (ctx.graph?.act) ctx.graph.act(id);
    else ctx.choose('reviews');
    return true;
};

const showView = (id: string, ctx: GoContext): boolean => !!ctx.graph?.showView(VIEW_CAMERAS[id] ?? id);

const hostTarget = (_arg: string, ctx: GoContext, target: string): boolean => ctx.host?.(target) ?? false;

const GO: Readonly<Record<string, (arg: string, ctx: GoContext, target: string) => boolean>> = {
    ptab: openTab,
    tab: openTab,
    panel: (arg, ctx) => {
        const board = arg === 'board' && ctx.landmarkPlace?.('board');
        if (board) { ctx.openPlace(board); return true; }
        if (arg === 'board' && !ctx.hasBoard && ctx.host?.('panel:board')) return true;
        const view = PANEL_VIEWS[arg] ?? ((FULL_VIEWS as readonly string[]).includes(arg) ? arg as FullView : undefined);
        if (view) ctx.openFull(view);
        return !!view;
    },
    view: showView,
    zoom: (arg, ctx) => {
        if (arg === 'fit' && ctx.rig) { ctx.rig.nav('reset'); return true; }
        if ((arg === 'flat' || arg === '3d') && ctx.graph) { ctx.graph.setFlat(arg === 'flat'); return true; }
        return false;
    },
    search: (arg, ctx) => { if (arg !== 'focus') return false; ctx.focusSearch(); return true; },
    diagram: (arg, ctx) => !!ctx.scene?.showDiagram(arg),
    colour: (arg, ctx) => !!ctx.graph?.colourBy(arg),
    height: (arg, ctx) => !!ctx.graph?.heightBy(arg),
    question: (arg, ctx) => !!ctx.graph?.ask(arg),
    source: (arg, ctx) => { if (arg !== 'open') return false; ctx.openSource(); return true; },
    // The shell's own menu, else the host's (the web Canvas's top bar holds the project picker: `pop:proj`).
    pop: (arg, ctx, target) => ctx.openMenu(arg) || hostTarget(arg, ctx, target),
    stage: (arg, ctx) => { if (!DEFAULT_STAGES.some(s => s.id === arg)) return false; ctx.pickStage(arg); return true; },
    // The review's states and steps live on the site sign and in the Reviews tab.
    site: (arg, ctx) => { if (!['idle', 'empty', 'not-here'].includes(arg)) return false; ctx.choose('reviews'); return true; },
    review: (arg, ctx) => arg === 'everything' && runReview('review', ctx),
    plan: (arg, ctx) => !arg && runReview('change', ctx),
    keep: (arg, ctx) => {
        if (arg !== 'now') return false;
        if (ctx.more) ctx.more('keepNow');
        else ctx.choose('reviews');
        return true;
    },
    open: hostTarget,
    insights: hostTarget,
    host: hostTarget,
    place: (arg, ctx, target) => {
        if (isPlaceTab(arg) || ctx.hasPlace(arg)) { ctx.openPlace(arg); return true; }
        const exact = EXACT_PLACES[arg];
        if (exact) { ctx.openPlace(exact); return true; }
        const landmark = ctx.landmarkPlace?.(arg.toLowerCase());
        if (landmark) { ctx.openPlace(landmark); return true; }
        const tab = PLACE_ALIASES[arg];
        if (tab) return openTab(tab, ctx);
        const view = PLACE_VIEWS[arg];
        if (view && showView(view, ctx)) return true;
        return hostTarget(arg, ctx, target);
    },
};

/** Runs a target; false when nothing here can take it (the caller says so). */
export function goTo(target: string, ctx: GoContext): boolean {
    const at = target.indexOf(':');
    const prefix = at < 0 ? target : target.slice(0, at), arg = at < 0 ? '' : target.slice(at + 1);
    if (at < 0 || !Object.hasOwn(GO, prefix) || Object.hasOwn(Object.prototype, arg)) return false;
    return GO[prefix]!(arg, ctx, target);
}

/** The prefixes a target can start with: What's where's rows are checked against them. */
export const GO_PREFIXES: readonly string[] = Object.keys(GO);
