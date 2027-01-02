/** Rectangles of the ground by the cells they lie in, so that asking what one overlaps looks at its neighbours only. Design units. Pure. */

import { areasOverlap, type SessionAreaRect } from '@builderforce/creation-canvas-contract';

const CELL = 8;

export class RectIndex {
    private readonly cells = new Map<string, SessionAreaRect[]>();

    constructor(rects: Iterable<SessionAreaRect>) {
        for (const rect of rects) this.within(rect, (key) => {
            const cell = this.cells.get(key);
            if (cell) cell.push(rect); else this.cells.set(key, [rect]);
            return false;
        });
    }

    overlaps(rect: SessionAreaRect): boolean {
        return this.within(rect, (key) => this.cells.get(key)?.some((other) => areasOverlap(other, rect)) ?? false);
    }

    /** Asks each cell under a rectangle until one says yes. */
    private within({ x, y, w, h }: SessionAreaRect, ask: (key: string) => boolean): boolean {
        for (let column = Math.floor(x / CELL); column <= Math.floor((x + w) / CELL); column += 1) {
            for (let row = Math.floor(y / CELL); row <= Math.floor((y + h) / CELL); row += 1) if (ask(`${column}:${row}`)) return true;
        }
        return false;
    }
}
