/**
 * What the scenery has to leave free in this World: the sessions' areas, the ground round each place that stands, and the towns where
 * people put them. Each answer stays the same one until that ground itself changes, so a renamed session or a new run replants nothing.
 */

import { useContext, useMemo } from 'react';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { standsOnGround } from '../../../viewSpec/sessions/worldSessions';
import { WorkspaceSiteContext } from '../hq/siteContext';
import { usePlaceAnchors, type PlaceAnchor } from '../placeAnchors';
import type { SceneryGround, TownSites } from './sceneryLayout';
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

/** The same object for as long as it says the same. */
function useSettled<T>(value: T): T {
    const key = JSON.stringify(value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    return useMemo(() => value, [key]);
}

export function useSceneryGround(): { readonly taken: readonly GroundRect[]; readonly ground: SceneryGround } {
    const site = useContext(WorkspaceSiteContext), anchors = usePlaceAnchors();
    const sessions = site?.sessions, list = sessions?.list, others = sessions?.taken, rows = site?.places;
    const taken = useSettled(useMemo(() => [...(list ?? []).filter(standsOnGround).map(({ stand: { area } }) => area), ...(others ?? [])]
        .map(({ x, y, w, h }): GroundRect => ({ x, y, w, h })), [list, others]));
    const ground = useSettled(useMemo((): SceneryGround => ({ places: placeRooms(anchors), towns: townsAsLaid(rows ?? []) }), [anchors, rows]));
    return { taken, ground };
}
