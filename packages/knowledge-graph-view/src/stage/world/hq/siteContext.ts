/**
 * What the world's HQ, board, kiosks and website lots draw: the shell's places (the host's `AgentWorldSurfaceProps.places`)
 * and the one way to open one. The shell provides it round the stage (`AgentWorldSurface`); the `HqAndLots` layer reads it.
 * It moved here when the old flat workspace-site layer was retired.
 */

import { createContext } from 'react';
import type { CanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import type { AgentWorldRow, ObjectViewModel } from '../../../viewSpec/agentWorldTypes';

/** A place's run state: a website lot's Running, the App kiosk's screen. Absent from the map ⇒ stopped. */
export type PlaceRun = 'running' | 'starting';

/** One folder of a website: its name and how many files it holds (one storey each). */
export interface LotFolder {
    name: string;
    files: number;
}

export interface WorkspaceSiteValue {
    places: readonly AgentWorldRow[];
    openPlace: (id: string) => void;
    /** Places that run now, by id (`placeRunOf`). Absent ⇒ nothing runs. */
    run?: Readonly<Record<string, PlaceRun>>;
    /** A website's folder tree, by place id. Absent for a site ⇒ one building of `LOT_UNKNOWN_STOREYS`. */
    folders?: Readonly<Record<string, readonly LotFolder[]>>;
    /** The HQ's room design. Absent ⇒ the stand-up room every session starts with. */
    roomDesign?: CanvasRoomDesign;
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
