/**
 * What the scenery has to leave free in this World: the sessions' areas, the ground round each place that stands, and the towns where
 * people put them. Each answer stays the same one until that ground itself changes, so a renamed session or a new run replants nothing.
 */

import { useContext, useMemo } from 'react';
import { DESIGN_LAYOUT, fixedSites, sitesAsLaid, spotRect } from '@builderforce/creation-canvas-contract';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { takenGround } from '../../../viewSpec/sessions/worldSessions';
import { useSiteState } from '../construction/constructionSite';
import { WorkspaceSiteContext } from '../hq/siteContext';
import { usePlaceAnchors, type PlaceAnchor } from '../placeAnchors';
import { yardGround, yardLandmarks, type YardLandmark } from './cityBlocks';
import { clearGround, decorSolids, detailSolids, islandSolids, roadSolids, type SceneryGround, type SceneryLevel } from './sceneryLayout';
import type { ScenerySolid } from './sceneryPieces';
import type { TownSites } from './sceneryRoads';
import { TOWN_SITES } from './townSites';
import type { GroundRect } from './worldTerrain';

/** Half the ground kept free round a kiosk or a landmark. */
const PLACE_ROOM = 2.6;

/** The ground round every place that stands by itself; a town's buildings stand on the town's own. */
export const placeRooms = (anchors: readonly Pick<PlaceAnchor, 'group' | 'position'>[]): GroundRect[] =>
    anchors.filter(({ group }) => group === 'kiosk' || group === 'landmark')
        .map(({ position: [x, , z] }) => ({ x: x / U - PLACE_ROOM, y: z / U - PLACE_ROOM, w: PLACE_ROOM * 2, h: PLACE_ROOM * 2 }));

/** The towns, each where people put it or else where the design has it. */
export const townsAsLaid = (places: readonly Pick<AgentWorldRow, 'town' | 'laid'>[]): TownSites => ({
    ...TOWN_SITES,
    ...Object.fromEntries(places.flatMap(({ town, laid }) => (town && !town.place && laid ? [[town.town, { ...TOWN_SITES[town.town], x: laid.x, z: laid.z }]] : []))),
});

/** The same object for as long as it says the same. It is read only when it is another one, so keep `value` between renders. */
function useSettled<T>(value: T): T {
    const key = useMemo(() => JSON.stringify(value), [value]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    return useMemo(() => value, [key]);
}

export function useSceneryGround(): { readonly taken: readonly GroundRect[]; readonly ground: SceneryGround } {
    const site = useContext(WorkspaceSiteContext), anchors = usePlaceAnchors();
    const sessions = site?.sessions, rows = site?.places;
    const taken = useSettled(useMemo(() => takenGround(sessions).map(({ x, y, w, h }): GroundRect => ({ x, y, w, h })), [sessions]));
    const { things, scenery, decor } = site?.build?.layout ?? DESIGN_LAYOUT;
    // Each by itself: a tree that is moved leaves the towns, and so the roads, as they were.
    // A moved HQ or district takes its ground along, and nothing grows through it there.
    const places = useSettled(useMemo(() => [...placeRooms(anchors), ...Object.values(things).map(spotRect)], [anchors, things]));
    const towns = useSettled(useMemo(() => townsAsLaid(rows ?? []), [rows]));
    const sites = useSettled(useMemo(() => sitesAsLaid(fixedSites(), { things }), [things]));
    const layout = useSettled(useMemo(() => ({ scenery, decor }), [scenery, decor]));
    const ground = useMemo((): SceneryGround => ({ places, towns, sites, layout }), [places, towns, sites, layout]);
    return { taken, ground };
}

const NO_YARDS: readonly YardLandmark[] = [];

/** The yards' landmarks that are drawn as scenery now: some only while there is no project, when the site is `idle`. */
export function useYardLandmarks(): readonly YardLandmark[] {
    const { taken, ground: { places, towns } } = useSceneryGround();
    const idle = useSiteState()?.status === 'idle', anchors = usePlaceAnchors();
    return useSettled(useMemo(
        () => (idle ? yardLandmarks(new Set(anchors.map(({ kind }) => kind)), clearGround(taken, { places, towns })) : NO_YARDS),
        [idle, anchors, taken, places, towns],
    ));
}

/** What the island's own pieces have to leave free: all of `useSceneryGround`, and the yards' landmarks. Build asks the same. */
export function usePieceGround(): ReturnType<typeof useSceneryGround> {
    const { taken, ground } = useSceneryGround(), yards = useYardLandmarks();
    const places = useMemo(() => [...(ground.places ?? []), ...yards.map(yardGround)], [ground.places, yards]);
    return { taken, ground: useMemo(() => ({ ...ground, places }), [ground, places]) };
}

/** What people put down themselves. */
export function useDecorations(): readonly ScenerySolid[] {
    const decor = useSettled((useContext(WorkspaceSiteContext)?.build?.layout ?? DESIGN_LAYOUT).decor);
    return useMemo(() => decorSolids(decor), [decor]);
}

/** All the island's own scenery that is drawn now. Only the part that changed is laid out again. */
export function useScenery(level: SceneryLevel): readonly ScenerySolid[] {
    const { taken, ground: { places, towns, sites, layout } } = usePieceGround();
    const scenery = useSettled(layout?.scenery);
    const roads = useMemo(() => roadSolids(level, taken, { towns, sites }), [level, taken, towns, sites]);
    const island = useMemo(() => islandSolids(level, taken, { places, towns, layout: { ...DESIGN_LAYOUT, scenery: scenery ?? {} } }), [level, taken, places, towns, scenery]);
    const details = useMemo(() => detailSolids(level, taken, places), [level, taken, places]);
    return useMemo(() => [...roads, ...island, ...details], [roads, island, details]);
}
