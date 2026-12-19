/**
 * The ground the world stands on (the design's 300 × 300 plane, M:1542, M:1715): `--stage-ground`, fully rough, receiving
 * the sun's shadow and fading into the fog at the edges. It sits a hair below y = 0 and draws before the backdrop planes
 * (which neither test nor write depth), so the district bands and roads always paint over it. The raised plaza is the
 * placement's own `disc` plane (`planes/PlazaLayer.ts`).
 */

import { useWorldMaterial } from './worldMaterial';
import { useShapeGeometry, type Shape } from './worldShapes';
import { U } from '../../compute/tasks/placement/levelGeometry';

/** The ground's edge, mockup units. */
export const GROUND_SIZE = 300;
/** How far below y = 0 it lies, mockup units: under the roads and plates, never fighting them. */
export const GROUND_DROP = 0.02;
/** Drawn first: before the backdrop planes (-1). */
export const GROUND_RENDER_ORDER = -2;
const GROUND_SURFACE = { roughness: 1 } as const;
/** The ground's plane, world units. */
const GROUND_PLANE: Shape = ['plane', GROUND_SIZE * U, GROUND_SIZE * U];

export function WorldGround({ color }: { color: string }) {
    const geometry = useShapeGeometry(GROUND_PLANE);
    const material = useWorldMaterial(color, GROUND_SURFACE);
    return (
        <mesh name="world-ground" geometry={geometry} material={material} rotation-x={-Math.PI / 2} position-y={-GROUND_DROP * U}
            renderOrder={GROUND_RENDER_ORDER} receiveShadow />
    );
}
