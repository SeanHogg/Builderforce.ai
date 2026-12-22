/**
 * The server depot (the upload queue; the design's `DEPOT`, M:2705): slate walls, a dark roof, the loading door and the
 * dock in front of it. The courier and its crates are construction scenery (`world/construction`).
 */

import { Part } from './parts';
import type { LandmarkProps } from './types';

export function ServerDepot({ tones: t }: LandmarkProps) {
    return <>
        <Part shape={['box', 6, 3.4, 4.4]} color={t.body} at={[0, 1.7, 0]} />
        <Part shape={['box', 6.3, 0.25, 4.7]} color={t.slate} at={[0, 3.5, 0]} />
        <Part shape={['box', 2.4, 2.2, 0.06]} color={t.dark} at={[0, 1.1, -2.22]} />
        <Part shape={['box', 4.4, 0.3, 1.6]} color={t.trim} at={[0, 0.15, -3]} />
    </>;
}
