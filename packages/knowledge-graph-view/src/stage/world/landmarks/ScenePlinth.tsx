/** A 3D scene (`scene3d`) on its plinth (M:1599-1603, M:2712): a cube and a sphere. */

import { Part, Plinth } from './parts';
import type { LandmarkProps } from './types';

export function ScenePlinth({ tones: t }: LandmarkProps) {
    return <>
        <Plinth color={t.plinth} />
        <Part shape={['box', 0.9, 0.9, 0.9]} color={t.teal} at={[-0.3, 1.45, 0]} />
        <Part shape={['sphere', 0.45, 16, 12]} color={t.orange} at={[0.55, 1.45, 0.2]} />
    </>;
}
