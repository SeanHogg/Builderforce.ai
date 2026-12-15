/** Where a "go to" target leads (What's where rows, stages): one prefix table, the mockup's goTo vocabulary. */
import { AGENT_WORLD_TABS, FULL_VIEWS, isPlaceTab, type AgentWorldTab, type FullView, type PlaceTab } from './agentWorldTypes';
import type { GraphChrome, RigChrome } from './worldGraph';

export interface GoContext {
    choose(tab: AgentWorldTab): void;
    openPlace(id: string): void;
    openFull(view: FullView): void;
    focusSearch(): void;
    graph: GraphChrome | null;
    rig: RigChrome | null;
    /** The host takes world places (HQ, the Terminal kiosk, a website); absent ⇒ they are not reachable here. */
    hasHostPlaces: boolean;
}

/** The mockup's tab ids where they differ from the shell's. */
const TAB_ALIASES: Readonly<Record<string, AgentWorldTab | PlaceTab>> = { needs: 'needsYou', agent: 'selected', 'app-files': 'files' };
const PANEL_VIEWS: Readonly<Record<string, FullView>> = { whats: 'whatsWhere', design: 'designDoc', connect: 'connect', board: 'board' };
/** The mockup's view ids where the camera is named differently. */
const VIEW_CAMERAS: Readonly<Record<string, string>> = { world: 'transit', mind: 'map' };

const isShellTab = (id: string): id is AgentWorldTab => (AGENT_WORLD_TABS as readonly string[]).includes(id);

const openTab = (arg: string, ctx: GoContext): boolean => {
    const id = TAB_ALIASES[arg] ?? arg;
    if (isShellTab(id)) { ctx.choose(id); return true; }
    if (isPlaceTab(id)) { ctx.openPlace(id); return true; }
    return false;
};

const GO: Readonly<Record<string, (arg: string, ctx: GoContext) => boolean>> = {
    ptab: openTab,
    tab: openTab,
    panel: (arg, ctx) => {
        const view = PANEL_VIEWS[arg] ?? ((FULL_VIEWS as readonly string[]).includes(arg) ? arg as FullView : undefined);
        if (view) ctx.openFull(view);
        return !!view;
    },
    view: (arg, ctx) => !!ctx.graph?.showView(VIEW_CAMERAS[arg] ?? arg),
    zoom: (arg, ctx) => {
        if (arg === 'fit' && ctx.rig) { ctx.rig.nav('reset'); return true; }
        if ((arg === 'flat' || arg === '3d') && ctx.graph) { ctx.graph.setFlat(arg === 'flat'); return true; }
        return false;
    },
    search: (_arg, ctx) => { ctx.focusSearch(); return true; },
    place: (arg, ctx) => {
        if (isPlaceTab(arg)) { ctx.openPlace(arg); return true; }
        if (!ctx.hasHostPlaces) return false;
        ctx.openPlace(arg);
        return true;
    },
};

/** Runs a target; false when nothing here can take it (the caller says so). */
export function goTo(target: string, ctx: GoContext): boolean {
    const at = target.indexOf(':');
    const prefix = at < 0 ? target : target.slice(0, at), arg = at < 0 ? '' : target.slice(at + 1);
    return GO[prefix]?.(arg, ctx) ?? false;
}
