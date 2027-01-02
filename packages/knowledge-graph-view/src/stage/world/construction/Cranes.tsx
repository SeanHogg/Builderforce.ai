/**
 * Tower cranes (the design's `makeCrane`, M:2690-2695, M:2839-2840): one beside each building being read, or one over
 * each district while the layout is pending. The jib swings (`jibAngle`); under reduced motion it holds still and no frame
 * is asked for. At most four cranes, built from the landmarks' lit `Part`s (geometry and material freed on unmount).
 */

import { useRef } from 'react';
import type { Group } from 'three';
import { useFrame } from '@react-three/fiber';
import type { ThemeColors } from '../../../scene/themeColors';
import { useIdleFrames } from '../../framePace';
import { Part } from '../landmarks/parts';
import type { Shape } from '../worldShapes';
import type { Triple } from '../landmarks/landmarkSites';
import { jibAngle, type WorkSite } from './constructionModel';

/** The mast's height (the design's H = 8.5). */
export const CRANE_HEIGHT = 8.5;

const MAST: Shape = ['box', 0.35, CRANE_HEIGHT, 0.35];
const MAST_AT: Triple = [0, CRANE_HEIGHT / 2, 0];
const JIB_AT: Triple = [0, CRANE_HEIGHT, 0];
/** On the jib, relative to the mast top: the arm, the counterweight, the cable and the hook block (M:2693). */
const ARM: Shape = ['box', 6.4, 0.22, 0.22];
const ARM_AT: Triple = [2.2, 0, 0];
const WEIGHT: Shape = ['box', 0.9, 0.7, 0.7];
const WEIGHT_AT: Triple = [-1.3, -0.1, 0];
const CABLE: Shape = ['box', 0.05, 2.6, 0.05];
const CABLE_AT: Triple = [4.6, -1.3, 0];
const HOOK: Shape = ['box', 0.9, 0.5, 0.9];
const HOOK_AT: Triple = [4.6, -2.8, 0];

export function Cranes({ sites, colors, reducedMotion }: { sites: readonly WorkSite[]; colors: ThemeColors; reducedMotion: boolean }) {
    const jibs = useRef<(Group | null)[]>([]);
    const askNext = useIdleFrames();
    useFrame((state) => {
        if (reducedMotion || !sites.length) return;
        const now = state.clock.getElapsedTime();
        jibs.current.forEach((jib, i) => { if (jib) jib.rotation.y = jibAngle(now, i, false); });
        askNext();
    });
    return <>
        {sites.map((site, i) => <group key={i} position={[site.x, 0, site.z]} name="construction-crane">
            <Part shape={MAST} color={colors.warnTop} at={MAST_AT} />
            <group ref={(jib) => { jibs.current[i] = jib; }} position={JIB_AT} rotation={[0, jibAngle(0, i, reducedMotion), 0]}>
                <Part shape={ARM} color={colors.warnTop} at={ARM_AT} />
                <Part shape={WEIGHT} color={colors.worldWall} at={WEIGHT_AT} />
                <Part shape={CABLE} color={colors.nodeTop} at={CABLE_AT} />
                <Part shape={HOOK} color={colors.hall} at={HOOK_AT} />
            </group>
        </group>)}
    </>;
}
