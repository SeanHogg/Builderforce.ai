/**
 * What a website lot's sign says about it. Pure. Where the sign, its Running badge and its storey labels stand is the lot
 * layout's (`../lots/lotLayout.ts`, `lotAnchors`): the ONE lot layout the lot meshes stand on, re-exported here for the signs.
 * (The landmarks' plates and the site sign pin to WP-C1's landmark anchors instead.)
 */

import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import type { PlaceRun } from '../hq/siteContext';
import type { LotState } from '../lots/lotLayout';

export { lotAnchors, type LotAnchor, type LotState, type WorldPoint } from '../lots/lotLayout';

/** A lot's run state; absent ⇒ stopped (the site context's `PlaceRun`). */
export type LotRunState = PlaceRun;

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
