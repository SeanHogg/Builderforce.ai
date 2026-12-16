/** The launch pad (Reach; the design's `LAUNCH`, M:2710): a pad, the white rocket with its blue nose and three fins, a gantry. */

import { Part, Repeat } from './parts';
import type { Triple } from './landmarkSites';
import type { LandmarkProps } from './types';

const FIN_TURN = (Math.PI * 2) / 3;
const FINS: Triple[] = [0, 1, 2].map((i) => [Math.cos(i * FIN_TURN) * 0.75, 1.1, Math.sin(i * FIN_TURN) * 0.75]);
const FIN_YAW = [0, 1, 2].map((i) => -i * FIN_TURN);

export function LaunchPad({ tones: t }: LandmarkProps) {
    return <>
        <Part shape={['cyl', 3, 3.2, 0.3, 32]} color={t.trim} at={[0, 0.15, 0]} />
        <Part shape={['cyl', 0.6, 0.6, 3.2, 20]} color={t.white} at={[0, 2.3, 0]} />
        <Part shape={['cone', 0.6, 1.3, 20]} color={t.blue} at={[0, 4.55, 0]} />
        <Repeat shape={['box', 0.08, 0.9, 0.7]} color={t.blue} at={FINS} yaw={FIN_YAW} />
        <Part shape={['box', 0.25, 4.6, 0.25]} color={t.steel} at={[1.7, 2.3, 0]} />
    </>;
}
