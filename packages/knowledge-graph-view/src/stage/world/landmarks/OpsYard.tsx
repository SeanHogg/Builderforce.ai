/**
 * The operations yard (Run; the design's `OPS`, M:2709): a dark pad, three server cabinets with green status lights, and
 * the yard's dashed outline — drawn through the construction scenery's ONE dashed line set (`construction/dashed`).
 */

import { Part, Repeat } from './parts';
import type { Triple } from './landmarkSites';
import type { LandmarkProps } from './types';
import { rectSegments, useLineSet } from '../construction/dashed';

const CABINETS: Triple[] = [0, 1, 2].map((i) => [-2 + i * 2, 1.1, -0.8]);
const LIGHTS: Triple[] = [0, 1, 2].map((i) => [-2 + i * 2, 1.6, -0.33]);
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
        <Part shape={['box', 7, 0.08, 5]} color={t.pad} at={[0, 0.04, 0]} shadow="receive" />
        <Repeat shape={['box', 0.9, 2.1, 0.9]} color={t.cabinet} at={CABINETS} />
        <Repeat shape={['box', 0.7, 0.08, 0.05]} color={t.green} at={LIGHTS} surface={{ emissive: t.green, emissiveIntensity: 0.8 }} />
        <DashedOutline color={t.border} />
    </>;
}
