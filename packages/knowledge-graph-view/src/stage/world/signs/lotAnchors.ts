/**
 * Where the website lots' signs stand, and what a lot's sign says about it. Pure. (The landmarks' plates and the site sign
 * pin to WP-C1's landmark anchors instead.)
 *
 * - A website lot's sign floats above the back of its lot (mockup M:2778), its folders' storey labels ("pages/ · 3") over
 *   their buildings. The lots are the host's `object:` places with the `site` landmark, laid out in the workspace site's
 *   object grid (`WorkspaceSite`: columns of 2.1 m, rows of 1.6 m, centred 7 m behind the HQ). Until WP-C2's `WebsiteLot`
 *   layout is on main, this reads the same grid.
 *
 * Positions are world units (one mockup metre is `U`).
 */

import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { U } from '../../../compute/tasks/placement/levelGeometry';

export interface WorldPoint { x: number; y: number; z: number }

/** A lot's run state; absent ⇒ stopped. */
export type LotRunState = 'running' | 'starting';

/** One folder of a website: its name and how many files it holds (one storey each). */
export interface LotFolderFacts { name: string; files: number }

/**
 * What the signs read of the workspace site beyond its places: the run map and the folder trees by place id (the fields
 * WP-C2's site context carries). Absent ⇒ every lot is stopped and its file count unknown.
 */
export interface LotState {
    run?: Readonly<Record<string, LotRunState>>;
    folders?: Readonly<Record<string, readonly LotFolderFacts[]>>;
}

export interface LotAnchor {
    row: AgentWorldRow;
    /** The sign's anchor, above the back of the lot. */
    sign: WorldPoint;
    /** The Running badge's anchor, on the roof (what stays when the sign is too far to read). */
    badge: WorldPoint;
    /** Each folder's storey label ("pages/ · 3") over its building. */
    folders: readonly (LotFolderFacts & { at: WorldPoint })[];
}

/** The object grid's pitch and offset, mockup metres (`WorkspaceSite`). */
const COLUMN_M = 2.1;
const ROW_M = 1.6;
const BEHIND_HQ_M = 7;
/** Storey labels stand this far apart along the lot, mockup metres. */
const FOLDER_M = .6;

export function lotAnchors(places: readonly AgentWorldRow[], state: LotState = {}): LotAnchor[] {
    const objects = places.filter(row => row.id.startsWith('object:'));
    const columns = Math.max(2, Math.ceil(Math.sqrt(objects.length)));
    const rows = Math.ceil(objects.length / columns);
    return objects.flatMap((row, i) => {
        if (row.landmark !== 'site') return [];
        const x = (i % columns - (columns - 1) / 2) * COLUMN_M * U;
        const z = (-BEHIND_HQ_M + (Math.floor(i / columns) - (rows - 1) / 2) * ROW_M) * U;
        const folders = state.folders?.[row.id] ?? [];
        return [{
            row, sign: { x, y: 2.4 * U, z: z - .5 * U }, badge: { x, y: 1.9 * U, z },
            folders: folders.map((folder, f) => ({ ...folder, at: { x: x + (f - (folders.length - 1) / 2) * FOLDER_M * U, y: 1.6 * U, z } })),
        }];
    });
}

/** How many files a lot holds (its folders' sum); undefined when the host has not given its tree. */
export function lotFiles(state: LotState, id: string): number | undefined {
    const folders = state.folders?.[id];
    return folders ? folders.reduce((sum, folder) => sum + folder.files, 0) : undefined;
}

/** How many of `agents` stand on a lot: focused on the lot itself or on a file under its folder (the site's name). */
export function agentsOnLot(row: AgentWorldRow, agents: readonly { focus?: string }[]): number {
    const root = row.title.replace(/\/+$/, '');
    return agents.filter(agent => !!agent.focus && (agent.focus === row.id || agent.focus.startsWith(root + '/'))).length;
}
