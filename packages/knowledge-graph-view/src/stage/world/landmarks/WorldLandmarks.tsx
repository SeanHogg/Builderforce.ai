/**
 * The world layer of place landmarks (fidelity inventory WP-C1): every host place row whose `landmark` is one of this
 * package's kinds stands as its design landmark (the rocket on its pad, the knowledge brain, the ops yard, the creations on
 * their plinths…) at its design home, instead of a flat box. Each landmark keeps a label anchor (`LandmarkAnchor.label`)
 * where its rows' buttons pin until the in-world plates take that point over.
 */

import { useContext, useMemo } from 'react';
import { Html } from '@react-three/drei';
// The shell's places (moves to `../hq/siteContext` when WP-C2 retires `WorkspaceSite.tsx`).
import { WorkspaceSiteContext } from '../../agents/WorkspaceSite';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import type { WorldLayerProps } from '../worldLayers';
import { LANDMARK_SITES, busyAnchorIds, landmarkAnchors, type LandmarkAnchor } from './landmarkSites';
import { landmarkTones } from './landmarkTones';
import { PLACE_BUILDERS } from './placeBuilders';

/** The anchors of the landmarks the current host places stand as (empty outside a workspace site). */
export function useLandmarkAnchors(): readonly LandmarkAnchor[] {
    const places = useContext(WorkspaceSiteContext)?.places;
    return useMemo(() => (places ? landmarkAnchors(places) : []), [places]);
}

function LandmarkLabel({ anchor, open }: { anchor: LandmarkAnchor; open: (id: string) => void }) {
    return <Html center position={[0, LANDMARK_SITES[anchor.kind].labelY, 0]} zIndexRange={[4, 1]}>
        {anchor.rows.map((row) => <button key={row.id} type="button" className="aw-site-label" onClick={() => open(row.id)}>{row.title}</button>)}
    </Html>;
}

export function WorldLandmarks({ colors, world, crowd, reducedMotion }: WorldLayerProps) {
    const site = useContext(WorkspaceSiteContext);
    const anchors = useLandmarkAnchors();
    const tones = useMemo(() => (world ? landmarkTones(colors, world) : null), [colors, world]);
    const busy = useMemo(() => busyAnchorIds(anchors, crowd?.shown), [anchors, crowd]);
    if (!site || !tones || !anchors.length) return null;
    return <group name="world-landmarks">
        {anchors.map((anchor) => {
            const Builder = PLACE_BUILDERS[anchor.kind];
            return <group key={anchor.id} name={anchor.id} position={anchor.position} scale={U}>
                <Builder tones={tones} motion={!reducedMotion} busy={busy.has(anchor.id)} anchor={anchor} />
                <LandmarkLabel anchor={anchor} open={site.openPlace} />
            </group>;
        })}
    </group>;
}
