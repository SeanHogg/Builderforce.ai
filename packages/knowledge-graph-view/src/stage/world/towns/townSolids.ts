/**
 * What a town is built of, for one merged draw: the plate it lies on with its glowing rim and the lights at its corners, a tile with
 * a rim of its own under every place, the place's model on it, and a small garden on every lot that is still empty. The systems
 * mockup's shapes and sizes. Design units. Pure.
 */

import type { WorldTone } from '../../../scene/themeTokens';
import type { Solid } from '../solids/solidModel';
import type { TownLot } from '../terrain/townSites';
import { buildingParts, type BuildingPart } from './townBuildings';
import { PLATE_TOP, TILE_TOP, type TownBuilding, type TownStand } from './townStands';

type TownSolid = Solid<WorldTone>;

/** Where a group of parts stands, how large, and the colour its `hue` is. */
interface Spot { x: number; y: number; z: number; scale: number; hue: WorldTone }

/** A part where its place stands. */
function stood({ x, y, z, w, h, d, round, tone, ...rest }: BuildingPart, at: Spot): TownSolid {
    const { scale } = at;
    return {
        ...rest, x: at.x + x * scale, y: at.y + y * scale, z: at.z + z * scale, w: w * scale, h: h * scale, d: d * scale,
        ...(round && { round: round * scale }), tone: tone === 'hue' ? at.hue : tone,
    };
}

/** How far the plate reaches past the town's own ground, all round together. */
const LIP = 0.7;
const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
/** From the town's edge to the middle of a light. */
const LIGHT_IN = 0.5;

function plateOf({ x, z, width, depth, scale, row: { town: { hue } } }: TownStand): TownSolid[] {
    const w = width / scale, d = depth / scale, spot: Spot = { x, y: 0, z, scale, hue };
    const layer = (tone: BuildingPart['tone'], y: number, h: number, lip: number, round: number, unlit?: true): BuildingPart =>
        ({ shape: 'box', x: 0, y, z: 0, w: w + lip, h, d: d + lip, round, tone, ...(unlit && { unlit }) });
    return [
        layer('townCliff', 0, 0.3, LIP, 1.6), layer('hue', 0.3, 0.16, LIP, 1.6, true), layer('townSlab', 0.44, PLATE_TOP - 0.44, 0, 1.4),
        ...CORNERS.flatMap(([a, b]): BuildingPart[] => {
            const px = a * (w / 2 - LIGHT_IN), pz = b * (d / 2 - LIGHT_IN);
            return [
                { shape: 'cyl', x: px, y: PLATE_TOP, z: pz, w: 0.12, h: 1.1, d: 0.12, sides: 12, tone: 'townSlate' },
                { shape: 'ball', x: px, y: 1.7, z: pz, w: 0.4, h: 0.4, d: 0.4, tone: 'townLit', unlit: true },
            ];
        }),
    ].map((part) => stood(part, spot));
}

/** A tile and its rim, in the town's colour. */
const TILE: readonly BuildingPart[] = [
    { shape: 'box', x: 0, y: 0, z: 0, w: 4.5, h: 0.12, d: 4.5, round: 0.85, tone: 'hue', unlit: true },
    { shape: 'box', x: 0, y: 0.1, z: 0, w: 4.14, h: TILE_TOP - 0.1, d: 4.14, round: 0.7, tone: 'townPad' },
];

const LAWN = 0.1;
const TREES = [[-1, -0.9, 1.3], [1, -0.4, 1], [-0.3, 1, 1.15]] as const;
/** What grows where nothing was built yet. */
const GARDEN: readonly BuildingPart[] = [
    { shape: 'box', x: 0, y: 0, z: 0, w: 4.2, h: LAWN, d: 4.2, round: 0.8, tone: 'townLeaf' },
    ...TREES.flatMap(([x, z, s]): BuildingPart[] => [
        { shape: 'cyl', x, y: LAWN, z, w: 0.2 * s, h: 0.5 * s, d: 0.2 * s, top: 0.9, sides: 6, tone: 'townWood' },
        { shape: 'cone', x, y: LAWN + 0.35 * s, z, w: 1.1 * s, h: 0.95 * s, d: 1.1 * s, sides: 8, tone: 'townLeaf' },
        { shape: 'cone', x, y: LAWN + 0.85 * s, z, w: 0.8 * s, h: 0.8 * s, d: 0.8 * s, sides: 8, tone: 'townLeafLight' },
    ]),
];

function builtAt({ x, y, z, scale, model, row: { town: { hue } } }: TownBuilding): TownSolid[] {
    const spot: Spot = { x, y, z, scale, hue };
    return [...TILE.map((part) => stood(part, spot)), ...buildingParts(model).map((part) => stood(part, { ...spot, y: y + TILE_TOP * scale }))];
}

const gardenAt = ({ x, z, scale }: TownLot, y: number, hue: WorldTone): TownSolid[] => GARDEN.map((part) => stood(part, { x, y, z, scale, hue }));

/** Everything a town is built of. */
export function townSolids(town: TownStand): TownSolid[] {
    const built = town.buildings.flatMap(builtAt);
    if (!town.plated) return built;
    return [...plateOf(town), ...built, ...town.empty.flatMap((lot) => gardenAt(lot, PLATE_TOP * town.scale, town.row.town.hue))];
}
