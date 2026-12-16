/** The workshop (the fix queue; the design's `WORKSHOP`, M:2708): timber walls, a pitched roof and a yellow gear sign. */

import { Part } from './parts';
import type { LandmarkProps } from './types';

export function Workshop({ tones: t }: LandmarkProps) {
    return <>
        <Part shape={['box', 4.4, 2.2, 3.6]} color={t.orange} at={[0, 1.1, 0]} />
        <Part shape={['box', 4.9, 0.2, 4]} color={t.trim} at={[0, 2.5, 0]} rotation={[0, 0, 0.22]} />
        <Part shape={['torus', 0.7, 0.2, 8, 8]} color={t.yellow} at={[-2.3, 1.3, 0]} rotation={[0, Math.PI / 2, 0]} />
    </>;
}
