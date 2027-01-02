/**
 * The operations yard (Run; the design's `OPS`, M:2709): a lit slab, three server cabinets with their status lights, the
 * desk that watches them, and the yard's dashed outline, drawn through the construction scenery's ONE dashed line set (`construction/dashed`).
 */

import { MergedSolids } from '../solids/MergedSolids';
import { box, each, lights, slab, type LandmarkPart } from './landmarkKit';
import type { LandmarkProps } from './types';
import { rectSegments, useLineSet } from '../construction/dashed';

export const SOLIDS: readonly LandmarkPart[] = [
    ...slab('green', 7, 5, 0.1),
    // Three cabinets: a glass door over rows of lights, a strip that says it runs, and a vent on top.
    ...each([-2, 0, 2], (x) => [
        box('dark', x, 0.1, -0.8, 1.16, 0.1, 1.06, { r: 0.1 }), box('cabinet', x, 0.2, -0.8, 1.06, 2, 0.96, { r: 0.1 }), box('slate', x, 2.2, -0.8, 1.1, 0.08, 1, { r: 0.12 }), box('steel', x, 2.28, -0.8, 0.6, 0.08, 0.5, { r: 0.08 }),
        box('dark', x, 0.36, -0.31, 0.86, 1.4, 0.03), ...lights('!blue', '!green', x, 0.5, -0.285, 6, 4), box('!green', x, 1.9, -0.31, 0.8, 0.09, 0.04),
    ]),
    // The cables to the desk, the desk and its two screens.
    ...each([-2, 0, 2], (x) => box('dark', x, 0.1, 0.25, 0.1, 0.03, 1.2)), box('dark', 0, 0.1, 0.85, 4.1, 0.03, 0.1),
    box('pale', 0, 0.75, 1.3, 2.4, 0.08, 0.8, { r: 0.1 }), ...each([-1, 1], (x) => box('steel', x, 0.1, 1.3, 0.1, 0.65, 0.6)),
    ...each([-0.55, 0.55], (x, i) => [box('dark', x, 0.95, 1.1, 0.96, 0.6, 0.05, { r: 0.02 }), box(i ? '!teal' : '!green', x, 1, 1.13, 0.86, 0.5, 0.01), box('dark', x, 0.83, 1.1, 0.08, 0.14, 0.06),
        ...each([0.2, 0.34, 0.26, 0.4], (h, bar) => box('dark', x - 0.27 + bar * 0.18, 1.02, 1.14, 0.1, h, 0.01))]),
];
/** The outline (the design's `dashedRect(7.4, 5.4, '--stage-border', 0.3, 0.6)`). */
export const YARD_OUTLINE = { width: 7.4, depth: 5.4, dash: 0.3, y: 0.6 } as const;

/** The outline's segments (xyz pairs), built by the shared `rectSegments`; module-level, so the line set is built once. */
export const YARD_SEGMENTS: readonly number[] = rectSegments(0, 0, YARD_OUTLINE.width, YARD_OUTLINE.depth, YARD_OUTLINE.y);

function DashedOutline({ color }: { color: string }) {
    const line = useLineSet(YARD_SEGMENTS,color, YARD_OUTLINE.dash, 'ops-yard-outline');
    return line ? <primitive object={line} dispose={null} /> : null;
}

export function OpsYard({ tones: t }: LandmarkProps) {
    return <>
        <MergedSolids name="ops-yard" solids={SOLIDS} tones={t} shadow="both" />
        <DashedOutline color={t.border} />
    </>;
}
