/**
 * The world layer of place landmarks (fidelity inventory WP-C1): every host place row whose `landmark` is in the place
 * registry's `landmark` group stands as its design landmark (the rocket on its pad, the knowledge brain, the ops yard, the
 * creations on their plinths…) at its design home, instead of a flat box. It is the adapter: it reads the shell's places, the
 * site state and the crowd, and hands each builder narrow props. Its rows' buttons are WP-F's place plates, pinned at each
 * landmark's label anchor (`LandmarkAnchor.label`) by the signs layer (`../signs/WorldSigns`): one plate system. Each
 * landmark group carries its place row's interaction tag (`landmarkHandle`), so WP-H's badges, selection and halos cover it.
 */

import { useContext, useMemo } from 'react';
// The shell's places.
import { WorkspaceSiteContext } from '../hq/siteContext';
import { useSiteState } from '../construction/constructionSite';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import { AGENT_WORLD_COPY_EN } from '../../../viewSpec/agentWorldCopy';
import { WorldActivityContext } from '../../../viewSpec/worldActivity';
import { useRoomModelRenderer } from '../hq/RoomModel';
import type { WorldLayerProps } from '../worldLayers';
import { isLandmarkAnchor, useBusyPlaceIds, usePlaceAnchors } from '../placeAnchors';
import { gateRoad } from './landmarkSites';
import { landmarkTones } from './landmarkTones';
import { PLACE_BUILDERS } from './placeBuilders';
import { landmarkHandle } from './landmarkHandle';
import { PlinthModel } from './PlinthModel';

export function WorldLandmarks({ colors, world, reducedMotion }: WorldLayerProps) {
    const site = useContext(WorkspaceSiteContext);
    const siteStatus = useSiteState()?.status;
    const places = usePlaceAnchors();
    const anchors = useMemo(() => places.filter(isLandmarkAnchor), [places]);
    const tones = useMemo(() => (world ? landmarkTones(colors, world) : null), [colors, world]);
    // The ONE busy source the place plates read too (`useBusyPlaceIds`), so a halo and its plate never disagree.
    const busy = useBusyPlaceIds(anchors);
    // A creation with a file of its own stands as that file, drawn as the room draws an uploaded model.
    const render = useRoomModelRenderer(site?.room, useContext(WorldActivityContext)?.copy ?? AGENT_WORLD_COPY_EN);
    const readFile = site?.room?.readModel;
    if (!site || !tones || !anchors.length) return null;
    return <group name="world-landmarks">
        {anchors.map((anchor) => {
            const Builder = PLACE_BUILDERS[anchor.kind];
            const here = busy.has(anchor.id);
            const road = gateRoad(anchor);
            const file = anchor.rows[0]?.model;
            const standing = file && readFile && render && <PlinthModel key={file.url} file={file} readFile={readFile} render={render} color={tones.yellow} />;
            return <group key={anchor.id} name={anchor.id} position={anchor.position} scale={U} userData={landmarkHandle(anchor, here, site)}>
                <Builder tones={tones} motion={!reducedMotion} busy={here} {...(road ? { road } : {})} {...(siteStatus ? { siteStatus } : {})} {...(standing ? { standing } : {})} />
            </group>;
        })}
    </group>;
}
