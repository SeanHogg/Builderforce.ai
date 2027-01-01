/**
 * Where the towns the host gave stand, with a building for each of their places (`townRows`, on `townSites`): the ONE layout the
 * towns layer draws, the plates pin to and the camera flies to. A town the host does not name does not stand. Design units. Pure.
 */

import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import type { TownFacts } from '../../../viewSpec/worldTowns';
import { rowsIn } from '../placeRegistry';
import { lampAt } from '../terrain/sceneryLayout';
import { TOWN_LOT, TOWN_SITES, townLots, townSize } from '../terrain/townSites';
import type { WorldTone } from '../../../scene/themeTokens';
import type { Solid } from '../solids/InstancedSolids';
import { buildingHeight, buildingParts, formOf, type BuildingForm } from './townBuildings';

type TownRow = AgentWorldRow & { town: TownFacts };

export interface TownBuilding {
    readonly row: TownRow;
    readonly form: BuildingForm;
    readonly x: number;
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
    readonly buildings: readonly TownBuilding[];
}

/** How high the paving lies: a building stands on it. */
export const PAVING = 0.16;
/** The sign at the town's south edge: its board's top. */
export const TOWN_SIGN_TOP = 2.5;

const isTownRow = (row: AgentWorldRow): row is TownRow => row.town !== undefined;

export function townStands(places: readonly AgentWorldRow[]): TownStand[] {
    const buildings = rowsIn(places, 'building').filter(isTownRow);
    return rowsIn(places, 'town').filter(isTownRow).map((row) => {
        const site = TOWN_SITES[row.town.town], own = buildings.filter((building) => building.town.town === row.town.town);
        const lots = townLots(site, own.length);
        return {
            row, x: site.x, z: site.z, scale: site.scale, ...townSize(site),
            buildings: own.map((building, i): TownBuilding => {
                const { x, z, scale } = lots[i]!, form = formOf(building.town.icon);
                return { row: building, form, x, z, scale, size: TOWN_LOT * scale, height: PAVING + buildingHeight(form) * scale };
            }),
        };
    });
}

/** The row of the town whose ground holds a point; null on open land. */
export const townAt = (towns: readonly TownStand[], point: { x: number; z: number }): string | null =>
    towns.find(({ x, z, width, depth }) => Math.abs(point.x - x) <= width / 2 && Math.abs(point.z - z) <= depth / 2)?.row.id ?? null;

/** The middle of a town's sign on the ground. */
export const townSignAt = ({ x, z, depth, scale }: TownStand): { x: number; z: number } => ({ x, z: z + depth / 2 - 0.35 * scale });

const CURB = { height: 0.1, width: 0.25 } as const;
const SIGN = { half: 1.7, board: 0.85, thick: 0.14, post: 0.16 } as const;

/** A town's ground, sign and lamps, in its colour. */
function groundOf(town: TownStand): Solid<WorldTone>[] {
    const { x, z, width, depth, scale, row: { town: { hue } } } = town, sign = townSignAt(town), top = TOWN_SIGN_TOP * scale;
    const half = SIGN.half * scale, thick = SIGN.thick * scale, board = SIGN.board * scale, post = SIGN.post * scale, corner = 0.5 * scale;
    return [
        { shape: 'box', x, y: 0, z, w: width, h: CURB.height, d: depth, tone: hue },
        { shape: 'box', x, y: 0, z, w: width - CURB.width * 2, h: PAVING, d: depth - CURB.width * 2, tone: 'ground' },
        { shape: 'box', ...sign, y: top - board, w: half * 2, h: board, d: thick, tone: hue },
        ...[-1, 1].map((side): Solid<WorldTone> => ({ shape: 'cyl', x: sign.x + side * half, y: 0, z: sign.z, w: post, h: top, d: post, tone: 'placePost' })),
        ...[-1, 1].flatMap((side) => lampAt(x + side * (width / 2 - corner), z + depth / 2 - corner, scale)),
    ];
}

const builtAt = ({ x, z, scale, form, row: { town: { hue } } }: TownBuilding): Solid<WorldTone>[] => buildingParts(form).map((part) => ({
    ...part, x: x + part.x * scale, y: PAVING + part.y * scale, z: z + part.z * scale,
    w: part.w * scale, h: part.h * scale, d: part.d * scale, tone: part.tone === 'hue' ? hue : part.tone,
}));

/** Everything the towns are built of, for one instanced draw per shape. */
export const townSolids = (towns: readonly TownStand[]): Solid<WorldTone>[] =>
    towns.flatMap((town) => [...groundOf(town), ...town.buildings.flatMap(builtAt)]);
