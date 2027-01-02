/**
 * Where the towns the host gave stand, with a building for each of their places (`townRows`, on `townSites`): the ONE layout the
 * towns layer draws, the plates pin to and the camera flies to. A town the host does not name does not stand. Design units. Pure.
 */

import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import type { TownFacts } from '../../../viewSpec/worldTowns';
import { rowsIn } from '../placeRegistry';
import { TOWN_LOT, TOWN_SITES, townLots, townSize, type TownLot } from '../terrain/townSites';
import { buildingHeight, modelOf, type BuildingModel } from './townBuildings';

type TownRow = AgentWorldRow & { town: TownFacts };

export interface TownBuilding {
    readonly row: TownRow;
    readonly model: BuildingModel;
    readonly x: number;
    /** Where its tile lies. */
    readonly y: number;
    readonly z: number;
    /** The side of its lot, and how high it stands above the ground. */
    readonly size: number;
    readonly height: number;
    readonly scale: number;
}

export interface TownStand {
    readonly row: TownRow;
    readonly x: number;
    readonly z: number;
    readonly width: number;
    readonly depth: number;
    readonly scale: number;
    /** It lies on a plate of its own. Idea Town does not: its tiles lie on the beach, beside the sessions. */
    readonly plated: boolean;
    readonly buildings: readonly TownBuilding[];
    /** The lots nothing stands on. */
    readonly empty: readonly TownLot[];
}

/** How high a town's plate is, and how high a tile lies on open ground. */
export const PLATE_TOP = 0.68;
const ON_THE_GROUND = 0.05;
/** How high a tile is: a building stands on it. */
export const TILE_TOP = 0.24;

const isTownRow = (row: AgentWorldRow): row is TownRow => row.town !== undefined;

export function townStands(places: readonly AgentWorldRow[]): TownStand[] {
    const buildings = rowsIn(places, 'building').filter(isTownRow);
    return rowsIn(places, 'town').filter(isTownRow).map((row) => {
        const site = { ...TOWN_SITES[row.town.town], ...row.laid }, own = buildings.filter((building) => building.town.town === row.town.town);
        const lots = townLots(site, own.length), plated = row.town.town !== 'idea', y = plated ? PLATE_TOP * site.scale : ON_THE_GROUND;
        return {
            row, x: site.x, z: site.z, scale: site.scale, ...townSize(site), plated, empty: lots.slice(own.length),
            buildings: own.map((building, i): TownBuilding => {
                const { x, z, scale } = lots[i]!, model = modelOf(building.town.place);
                return { row: building, model, x, y, z, scale, size: TOWN_LOT * scale, height: y + (TILE_TOP + buildingHeight(model)) * scale };
            }),
        };
    });
}

/** The row of the town whose ground holds a point; null on open land. */
export const townAt = (towns: readonly TownStand[], point: { x: number; z: number }): string | null =>
    towns.find(({ x, z, width, depth }) => Math.abs(point.x - x) <= width / 2 && Math.abs(point.z - z) <= depth / 2)?.row.id ?? null;

type Point = readonly [x: number, y: number, z: number];

/** How high the signs hang, and how far in front of the town's edge and of a tile's middle. */
const SIGN = { y: 0.7, town: 0.6, tile: 2.3 } as const;

/** Where a town's sign hangs: at its south edge. */
export const townSignAt = ({ x, z, depth, scale }: TownStand): Point => [x, SIGN.y * scale, z + depth / 2 + SIGN.town * scale];
/** Where a building's sign hangs: at the front edge of its tile, so that it covers nothing of the building. */
export const buildingSignAt = ({ x, y, z, scale }: TownBuilding): Point => [x, y + TILE_TOP * scale, z + SIGN.tile * scale];
