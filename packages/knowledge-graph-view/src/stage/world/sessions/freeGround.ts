/**
 * The World's open ground as a grid: which of its cells are free, and the nearest free ones for an area of a given size. Spots and
 * sizes go by this grid, so one more object seldom changes a size, and looking for a spot stays quick for hundreds of sessions. Pure.
 */

import { AREA_SLACK, groundSettled } from '@builderforce/creation-canvas-contract';
import { WORLD_BOUNDS, isDryLand, type GroundRect } from '../terrain/worldTerrain';

const CELL = 4;
/** Ground kept free round a session nobody placed, so its neighbours can be told apart. */
export const AISLE = 1;
/** Where the first one goes: just east of the quarter, where a board's objects have always stood. */
export const FIRST_SPOT = { x: 66, y: 0 };
/** Dry land is asked at most this far apart along an area. */
const SHORE_STEP = 2;

export function isDry({ x, y, w, h }: GroundRect): boolean {
    const across = Math.max(1, Math.ceil(w / SHORE_STEP)), down = Math.max(1, Math.ceil(h / SHORE_STEP));
    for (let i = 0; i <= across; i += 1) {
        for (let j = 0; j <= down; j += 1) if (!isDryLand(x + (w * i) / across, y + (h * j) / down)) return false;
    }
    return true;
}

const toCells = (length: number): number => Math.ceil(length / CELL - 1e-9);
/** The cell a length from the world's edge begins or ends in. An area's corner is rounded, so a hair over the line is on it. */
const firstCell = (length: number): number => Math.floor((length + AREA_SLACK) / CELL);
const lastCell = (length: number): number => Math.ceil((length - AREA_SLACK) / CELL);
const columns = Math.floor(WORLD_BOUNDS.w / CELL), rows = Math.floor(WORLD_BOUNDS.h / CELL);

/** The size that fills whole cells, its aisle left free. */
export const wholeCells = (w: number, h: number): { w: number; h: number } => ({ w: toCells(w + AISLE) * CELL - AISLE, h: toCells(h + AISLE) * CELL - AISLE });

/** An area grown to the whole cells it and its aisle are in: a session on other cells is not touched by it. */
export function cellsAround({ x, y, w, h }: GroundRect): GroundRect {
    const west = firstCell(x - AISLE / 2 - WORLD_BOUNDS.x), east = lastCell(x + w + AISLE / 2 - WORLD_BOUNDS.x);
    const north = firstCell(y - AISLE / 2 - WORLD_BOUNDS.y), south = lastCell(y + h + AISLE / 2 - WORLD_BOUNDS.y);
    return {
        x: groundSettled(WORLD_BOUNDS.x + west * CELL + AISLE / 2), y: groundSettled(WORLD_BOUNDS.y + north * CELL + AISLE / 2),
        w: (east - west) * CELL - AISLE, h: (south - north) * CELL - AISLE,
    };
}

const cellRect = (cell: number): GroundRect =>
    ({ x: WORLD_BOUNDS.x + (cell % columns) * CELL, y: WORLD_BOUNDS.y + Math.floor(cell / columns) * CELL, w: CELL, h: CELL });

const cellsBy = ({ x, y }: { x: number; y: number }): { cell: number; far: number }[] =>
    Array.from({ length: columns * rows }, (_, cell) => { const at = cellRect(cell); return { cell, far: Math.hypot(at.x - x, at.y - y) }; })
        .sort((a, b) => a.far - b.far || a.cell - b.cell);

/** The grid's cells, nearest to the first spot first. They never change, so they are ordered once. */
let order: readonly number[] | null = null;
const cellsInOrder = (): readonly number[] => (order ??= cellsBy(FIRST_SPOT).map(({ cell }) => cell));

/** The cells with water in them. The coast never moves, so it is read once. */
let sea: Uint8Array | null = null;
const seaCells = (): Uint8Array => (sea ??= Uint8Array.from({ length: columns * rows }, (_, cell) => (isDry(cellRect(cell)) ? 0 : 1)));

export class FreeGround {
    private readonly blocked = seaCells().slice();
    /** Ground is only ever taken, so the search for a size goes on from where it last found a spot. */
    private readonly from = new Map<string, number>();

    constructor(taken: readonly GroundRect[]) {
        for (const rect of taken) this.take(rect);
    }

    take({ x, y, w, h }: GroundRect): void {
        const left = Math.max(0, firstCell(x - WORLD_BOUNDS.x)), right = Math.min(columns, lastCell(x + w - WORLD_BOUNDS.x));
        const top = Math.max(0, firstCell(y - WORLD_BOUNDS.y)), bottom = Math.min(rows, lastCell(y + h - WORLD_BOUNDS.y));
        for (let row = top; row < bottom; row += 1) for (let column = left; column < right; column += 1) this.blocked[row * columns + column] = 1;
    }

    private isFree(cell: number, across: number, down: number): boolean {
        const column = cell % columns, row = Math.floor(cell / columns);
        if (column + across > columns || row + down > rows) return false;
        for (let j = row; j < row + down; j += 1) for (let i = column; i < column + across; i += 1) if (this.blocked[j * columns + i]) return false;
        return true;
    }

    /**
     * The free spot for a session nobody placed: the first from where such sessions begin. Null when there is none of this size.
     * `also`: other ground that has to be free there too, always the same one.
     */
    find(w: number, h: number, also?: FreeGround): { x: number; y: number } | null {
        const across = toCells(w + AISLE), down = toCells(h + AISLE), size = `${across}x${down}${also ? '+' : ''}`, cells = cellsInOrder();
        for (let i = this.from.get(size) ?? 0; i < cells.length; i += 1) {
            if (!this.isFree(cells[i]!, across, down) || also?.isFree(cells[i]!, across, down) === false) continue;
            this.from.set(size, i);
            const { x, y } = cellRect(cells[i]!);
            return { x: groundSettled(x + AISLE / 2), y: groundSettled(y + AISLE / 2) };
        }
        this.from.set(size, cells.length);
        return null;
    }

    /** The free spot nearest to where an area of this size is wanted, at most `reach` away; `aisle`: with ground left free round it. */
    nearest({ x, y, w, h }: GroundRect, reach: number, aisle = 0): { x: number; y: number } | null {
        const across = toCells(w + aisle), down = toCells(h + aisle);
        for (const { cell, far } of cellsBy({ x: x - aisle / 2, y: y - aisle / 2 })) {
            if (far > reach) return null;
            if (!this.isFree(cell, across, down)) continue;
            const at = cellRect(cell);
            return { x: groundSettled(at.x + aisle / 2), y: groundSettled(at.y + aisle / 2) };
        }
        return null;
    }
}
