/**
 * The survey (the design's plots, M:2730-2733): a dashed plot round each building's footprint with a yellow peg at each
 * corner, while the city is still plots (loading, idle, a failed load) or half laid out. One dashed draw for every plot
 * and one instanced draw (`Repeat`) for every peg.
 */

import { useMemo } from 'react';
import type { ThemeColors } from '../../../scene/themeColors';
import { Repeat } from '../landmarks/parts';
import type { Shape } from '../worldShapes';
import type { Triple } from '../landmarks/landmarkSites';
import type { SiteBuilding } from './constructionModel';
import { rectSegments } from './dashed';
import { SegmentLines } from './SegmentLines';

/** The plot's margin round the footprint and its height above the plate (the design's FOOT + 0.7 at y .27). */
const MARGIN = 0.7;
const PLOT_Y = 0.03;
const PEG: Shape = ['box', 0.16, 0.5, 0.16];
const PEG_Y = 0.25;

export function plotPegs(buildings: readonly SiteBuilding[]): Triple[] {
    return buildings.flatMap((b) => {
        const half = (b.foot + MARGIN) / 2;
        return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([sx, sz]): Triple => [b.x + sx * half, PEG_Y, b.z + sz * half]);
    });
}

function writePlot(b: SiteBuilding, out: number[]): void {
    rectSegments(b.x, b.z, b.foot + MARGIN, b.foot + MARGIN, PLOT_Y, out);
}

export function SurveyPlots({ buildings, colors }: { buildings: readonly SiteBuilding[]; colors: ThemeColors }) {
    const pegs = useMemo(() => plotPegs(buildings), [buildings]);
    return <>
        <SegmentLines items={buildings} write={writePlot} color={colors.border} dash={0.3} name="construction-plots" />
        <Repeat shape={PEG} color={colors.warnTop} at={pegs} />
    </>;
}
