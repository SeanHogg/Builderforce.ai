/** A 3D scene (`scene3d`) on its plinth (M:1599-1603, M:2712): a cube, a sphere, a cone and a disc. */

import { MergedSolids } from '../solids/MergedSolids';
import { ball, box, cyl, type LandmarkPart } from './landmarkKit';
import { Plinth } from './parts';
import type { LandmarkProps } from './types';

export const SOLIDS: readonly LandmarkPart[] = [
    box('teal', -0.3, 1, -0.05, 0.9, 0.9, 0.9, { r: 0.1 }), ball('orange', 0.55, 1.42, 0.3, 0.42),
    cyl('violet', 0.45, 1, -0.55, 0.28, 0.95, 0.02, 32), cyl('yellow', -0.25, 1, 0.72, 0.2, 0.26, 0.2, 28),
];

export function ScenePlinth({ tones: t }: LandmarkProps) {
    return <>
        <Plinth rim="teal" tones={t} />
        <MergedSolids name="scene" solids={SOLIDS} tones={t} shadow="both" />
    </>;
}
