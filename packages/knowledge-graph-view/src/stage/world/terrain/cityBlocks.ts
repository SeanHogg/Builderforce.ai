/**
 * What stands round the HQ while there is no project: the design's city blocks on their districts' ground, and the yards' landmarks.
 * It is scenery, as a tree is: nobody's code, without names and without anything to press. Where a place of the person's own stands,
 * that place is drawn and not this. Sizes and sites are the code city's own (`CITY_GEOMETRY`, `DISTRICT_GRID`, `LANDMARK_SITES`).
 * Design units. Pure.
 */

import { CITY_GEOMETRY, DISTRICT_GRID, areasOverlap } from '@builderforce/creation-canvas-contract';
import type { ThemeColors } from '../../../scene/themeColors';
import { LANDMARK_SITES, type LandmarkKind } from '../landmarks/landmarkSites';
import type { Solid } from '../solids/solidModel';
import type { GroundRect } from './worldTerrain';

export type CityTone = 'envelope' | 'border' | 'district' | 'road';
/** The theme's own tones for it: the same the code city is painted in. */
export const cityTones = ({ envelope, border, district, road }: Pick<ThemeColors, CityTone>): Record<CityTone, string> => ({ envelope, border, district, road });

/** The storeys of each block in the design's four districts: west and east behind, then west and east in front. */
const DISTRICTS: readonly { readonly side: 1 | -1; readonly row: number; readonly storeys: readonly number[] }[] = [
    { side: -1, row: 0, storeys: [4, 2, 3] },
    { side: 1, row: 0, storeys: [3, 1, 2] },
    { side: -1, row: 1, storeys: [2] },
    { side: 1, row: 1, storeys: [2, 2] },
];
const STOREY = { pitch: 1.3, height: 1.22, line: 0.08, lineOver: 0.06 } as const;
const PLATE = 0.24;
const ROAD = { width: 2, height: 0.05, y: 0.005 } as const;

const { buildingPitch: PITCH, districtColumns: COLUMNS, districtPadding: PADDING, footprint: FOOT, plazaRadius: PLAZA } = CITY_GEOMETRY;

const around = (x: number, z: number, w: number, d = w): GroundRect => ({ x: x - w / 2, y: z - d / 2, w, h: d });
const isFree = (rect: GroundRect, clear: readonly GroundRect[]): boolean => !clear.some((other) => areasOverlap(rect, other));
const slab = (tone: CityTone, x: number, y: number, z: number, w: number, h: number, d: number): Solid<CityTone> => ({ shape: 'box', tone, x, y, z, w, h, d });

const block = (x: number, z: number, storeys: number): Solid<CityTone>[] => Array.from({ length: storeys }, (_, i) => PLATE + i * STOREY.pitch).flatMap((y) => [
    slab('envelope', x, y, z, FOOT, STOREY.height, FOOT),
    slab('border', x, y + STOREY.height, z, FOOT + STOREY.lineOver, STOREY.line, FOOT + STOREY.lineOver),
]);

/** The road from the plaza's edge out to the middle of a district, left out where it would cross `clear`. */
function road(hq: { x: number; z: number }, x: number, z: number, clear: readonly GroundRect[]): Solid<CityTone>[] {
    const far = Math.hypot(x - hq.x, z - hq.z), length = far - PLAZA;
    if (!(length > 0)) return [];
    const at = (run: number) => ({ x: hq.x + ((x - hq.x) * run) / far, z: hq.z + ((z - hq.z) * run) / far });
    const steps = Math.ceil(length / ROAD.width);
    for (let i = 0; i <= steps; i += 1) {
        const spot = at(PLAZA + (length * i) / steps);
        if (!isFree(around(spot.x, spot.z, ROAD.width), clear)) return [];
    }
    const middle = at(PLAZA + length / 2);
    return [{ ...slab('road', middle.x, ROAD.y, middle.z, ROAD.width, ROAD.height, length), turn: Math.atan2(x - hq.x, z - hq.z) }];
}

/**
 * The blocks with their ground and roads. A district goes as a whole where something else has its ground; `taken` is the sessions' areas,
 * `clear` all the ground that is not free.
 */
export function cityBlocks(hq: { x: number; z: number }, taken: readonly GroundRect[], clear: readonly GroundRect[]): Solid<CityTone>[] {
    return DISTRICTS.flatMap(({ side, row, storeys }) => {
        const x = side * DISTRICT_GRID.side, z = DISTRICT_GRID.firstZ + row * DISTRICT_GRID.pitch;
        const rows = Math.ceil(storeys.length / COLUMNS), w = COLUMNS * PITCH + PADDING, d = rows * PITCH + PADDING;
        if (!isFree(around(x, z, w, d), clear)) return [];
        return [
            ...road(hq, x, z, taken), slab('district', x, 0, z, w, PLATE, d),
            ...storeys.flatMap((high, i) => block(x + ((i % COLUMNS) - (COLUMNS - 1) / 2) * PITCH, z + (Math.floor(i / COLUMNS) - (rows - 1) / 2) * PITCH, high)),
        ];
    });
}

/** The landmarks the design has in the yards round the city: the tank, the workshop, the depot, the domed lab, the gateway and the gantry. */
const YARD_KINDS = ['data', 'workshop', 'depot', 'testlab', 'gateway', 'launch'] as const satisfies readonly LandmarkKind[];
/** Ground a landmark covers. */
const LANDMARK_SIZE = 5.2;

export interface YardLandmark { readonly kind: LandmarkKind; readonly at: readonly [number, number, number] }

/** The ground it covers: the rest of the scenery leaves it free. */
export const yardGround = ({ at: [x, , z] }: YardLandmark): GroundRect => around(x, z, LANDMARK_SIZE);

/** The yards' landmarks that no place of the person's own stands for. */
export const yardLandmarks = (own: ReadonlySet<string | null>, clear: readonly GroundRect[]): YardLandmark[] => YARD_KINDS.flatMap((kind) => {
    const [x, z] = LANDMARK_SITES[kind].home;
    return own.has(kind) || !isFree(around(x, z, LANDMARK_SIZE), clear) ? [] : [{ kind, at: [x, 0, z] as const }];
});
