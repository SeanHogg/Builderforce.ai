/**
 * The operations yard (Run; the design's `OPS`, M:2709): a dark pad, three server cabinets with green status lights, and
 * the yard's dashed outline.
 */

import { useEffect, useMemo } from 'react';
import { BufferGeometry, LineDashedMaterial, LineSegments, Vector3 } from 'three';
import { Part, Repeat } from './parts';
import type { Triple } from './landmarkSites';
import type { LandmarkProps } from './types';

const CABINETS: Triple[] = [0, 1, 2].map((i) => [-2 + i * 2, 1.1, -0.8]);
const LIGHTS: Triple[] = [0, 1, 2].map((i) => [-2 + i * 2, 1.6, -0.33]);
/** The outline (the design's `dashedRect(7.4, 5.4, '--stage-border', 0.3, 0.6)`). */
export const YARD_OUTLINE = { width: 7.4, depth: 5.4, dash: 0.3, y: 0.6 } as const;

/** The four sides of a `width` × `depth` rectangle at height `y`, as segment end points. */
export function rectangleSegments(width: number, depth: number, y: number): Vector3[] {
    const corners = [[-width / 2, -depth / 2], [width / 2, -depth / 2], [width / 2, depth / 2], [-width / 2, depth / 2]] as const;
    return corners.flatMap(([x, z], i) => {
        const [nx, nz] = corners[(i + 1) % corners.length]!;
        return [new Vector3(x, y, z), new Vector3(nx, y, nz)];
    });
}

function DashedOutline({ color }: { color: string }) {
    const line = useMemo(() => {
        const { width, depth, dash, y } = YARD_OUTLINE;
        const segments = new LineSegments(new BufferGeometry().setFromPoints(rectangleSegments(width, depth, y)),
            new LineDashedMaterial({ color, dashSize: dash, gapSize: dash * 0.7, transparent: true }));
        segments.computeLineDistances();
        return segments;
    }, [color]);
    useEffect(() => () => {
        line.geometry.dispose();
        (line.material as LineDashedMaterial).dispose();
    }, [line]);
    return <primitive object={line} />;
}

export function OpsYard({ tones: t }: LandmarkProps) {
    return <>
        <Part shape={['box', 7, 0.08, 5]} color={t.pad} at={[0, 0.04, 0]} shadow="receive" />
        <Repeat shape={['box', 0.9, 2.1, 0.9]} color={t.dark} at={CABINETS} />
        <Repeat shape={['box', 0.7, 0.08, 0.05]} color={t.green} at={LIGHTS} surface={{ emissive: t.green, emissiveIntensity: 0.8 }} />
        <DashedOutline color={t.border} />
    </>;
}
