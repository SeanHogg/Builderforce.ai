/** The edges and corners an object is resized from, as data, and what moving one of them makes of the object. Pure. */

import type { AgentWorldCopy } from '../../../viewSpec/agentWorldTypes';
import type { GroundRect, WorldObjectPlacement } from '../../../viewSpec/worldEditing';

/** `sx` and `sz`: which side moves with it (-1 left or far, 1 right or near, 0 neither). */
export interface ResizeSide {
    id: string;
    sx: -1 | 0 | 1;
    sz: -1 | 0 | 1;
    /** What the side is called; none for the near right corner, the plain resize grip every resizable object has. */
    name: keyof AgentWorldCopy | null;
}

const NEAR_RIGHT: ResizeSide = { id: 'se', sx: 1, sz: 1, name: null };
const ONE: readonly ResizeSide[] = [NEAR_RIGHT];
export const RESIZE_SIDES: readonly ResizeSide[] = [
    NEAR_RIGHT,
    { id: 's', sx: 0, sz: 1, name: 'sideBottom' },
    { id: 'sw', sx: -1, sz: 1, name: 'sideBottomLeft' },
    { id: 'w', sx: -1, sz: 0, name: 'sideLeft' },
    { id: 'nw', sx: -1, sz: -1, name: 'sideTopLeft' },
    { id: 'n', sx: 0, sz: -1, name: 'sideTop' },
    { id: 'ne', sx: 1, sz: -1, name: 'sideTopRight' },
    { id: 'e', sx: 1, sz: 0, name: 'sideRight' },
];

/** The sides this object can be resized from now; a put-away one shows the plain grip, which opens it. */
export function sidesOf(at: WorldObjectPlacement): readonly ResizeSide[] {
    return at.resizable?.allSides ? RESIZE_SIDES : at.resizable || at.collapsed ? ONE : [];
}

/** The rectangle after one side went by (dx, dz): the opposite side stays still, and it is never under `least`. */
export function resizedFrom(at: GroundRect, { sx, sz }: ResizeSide, dx: number, dz: number, least: { width: number; depth: number }): GroundRect {
    const width = sx ? Math.max(least.width, at.width + sx * dx) : at.width;
    const depth = sz ? Math.max(least.depth, at.depth + sz * dz) : at.depth;
    return { x: at.x + (sx * (width - at.width)) / 2, z: at.z + (sz * (depth - at.depth)) / 2, width, depth };
}

/** What the host is told: the size, and the new centre only when the corner it keeps its objects by (far left) moved. */
export function resizeWrite({ sx, sz }: ResizeSide, { x, z, width, depth }: GroundRect): { width: number; depth: number; x?: number; z?: number } {
    return sx < 0 || sz < 0 ? { width, depth, x, z } : { width, depth };
}
