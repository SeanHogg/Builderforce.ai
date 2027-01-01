/**
 * Districts not on the map (the design's far districts, M:2751-2755): a dashed 16.4 plot per top-level folder no district
 * on show covers, west of the towns (`FAR_COLUMN`), captioned with its name and how many files it holds. One dashed draw.
 */

import { Html } from '@react-three/drei';
import type { ThemeColors } from '../../../scene/themeColors';
import { FAR_SIZE } from './constructionGround';
import type { FarDistrict } from './constructionModel';
import { rectSegments } from './dashed';
import { SegmentLines } from './SegmentLines';

const PLOT_Y = 0.03;
const CAPTION_Y = 0.5;

/** The far district's caption: its folder and its file count, not loaded (data, no copy). */
export function farCaption(f: Pick<FarDistrict, 'name' | 'files'>): string {
    return `${f.name} · +${f.files}`;
}

function writeFar(f: FarDistrict, out: number[]): void {
    rectSegments(f.x, f.z, FAR_SIZE, FAR_SIZE, PLOT_Y, out);
}

export function FarDistricts({ districts, colors }: { districts: readonly FarDistrict[]; colors: ThemeColors }) {
    return <>
        <SegmentLines items={districts} write={writeFar} color={colors.border} dash={0.6} name="construction-far-districts" />
        {districts.map((f) => <Html key={f.slot} center position={[f.x, CAPTION_Y, f.z]} zIndexRange={[4, 1]}>
            <span className="aw-site-label" data-construction="far">{farCaption(f)}</span>
        </Html>)}
    </>;
}
