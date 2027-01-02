/**
 * The ONE rule for where a row stands: where a person put it (`AgentWorldRow.object`), else its layer's own slot. The slots are
 * laid out for the rows without a position only, so a card nobody moved is where it always was whatever stands on the field.
 */

import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import type { GroundRect, WorldObjectPlacement } from '../../../viewSpec/worldEditing';

type Placeable = Pick<AgentWorldRow, 'object' | 'laid'>;

/** How many of these rows take a slot. */
export function slottedCount(rows: readonly Placeable[]): number {
    return rows.reduce((count, row) => count + (row.object ? 0 : 1), 0);
}

/**
 * Each row's own spot: `placed` for a row with a position, else the next of the `slots` laid out for the rest. A row the workspace's
 * layout moved (`laid`) stands there and its slot stays kept for it, so moving one place never shuffles the others.
 */
export function placeRows<R extends Placeable, S extends { x: number; z: number }>(
    rows: readonly R[],
    slotsFor: (count: number) => readonly S[],
    placed: (object: WorldObjectPlacement, index: number) => S,
): S[] {
    const slots = slotsFor(slottedCount(rows));
    let next = 0;
    return rows.map((row, index) => {
        if (row.object) return placed(row.object, index);
        const slot = slots[next++]!;
        return row.laid ? { ...slot, ...row.laid } : slot;
    });
}

/** The rectangle round every one of these; null for none. */
export function boundsOf(rects: readonly GroundRect[]): GroundRect | null {
    if (!rects.length) return null;
    let west = Infinity, east = -Infinity, north = Infinity, south = -Infinity;
    for (const r of rects) {
        west = Math.min(west, r.x - r.width / 2); east = Math.max(east, r.x + r.width / 2);
        north = Math.min(north, r.z - r.depth / 2); south = Math.max(south, r.z + r.depth / 2);
    }
    return { x: (west + east) / 2, z: (north + south) / 2, width: east - west, depth: south - north };
}
