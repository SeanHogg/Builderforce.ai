/**
 * The World's open ground as a grid: which of its cells are free, and the free ones for an area of a given size. Spots and sizes go
 * by this grid, so one more object seldom changes a size, and looking for a spot stays quick for hundreds of sessions. Pure.
 */

import { AREA_SLACK, groundSettled, type SessionAreaRect } from '../sessionArea.js';
import { isDryArea, refusalOn, type GroundFacts, type GroundObstacle } from './groundRule.js';

const CELL = 4;
/** Ground kept free round a session nobody placed, so its neighbours can be told apart. */
export const AISLE = 1;
/** Where sessions nobody placed begin: the meadow in front of the HQ, between Run Town, Measure Town and the beach. */
export const FIRST_SPOT = { x: -6, y: 31 };
/**
 * Their seats: one for a new session's area with its aisle, in cells. Those within `near` of the first spot are the meadow's and are
 * given first; the others go on to `reach`.
 */
const SEAT = { across: 4, down: 3, near: 44, reach: 88 } as const;

const toCells = (length: number): number => Math.ceil(length / CELL - 1e-9);
/** The cell a length from the world's edge begins or ends in. An area's corner is rounded, so a hair over the line is on it. */
const firstCell = (length: number): number => Math.floor((length + AREA_SLACK) / CELL);
const lastCell = (length: number): number => Math.ceil((length - AREA_SLACK) / CELL);

/** The size that fills whole cells, its aisle left free. */
export const wholeCells = (w: number, h: number): { w: number; h: number } => ({ w: toCells(w + AISLE) * CELL - AISLE, h: toCells(h + AISLE) * CELL - AISLE });

/** One ground's cells. What never changes of them is read once, when it is first asked for. */
export class GroundGrid {
  readonly columns: number;
  readonly rows: number;
  private sea: Uint8Array | null = null;
  private order: readonly number[] | null = null;
  private seatCells: readonly number[] | null = null;
  private rings: readonly (readonly number[])[] | null = null;

  constructor(readonly facts: GroundFacts) {
    this.columns = Math.floor(facts.bounds.w / CELL);
    this.rows = Math.floor(facts.bounds.h / CELL);
  }

  rectOf(cell: number): SessionAreaRect {
    const { x, y } = this.facts.bounds;
    return { x: x + (cell % this.columns) * CELL, y: y + Math.floor(cell / this.columns) * CELL, w: CELL, h: CELL };
  }

  /** The cells with water in them. */
  get seaCells(): Uint8Array {
    return (this.sea ??= Uint8Array.from({ length: this.columns * this.rows }, (_, cell) => (isDryArea(this.facts, this.rectOf(cell)) ? 0 : 1)));
  }

  /** All cells, nearest to the first spot first. */
  get inOrder(): readonly number[] {
    return (this.order ??= Array.from({ length: this.columns * this.rows }, (_, cell) => ({ cell, far: this.fromFirst(cell) }))
      .sort((a, b) => a.far - b.far || a.cell - b.cell).map(({ cell }) => cell));
  }

  /**
   * The cells a seat begins in: a lattice of new sessions' areas round the first spot, off the water and off where the design has
   * something standing. It stays the same when a workspace moves a town, which is then in the way like anything else (`OpenGround`).
   */
  get seats(): readonly number[] {
    if (this.seatCells) return this.seatCells;
    const open = new OpenGround(this, this.facts.sites.map(({ rect }) => rect));
    return (this.seatCells = this.inOrder.filter((cell) => cell % this.columns % SEAT.across === 0 && Math.floor(cell / this.columns) % SEAT.down === 0
      && this.fromFirst(cell) <= SEAT.reach && open.isFree(cell, SEAT.across, SEAT.down)));
  }

  /** The seats in the two rings they are given in, the near one first. */
  get seatRings(): readonly (readonly number[])[] {
    if (this.rings) return this.rings;
    const near = this.seats.filter((cell) => this.fromFirst(cell) <= SEAT.near);
    return (this.rings = [near, this.seats.slice(near.length)]);
  }

  /** An area grown to the whole cells it and its aisle are in: a session on other cells is not touched by it. */
  cellsAround({ x, y, w, h }: SessionAreaRect): SessionAreaRect {
    const { bounds } = this.facts;
    const west = firstCell(x - AISLE / 2 - bounds.x), east = lastCell(x + w + AISLE / 2 - bounds.x);
    const north = firstCell(y - AISLE / 2 - bounds.y), south = lastCell(y + h + AISLE / 2 - bounds.y);
    return {
      x: groundSettled(bounds.x + west * CELL + AISLE / 2), y: groundSettled(bounds.y + north * CELL + AISLE / 2),
      w: (east - west) * CELL - AISLE, h: (south - north) * CELL - AISLE,
    };
  }

  /** The cells a rectangle is in, as columns and rows; it may reach past the edge. */
  span({ x, y, w, h }: SessionAreaRect): { left: number; right: number; top: number; bottom: number } {
    const { bounds } = this.facts;
    return { left: firstCell(x - bounds.x), right: lastCell(x + w - bounds.x), top: firstCell(y - bounds.y), bottom: lastCell(y + h - bounds.y) };
  }

  private fromFirst(cell: number): number {
    const { x, y } = this.rectOf(cell);
    return Math.hypot(x - FIRST_SPOT.x, y - FIRST_SPOT.y);
  }
}

export class OpenGround {
  private readonly blocked: Uint8Array;
  /** Ground is only ever taken, so the search for a size goes on from where it last found a spot. */
  private readonly from = new Map<string, number>();

  constructor(private readonly grid: GroundGrid, taken: readonly SessionAreaRect[]) {
    this.blocked = grid.seaCells.slice();
    for (const rect of taken) this.take(rect);
  }

  take(rect: SessionAreaRect): void {
    const { columns, rows } = this.grid, { left, right, top, bottom } = this.grid.span(rect);
    for (let row = Math.max(0, top); row < Math.min(rows, bottom); row += 1) {
      for (let column = Math.max(0, left); column < Math.min(columns, right); column += 1) this.blocked[row * columns + column] = 1;
    }
  }

  isFree(cell: number, across: number, down: number): boolean {
    const { columns, rows } = this.grid, column = cell % columns, row = Math.floor(cell / columns);
    if (column + across > columns || row + down > rows) return false;
    for (let j = row; j < row + down; j += 1) for (let i = column; i < column + across; i += 1) if (this.blocked[j * columns + i]) return false;
    return true;
  }

  /** Whether every cell this rectangle is in is free. */
  isOpen(rect: SessionAreaRect): boolean {
    const { columns } = this.grid, { left, right, top, bottom } = this.grid.span(rect);
    return left >= 0 && top >= 0 && right > left && bottom > top && right <= columns && this.isFree(top * columns + left, right - left, bottom - top);
  }

  /**
   * The free spot for a session nobody placed: the first from where such sessions begin. Null when there is none of this size.
   * `also`: other ground that has to be free there too, always the same one.
   */
  find(w: number, h: number, also?: OpenGround): { x: number; y: number } | null {
    const across = toCells(w + AISLE), down = toCells(h + AISLE), size = `${across}x${down}${also ? '+' : ''}`, cells = this.grid.inOrder;
    for (let i = this.from.get(size) ?? 0; i < cells.length; i += 1) {
      if (!this.isFree(cells[i]!, across, down) || also?.isFree(cells[i]!, across, down) === false) continue;
      this.from.set(size, i);
      return this.spotAt(cells[i]!, AISLE);
    }
    this.from.set(size, cells.length);
    return null;
  }

  /**
   * As `find`, from a seat of the session's own on: `turn` is a whole number that comes from the session alone. It has one seat of its
   * own in the meadow and, once the meadow is full, one of its own beyond it.
   */
  seat(turn: number, w: number, h: number, also?: OpenGround): { x: number; y: number } | null {
    const across = toCells(w + AISLE), down = toCells(h + AISLE);
    for (const ring of this.grid.seatRings) for (let i = 0; i < ring.length; i += 1) {
      const cell = ring[(turn + i) % ring.length]!;
      if (this.isFree(cell, across, down) && also?.isFree(cell, across, down) !== false) return this.spotAt(cell, AISLE);
    }
    return this.find(w, h, also);
  }

  /** The free spot nearest to where an area of this size is wanted, at most `reach` away; `aisle`: with ground left free round it. */
  nearest({ x, y, w, h }: SessionAreaRect, reach: number, aisle = 0): { x: number; y: number } | null {
    const across = toCells(w + aisle), down = toCells(h + aisle), { columns, rows, facts: { bounds } } = this.grid;
    const east = x - aisle / 2 - bounds.x, south = y - aisle / 2 - bounds.y;
    let best = -1, least = Infinity;
    for (let cell = 0; cell < columns * rows; cell += 1) {
      const far = Math.hypot((cell % columns) * CELL - east, Math.floor(cell / columns) * CELL - south);
      if (far > reach || far >= least || !this.isFree(cell, across, down)) continue;
      best = cell; least = far;
    }
    return best < 0 ? null : this.spotAt(best, aisle);
  }

  private spotAt(cell: number, aisle: number): { x: number; y: number } {
    const at = this.grid.rectOf(cell);
    return { x: groundSettled(at.x + aisle / 2), y: groundSettled(at.y + aisle / 2) };
  }
}

/** The spot nearest to this one where an area of this size may stand, at most `reach` away; null when there is none. */
export function nearestSpotOn<Area extends SessionAreaRect>(grid: GroundGrid, area: Area, obstacles: readonly GroundObstacle[], reach = Infinity): Area | null {
  if (!refusalOn(grid.facts, area, obstacles)) return area;
  const at = new OpenGround(grid, obstacles.map(({ rect }) => rect)).nearest(area, reach);
  return at && { ...area, ...at };
}
