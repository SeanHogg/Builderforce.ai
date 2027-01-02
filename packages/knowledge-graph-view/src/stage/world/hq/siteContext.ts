/**
 * What the world's HQ, board, kiosks and website lots draw: the shell's places (the host's `AgentWorldSurfaceProps.places`)
 * and the one way to open one. The shell provides it round the stage (`AgentWorldSurface`); the place layers read it (`usePlaceLayer`).
 * It moved here when the old flat workspace-site layer was retired.
 */

import { createContext } from 'react';
import type { AgentWorldCopy } from '../../../viewSpec/agentWorldCopyTypes';
import type { AgentWorldRow, ObjectViewModel, WorldRoom } from '../../../viewSpec/agentWorldTypes';
import type { WorldEditing } from '../../../viewSpec/worldEditing';
import type { WorldBuild } from '../../../viewSpec/build/worldBuild';
import type { InteriorDoor } from '../../../viewSpec/interior/interiorSource';
import type { WorldSessions } from '../../../viewSpec/sessions/worldSessions';
import type { TownId, WorldTown } from '../../../viewSpec/worldTowns';
import type { HandleTag } from '../../interaction/affordances';

/** A place's run state: a website lot's Running, the App kiosk's screen. Absent from the map ⇒ stopped. */
export type PlaceRun = 'running' | 'starting';

/** What the world asks of a place's host: the object panel's own Play / Stop and Publish, for that place. */
export type PlaceAction = 'run' | 'stop' | 'publish';

/** One folder of a website: its name and how many files it holds (one storey each). */
export interface LotFolder {
    name: string;
    files: number;
}

export interface WorkspaceSiteValue {
    places: readonly AgentWorldRow[];
    /** Opens a place in the object panel (the shell's drawer, host `onPlace`): a world object's Open. */
    openPlace: (id: string) => void;
    /** A click on a world object: opens it in the object panel where the host opens places, else selects it (the Selected tab). */
    pickPlace: (id: string) => void;
    /** Places that run now, by id (`placeRunOf`). Absent ⇒ nothing runs. */
    run?: Readonly<Record<string, PlaceRun>>;
    /** A website's folder tree, by place id. Absent for a site ⇒ one building of `LOT_UNKNOWN_STOREYS`. */
    folders?: Readonly<Record<string, readonly LotFolder[]>>;
    /**
     * The HQ's room design and the host's ONE writer for it (the web board's room node). Absent ⇒ the stand-up room every
     * session starts with. No `onChange` ⇒ read-only: its furniture carries no move, turn or remove, so Design mode draws no grips.
     */
    room?: WorldRoom;
    /** Lets a person arrange the placed objects on the ground. Absent ⇒ nothing in the world can be moved, connected or deleted. */
    editing?: WorldEditing;
    /**
     * Runs a place's Play / Stop or Publish through the host's ONE action source (the object panel's): on the open object
     * at once, on another place once the host has opened it. Absent ⇒ the world offers no Run or Publish of its own.
     */
    placeAction?: (id: string, action: PlaceAction) => void;
    /** The place open in the object panel now; absent ⇒ none is. */
    openId?: string;
    /** The town's building whose place is open in the panel, by its row's id: it is lit, in front or behind another panel. Absent ⇒ none. */
    openBuilding?: string;
    /** Brings the open object's panel forward (the drawer, on its object). */
    focusPanel?: () => void;
    /** Goes inside a place, or out of one. Absent ⇒ nothing here can be entered. */
    interior?: InteriorDoor;
    /** The person's sessions, each an area on the ground. Absent ⇒ the World holds one session and draws no areas. */
    sessions?: WorldSessions;
    /** Where the workspace has things on its ground, and Build while the person is at it. Absent ⇒ everything stands where it was designed. */
    build?: WorldBuild;
    /** The towns, for what stands in for the ground (`TownsHere`). Absent ⇒ none stand. */
    towns?: TownsListed;
    /** The share of the stage an open panel covers now (0..1); a flight frames its ground beside it. Absent ⇒ none. */
    panelShare?: () => number;
    /** The shell's words in the person's language, for what is drawn outside the shell's graph context (the empty lot). */
    copy?: AgentWorldCopy;
}

/** The towns as a list shows them. */
export interface TownsListed {
    heading: string;
    list: readonly WorldTown[];
    /** The town the person asked for where no camera can fly: the list goes to it, then says so. Null ⇒ nothing asked. */
    goTo: TownId | null;
    shown: () => void;
}

export const WorkspaceSiteContext = createContext<WorkspaceSiteValue | null>(null);

/**
 * The run map for the place the object panel shows: the picked place runs, or is starting, while its object view says so.
 * Nothing picked, or no object open ⇒ undefined (nothing runs).
 */
export function placeRunOf(
    picked: string | undefined,
    view: Pick<ObjectViewModel, 'running' | 'starting'> | null | undefined,
): Readonly<Record<string, PlaceRun>> | undefined {
    if (!picked || !view) return undefined;
    if (view.running) return { [picked]: 'running' };
    if (view.starting) return { [picked]: 'starting' };
    return undefined;
}

/**
 * A place's own Run (Stop while it runs) and Publish handlers for its interaction tag, through the site's `placeAction`.
 * The action bar shows each only where the place's kind offers it (`AFFORD`). No action port ⇒ none.
 */
export function placeActions(site: Pick<WorkspaceSiteValue, 'placeAction' | 'run'> | null | undefined, id: string): HandleTag['actions'] | undefined {
    const act = site?.placeAction;
    if (!act) return undefined;
    const running = site.run?.[id] === 'running';
    return { run: () => act(id, running ? 'stop' : 'run'), publish: () => act(id, 'publish') };
}
