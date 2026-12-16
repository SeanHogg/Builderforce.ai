/**
 * Streets between buildings that call each other (the design's L2 streets, M:2742-2745, M:2842-2843): a narrow,
 * translucent strip from door to door in the road tone, receiving the sun's shadow and casting none. Drawn by the layer
 * as one `InstancedBoxes` draw.
 */

import type { SiteBuilding } from './constructionModel';
import type { Box } from './InstancedBoxes';

const STREET = { w: 0.34, h: 0.04, y: 0.05 } as const;
export const STREET_SURFACE = { transparent: true, opacity: 0.6 } as const;

export function streetBoxes(pairs: readonly (readonly [SiteBuilding, SiteBuilding])[]): Box[] {
    return pairs.map(([a, b]) => {
        const dx = b.x - a.x, dz = b.z - a.z;
        return { x: (a.x + b.x) / 2, y: STREET.y, z: (a.z + b.z) / 2, w: STREET.w, h: STREET.h, d: Math.hypot(dx, dz), turn: Math.atan2(dx, dz) };
    });
}
