/**
 * The ground while a session looks for its place (the design's `paintGround`): open land lit, all that is taken hatched, and a dashed
 * line along the shore. It asks the placement rule's own facts (`isDryLand`, the obstacles), so what is lit is what is allowed. Pure.
 */

import { AREA_SLACK, type GroundObstacle } from '@builderforce/creation-canvas-contract';
import type { GroundPoint, Ribbons, Tone } from '../field/ribbons';
import { coastRing } from '../terrain/coastline';
import { WET_SAND, WORLD_BOUNDS, isDryLand, type GroundRect } from '../terrain/worldTerrain';

/** A stretch along a line. */
export type Run = readonly [from: number, to: number];
interface Row { z: number; runs: readonly Run[] }

/** The land is lit in rows this deep; the grid's lines lie this far apart. */
const ROW = 1;
const GRID = 4;
const SHORE_POINTS = 720;
/** So many points of the shore are one dash, and as many more its gap with the next. */
const DASH = 4, DASH_AND_GAP = 6;
const HATCH = 1.4;
const HALF = { line: 0.03, shore: 0.14, hatch: 0.1, edge: 0.1 } as const;

let land: readonly Row[] | null = null;

/** The island's dry land, row by row. Worked out once: the island does not change. */
export function dryRows(): readonly Row[] {
    if (land) return land;
    const rows: Row[] = [], west = Math.floor(WORLD_BOUNDS.x), east = Math.ceil(WORLD_BOUNDS.x + WORLD_BOUNDS.w);
    for (let z = Math.floor(WORLD_BOUNDS.y) + ROW / 2; z < WORLD_BOUNDS.y + WORLD_BOUNDS.h; z += ROW) {
        const runs: Run[] = [];
        let from: number | null = null;
        for (let x = west; x <= east; x += 1) {
            const dry = x < east && isDryLand(x + 0.5, z);
            if (dry && from === null) from = x;
            else if (!dry && from !== null) { runs.push([from, x]); from = null; }
        }
        if (runs.length) rows.push({ z, runs });
    }
    land = rows;
    return rows;
}

let shore: readonly (readonly GroundPoint[])[] | null = null;

/** The dashes along the shore. Worked out once, as the land is. */
function shoreDashes(): readonly (readonly GroundPoint[])[] {
    if (shore) return shore;
    const ring = coastRing(WET_SAND, SHORE_POINTS), dashes: GroundPoint[][] = [];
    const at = (point: number): GroundPoint => ({ x: ring[(point % SHORE_POINTS) * 2]!, z: ring[(point % SHORE_POINTS) * 2 + 1]! });
    for (let point = 0; point < SHORE_POINTS; point += DASH_AND_GAP) dashes.push(Array.from({ length: DASH + 1 }, (_, i) => at(point + i)));
    shore = dashes;
    return dashes;
}

/** What is left of some stretches without others. */
export function without(runs: readonly Run[], cuts: readonly Run[]): Run[] {
    let left = [...runs];
    for (const [from, to] of cuts) {
        left = left.flatMap(([a, b]): Run[] => (to <= a || from >= b ? [[a, b]] : [...(from > a ? [[a, from] as const] : []), ...(to < b ? [[to, b] as const] : [])]));
    }
    return left;
}

/** The open land, row by row: dry, and under nothing that is taken. */
export function openRows(taken: readonly GroundRect[]): Row[] {
    return dryRows().map(({ z, runs }) => ({
        z, runs: without(runs, taken.filter((rect) => rect.y < z + ROW / 2 - AREA_SLACK && rect.y + rect.h > z - ROW / 2 + AREA_SLACK).map((rect): Run => [rect.x, rect.x + rect.w])),
    }));
}

/** The slanting lines that fill a rectangle, each cut at its edges. */
export function hatchOf({ x, y, w, h }: GroundRect): [GroundPoint, GroundPoint][] {
    const lines: [GroundPoint, GroundPoint][] = [];
    for (let sum = x + y + HATCH; sum < x + w + y + h; sum += HATCH) {
        const east = Math.min(x + w, sum - y), west = Math.max(x, sum - (y + h));
        lines.push([{ x: east, z: sum - east }, { x: west, z: sum - west }]);
    }
    return lines;
}

export interface LitTones { open: Tone; grid: Tone; shore: Tone; taken: Tone; hatch: Tone; edge: Tone }

/** Draws it all at height `y`. */
export function drawLitGround(ribbons: Ribbons, obstacles: readonly GroundObstacle[], tones: LitTones, y: number): void {
    const taken = obstacles.map(({ rect }) => rect), rows = openRows(taken);
    for (const { z, runs } of rows) {
        const lined = Math.floor(z) % GRID === 0;
        for (const [from, to] of runs) {
            ribbons.strip([{ x: from, z }, { x: to, z }], ROW / 2, y, tones.open);
            if (lined) ribbons.strip([{ x: from, z: z - ROW / 2 }, { x: to, z: z - ROW / 2 }], HALF.line, y, tones.grid);
        }
    }
    const last = rows[rows.length - 1];
    for (let x = Math.ceil(WORLD_BOUNDS.x / GRID) * GRID; x < WORLD_BOUNDS.x + WORLD_BOUNDS.w; x += GRID) {
        let from: number | null = null;
        for (const { z, runs } of rows) {
            const open = runs.some(([a, b]) => x >= a && x < b);
            if (open && from === null) from = z - ROW / 2;
            else if (!open && from !== null) { ribbons.strip([{ x, z: from }, { x, z: z - ROW / 2 }], HALF.line, y, tones.grid); from = null; }
        }
        if (from !== null && last) ribbons.strip([{ x, z: from }, { x, z: last.z + ROW / 2 }], HALF.line, y, tones.grid);
    }
    for (const rect of taken) {
        const middle = rect.x + rect.w / 2;
        ribbons.strip([{ x: middle, z: rect.y }, { x: middle, z: rect.y + rect.h }], rect.w / 2, y, tones.taken);
        for (const line of hatchOf(rect)) ribbons.strip(line, HALF.hatch, y, tones.hatch);
        ribbons.outline({ x: middle, z: rect.y + rect.h / 2, width: rect.w, depth: rect.h }, HALF.edge, y, tones.edge);
    }
    for (const dash of shoreDashes()) ribbons.strip(dash, HALF.shore, y, tones.shore);
}
