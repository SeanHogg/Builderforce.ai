/**
 * The world layer of place landmarks (fidelity inventory WP-C1): every host place row whose `landmark` is one of this
 * package's kinds stands as its design landmark (the rocket on its pad, the knowledge brain, the ops yard, the creations on
 * their plinths…) at its design home, instead of a flat box. Its rows' buttons are WP-F's place plates, pinned at each
 * landmark's label anchor (`LandmarkAnchor.label`) by the signs layer (`../signs/WorldSigns`): one plate system.
 */

import { useContext, useMemo } from 'react';
// The shell's places (moves to `../hq/siteContext` when WP-C2 retires `WorkspaceSite.tsx`).
import { WorkspaceSiteContext } from '../../agents/WorkspaceSite';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import type { WorldLayerProps } from '../worldLayers';
import { busyAnchorIds, landmarkAnchors, type LandmarkAnchor } from './landmarkSites';
import { landmarkTones } from './landmarkTones';
import { PLACE_BUILDERS } from './placeBuilders';

/** The anchors of the landmarks the current host places stand as (empty outside a workspace site). */
export function useLandmarkAnchors(): readonly LandmarkAnchor[] {
    const places = useContext(WorkspaceSiteContext)?.places;
    return useMemo(() => (places ? landmarkAnchors(places) : []), [places]);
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
            </group>;
        })}
    </group>;
}
