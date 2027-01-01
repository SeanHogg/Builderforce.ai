/** The fence round a frame: posts at the corners and along the sides, and two rails between them. Design units. Pure. */

import type { Triple } from '../landmarks/landmarkSites';

const POST = 0.14, POST_HEIGHT = 0.5, POST_EVERY = 2.4;
const RAIL = 0.05, RAIL_HEIGHTS = [0.2, 0.4] as const;

export interface FenceBox { at: Triple; size: Triple }

/** The fence of a `width` × `depth` area centred on the origin. */
export function fenceBoxes(width: number, depth: number): FenceBox[] {
    const out: FenceBox[] = [];
    const post = (x: number, z: number) => out.push({ at: [x, POST_HEIGHT / 2, z], size: [POST, POST_HEIGHT, POST] });
    const across = Math.max(1, Math.round(width / POST_EVERY)), along = Math.max(1, Math.round(depth / POST_EVERY));
    for (const z of [-depth / 2, depth / 2]) {
        for (let i = 0; i <= across; i += 1) post(-width / 2 + (width * i) / across, z);
        for (const y of RAIL_HEIGHTS) out.push({ at: [0, y, z], size: [width, RAIL, RAIL] });
    }
    for (const x of [-width / 2, width / 2]) {
        for (let i = 1; i < along; i += 1) post(x, -depth / 2 + (depth * i) / along);
        for (const y of RAIL_HEIGHTS) out.push({ at: [x, y, 0], size: [RAIL, RAIL, depth] });
    }
    return out;
}
