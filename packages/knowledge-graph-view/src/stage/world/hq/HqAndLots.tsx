/**
 * The HQ quarter of the world (the fidelity inventory's WP-C2): the HQ room at the centre, the board behind it, the kiosks on
 * an arc in front and the website lots beyond. One world layer (`worldLayers.ts`, id `hq-and-lots`), reading the shell's places
 * (`WorkspaceSiteContext`) and the crowd (`WorldActivityContext`, for the kiosk screens). Everything is lit by the world's one
 * material and casts the sun's shadow; every object it draws carries its place row's interaction tag (`placeHandle`), so
 * WP-H's badges, hover and action bar route through `openPlace`. It replaced the old flat workspace-site layer: its meeting
 * area is now the HQ room, its slabs the board's cards and the lots, its door boxes the kiosks; its model gem is a plinth of
 * `WorldLandmarks` (WP-C1). Lot signs and Running badges are WP-F's (`lotAnchors`).
 */

import { useContext, useMemo } from 'react';
import { worldThemeOf } from '@builderforce/agent-world/placement';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import { AGENT_WORLD_COPY_EN } from '../../../viewSpec/agentWorldCopy';
import { WorldActivityContext } from '../../../viewSpec/worldActivity';
import type { WorldLayerProps } from '../worldLayers';
import { BoardCards } from '../board/BoardCards';
import { cardBand } from '../board/cardTexture';
import { Kiosks } from '../kiosk/Kiosk';
import { WebsiteLots } from '../lots/WebsiteLot';
import { HqRoom } from './HqRoom';
import { boardRows, classifyPlaces, hqRows, sharedPlaceHandle } from './hqLayout';
import { WorkspaceSiteContext } from './siteContext';

export function HqAndLots({ colors, world, reducedMotion }: WorldLayerProps) {
    const site = useContext(WorkspaceSiteContext);
    const activity = useContext(WorldActivityContext);
    const places = useMemo(() => classifyPlaces(site?.places ?? []), [site?.places]);
    if (!site) return null;
    const copy = activity?.copy ?? AGENT_WORLD_COPY_EN;
    const theme = world ? worldThemeOf(world.worldBg) : 'dark';
    const bands = places.cards.map((_, i) => (world ? cardBand(i, world) : colors.accent));
    const firstCard = places.cards[0];
    const hq = hqRows(site.places);
    const board = boardRows(site.places);
    return <group scale={U}>
        <HqRoom colors={colors} theme={theme} room={site.room} tag={hq.length ? sharedPlaceHandle(hq, site) : undefined} bands={bands} copy={copy}
            openBoard={firstCard ? () => site.openPlace(firstCard.id) : undefined} />
        <BoardCards rows={places.cards} colors={colors} world={world} copy={copy}
            tag={board.length ? sharedPlaceHandle(board, site) : undefined} />
        <Kiosks rows={places.kiosks} colors={colors} agents={activity?.agents ?? []} run={site.run} copy={copy}
            reducedMotion={reducedMotion} placeAction={site.placeAction} />
        <WebsiteLots rows={places.lots} colors={colors} world={world} folders={site.folders} run={site.run}
            reducedMotion={reducedMotion} placeAction={site.placeAction} />
    </group>;
}
