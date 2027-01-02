/**
 * The server depot's construction scenery (the design's courier and crates, M:2845-2847), at the Server Depot landmark's
 * anchor (WP-C1 `landmarkAnchors`, kind `depot`): the courier carries the map from the site office's door to the depot's
 * once a scan has read every file, and the upload queue waits as crates on the depot's dock. Built from the landmarks'
 * lit `Part`s and `Repeat`. Under reduced motion the courier stays parked at the depot and no frame is asked for.
 */

import { useMemo, useRef } from 'react';
import type { Group } from 'three';
import { useFrame } from '@react-three/fiber';
import type { ThemeColors } from '../../../scene/themeColors';
import { useIdleFrames } from '../../framePace';
import { Part, Repeat } from '../landmarks/parts';
import type { Shape } from '../worldShapes';
import type { Triple } from '../landmarks/landmarkSites';
import { courierAt, courierRoute, crateSpots } from './constructionModel';

const BODY: Shape = ['box', 1.5, 0.8, 0.9];
const BODY_AT: Triple = [0, 0.6, 0];
const CAB: Shape = ['box', 0.6, 0.5, 0.8];
const CAB_AT: Triple = [0.55, 1.2, 0];
const CRATE: Shape = ['box', 0.8, 0.7, 0.8];

export interface CourierProps {
    /** The depot's and the office's anchors (world units); no office = the courier waits at the depot. */
    depot: Triple;
    office: Triple | null;
    unit: number;
    moving: boolean;
    crates: number;
    colors: ThemeColors;
    reducedMotion: boolean;
}

export function Courier({ depot, office, unit, moving, crates, colors, reducedMotion }: CourierProps) {
    const route = useMemo(() => courierRoute(depot, office, unit), [depot, office, unit]);
    const queue = useMemo(() => crateSpots(crates, depot, unit), [crates, depot, unit]);
    const van = useRef<Group>(null);
    const parked = courierAt(0, reducedMotion, route);
    const askNext = useIdleFrames();
    useFrame((state) => {
        if (reducedMotion || !moving || !van.current) return;
        const at = courierAt(state.clock.getElapsedTime(), false, route);
        van.current.position.set(at.x, 0, at.z);
        van.current.rotation.y = at.heading;
        askNext();
    });
    return <>
        {moving && <group ref={van} name="construction-courier" position={[parked.x, 0, parked.z]} rotation={[0, parked.heading, 0]}>
            <Part shape={BODY} color={colors.worldAccent} at={BODY_AT} />
            <Part shape={CAB} color={colors.roomFloor} at={CAB_AT} />
        </group>}
        {queue.length > 0 && <Repeat shape={CRATE} color={colors.hall} at={queue} />}
    </>;
}
