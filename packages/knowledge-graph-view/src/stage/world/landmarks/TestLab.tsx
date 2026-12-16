/** The test lab (Coverage; the design's `TESTLAB`, M:2706): a white block under a translucent green dome. */

import { Part } from './parts';
import type { LandmarkProps } from './types';

const DOME_GLASS = { transparent: true, opacity: 0.55 } as const;

export function TestLab({ tones: t }: LandmarkProps) {
    return <>
        <Part shape={['box', 4.2, 2.2, 4.2]} color={t.white} at={[0, 1.1, 0]} />
        <Part shape={['dome', 1.7, 24, 12]} color={t.green} at={[0, 2.2, 0]} surface={DOME_GLASS} />
    </>;
}
