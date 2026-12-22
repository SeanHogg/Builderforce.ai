/**
 * Ghost buildings (the design's blueprint tint, M:3743, and `builtTarget`, M:2796-2802): a translucent blueprint shell
 * over each building not yet read while a scan runs, and over every building on a ghost (the server's copy) or a
 * blueprint (stale, refresh failed) site. Painted in the world accent, receiving shadows, writing no depth, so the city
 * under it reads through. Drawn by the layer as one `InstancedBoxes` draw.
 */

import type { SiteBuilding } from './constructionModel';
import type { Box } from './InstancedBoxes';
import { boxEdgeSegments } from './dashed';

/** A shell a hair larger than the building, so its faces never fight the building's. */
const MARGIN = 0.1;
const MIN_HEIGHT = 0.6;
export const GHOST_SURFACE = { transparent: true, opacity: 0.35, depthWrite: false } as const;

export function ghostBoxes(buildings: readonly SiteBuilding[]): Box[] {
    return buildings.map((b) => {
        const h = Math.max(MIN_HEIGHT, b.top);
        return { x: b.x, y: h / 2, z: b.z, w: b.foot + MARGIN, h, d: b.foot + MARGIN };
    });
}

/**
 * The dashed-edge variant (the missing fundamentals' ghosts, M:2484-2485: `EdgesGeometry` under a `LineDashedMaterial`,
 * dash 0.35): the same shell's twelve edges, written for the layer's ONE `SegmentLines` set with this dash.
 */
export const GHOST_DASH = 0.35;

export function writeGhostEdges(b: SiteBuilding, out: number[]): void {
    const h = Math.max(MIN_HEIGHT, b.top);
    boxEdgeSegments(b.x, b.z, b.foot + MARGIN, b.foot + MARGIN, 0, h, out);
}
