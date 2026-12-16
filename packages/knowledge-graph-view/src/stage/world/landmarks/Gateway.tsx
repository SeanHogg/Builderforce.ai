/** The gateway (one gate per endpoint; the design's `GATEWAY`, M:2707): four posts under a long blue beam. */

import { Part, Repeat } from './parts';
import type { Triple } from './landmarkSites';
import type { LandmarkProps } from './types';

const POSTS: Triple[] = [-4.5, -1.5, 1.5, 4.5].map((z) => [0, 1.6, z]);

export function Gateway({ tones: t }: LandmarkProps) {
    return <>
        <Repeat shape={['box', 0.6, 3.2, 0.6]} color={t.trim} at={POSTS} />
        <Part shape={['box', 0.8, 0.5, 9.8]} color={t.blue} at={[0, 3.45, 0]} />
    </>;
}
