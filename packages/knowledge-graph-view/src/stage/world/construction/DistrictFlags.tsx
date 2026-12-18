/**
 * A surveyor's flag per district while a scan counts and reads it (the design's flags, M:2736-2740, M:2837): a pole, a
 * yellow cloth and a caption with the district's name and its file count. One instanced draw (`Repeat`) for the poles,
 * one for the cloths; the captions are the world's site labels.
 */

import { useMemo } from 'react';
import { Html } from '@react-three/drei';
import type { ThemeColors } from '../../../scene/themeColors';
import { Repeat } from '../landmarks/parts';
import type { Shape } from '../worldShapes';
import type { Triple } from '../landmarks/landmarkSites';
import type { SiteDistrict } from './constructionModel';

const POLE: Shape = ['cyl', 0.05, 0.05, 3, 8];
const POLE_Y = 1.5;
const CLOTH: Shape = ['box', 1.1, 0.6, 0.04];
const CLOTH_AT = { x: 0.58, y: 2.65 } as const;
const CAPTION_Y = 4;

/** The flag's caption: the district and how many files it holds (data, no copy). */
export function flagCaption(d: Pick<SiteDistrict, 'name' | 'files'>): string {
    return `${d.name} · ${d.files}`;
}

export function DistrictFlags({ districts, colors }: { districts: readonly SiteDistrict[]; colors: ThemeColors }) {
    const poles = useMemo(() => districts.map((d): Triple => [d.x, POLE_Y, d.z]), [districts]);
    const cloths = useMemo(() => districts.map((d): Triple => [d.x + CLOTH_AT.x, CLOTH_AT.y, d.z]), [districts]);
    return <>
        <Repeat shape={POLE} color={colors.nodeTop} at={poles} />
        <Repeat shape={CLOTH} color={colors.warnTop} at={cloths} />
        {districts.map((d) => <Html key={d.key} center position={[d.x, CAPTION_Y, d.z]} zIndexRange={[4, 1]}>
            <span className="aw-site-label" data-construction="flag">{flagCaption(d)}</span>
        </Html>)}
    </>;
}
