/**
 * The roads between the towns with their lamps, wherever people put the towns: the contract's way round what stands between two of them
 * (`roadBetween`), laid in one length per lamp with a round plate at each bend. Design units. Pure.
 */

import { ROAD_CLEARANCE, fixedSites, roadBetween, roadBlocks, type FixedSite, type RoadPoint } from '@builderforce/creation-canvas-contract';
import { lamp, roadBend, roadLength } from './sceneryPieces';
import { isOn, type SceneryPiece } from './sceneryPlan';
import { TOWN_ROADS, isTownId, townSize, type TownId, type TownSite } from './townSites';
import { isDryLand, type GroundRect } from './worldTerrain';

export type TownSites = Readonly<Record<TownId, TownSite>>;

const LAMP = { every: 6, side: ROAD_CLEARANCE - 0.05, scale: 1.6 } as const;
/** How far a road runs in under a town's plate. */
const UNDER = 1;

export const townRect = (site: TownSite): GroundRect => {
    const { width, depth } = townSize(site);
    return { x: site.x - width / 2, y: site.z - depth / 2, w: width, h: depth };
};

/** One road along its bends. A length that would cross taken ground is left out with its lamp. */
function laid(name: string, bends: readonly RoadPoint[], taken: readonly GroundRect[]): SceneryPiece[] {
    const pieces: SceneryPiece[] = [], last = bends.length - 2;
    let count = 0;
    for (let leg = 0; leg <= last; leg += 1) {
        const from = bends[leg]!, to = bends[leg + 1]!, far = Math.hypot(to.x - from.x, to.z - from.z);
        if (!(far > 0)) continue;
        const dx = (to.x - from.x) / far, dz = (to.z - from.z) / far;
        const start = leg === 0 ? -UNDER : 0, length = far - start + (leg === last ? UNDER : 0);
        const lengths = Math.max(1, Math.round(length / LAMP.every)), piece = length / lengths;
        const at = (run: number): RoadPoint => ({ x: from.x + dx * (start + run), z: from.z + dz * (start + run) });
        for (let i = 0; i < lengths; i += 1, count += 1) {
            const spots = [0, 0.25, 0.5, 0.75, 1].map((share) => at((i + share) * piece));
            if (spots.some((spot) => isOn(spot.x, spot.z, taken, LAMP.side))) continue;
            const { x, z } = at((i + 0.5) * piece), side = count % 2 ? LAMP.side : -LAMP.side;
            pieces.push({
                id: `road:${name}:${count}`, x, z,
                solids: [
                    ...(i === 0 && leg > 0 ? roadBend(from.x, from.z) : []),
                    ...roadLength(x, z, piece, Math.atan2(dx, dz)), ...lamp(x + dz * side, z - dx * side, LAMP.scale),
                ],
            });
        }
    }
    return pieces;
}

/** `sites`: the always-taken ground as people laid it; absent, as it was designed. The towns themselves are where `towns` has them. */
export function townRoads(towns: TownSites, taken: readonly GroundRect[], sites: readonly FixedSite[] = fixedSites()): SceneryPiece[] {
    const now = sites.map((site): FixedSite => (isTownId(site.id) ? { ...site, rect: townRect(towns[site.id]) } : site));
    return TOWN_ROADS.flatMap(([from, to]) => {
        const bends = roadBetween(townRect(towns[from]), townRect(towns[to]), roadBlocks(now, from, to), isDryLand);
        return bends ? laid(`${from}-${to}`, bends, taken) : [];
    });
}
