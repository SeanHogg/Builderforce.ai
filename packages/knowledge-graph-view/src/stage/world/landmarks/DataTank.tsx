/** The data tank (the database; the design's `DATA`, M:2484-2487): a steel cylinder with three accent rings and a lid. */

import { Part, Repeat } from './parts';
import type { Triple } from './landmarkSites';
import type { LandmarkProps } from './types';

const RINGS: Triple[] = [0.7, 1.6, 2.5].map((y) => [0, y, 0]);
const STEEL = { metalness: 0.4, roughness: 0.4 } as const;

export function DataTank({ tones: t }: LandmarkProps) {
    return <>
        <Part shape={['cyl', 2, 2, 3.2, 32]} color={t.steel} at={[0, 1.6, 0]} surface={STEEL} />
        <Repeat shape={['cyl', 2.05, 2.05, 0.12, 32]} color={t.blue} at={RINGS} />
        <Part shape={['cyl', 1.9, 1.9, 0.1, 32]} color={t.pale} at={[0, 3.25, 0]} />
    </>;
}
