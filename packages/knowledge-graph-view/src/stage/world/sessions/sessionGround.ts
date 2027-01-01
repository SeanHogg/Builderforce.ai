/**
 * THE ONE RULE FOR WHERE A SESSION STANDS. Every session is a rectangle on the World's ground: on dry land, inside the world's edge,
 * over nothing that always stands there and over no other session. Placing, moving, resizing, merging, the lit ground and the spots
 * of sessions nobody placed all ask here. Design units (`GroundRect`, `worldTerrain.ts`). Pure.
 */

import {
    SESSION_AREA_MIN, SESSION_AREA_SIZE, areasOverlap, isPlacedArea, type BoardExtent, type PlacedSessionArea, type SessionArea,
} from '@builderforce/creation-canvas-contract';
import { GROUND_PER_PX } from '../field/boardGround';
import { WORLD_BOUNDS, fixedSites, isDryLand, type GroundRect } from '../terrain/worldTerrain';

/** Something on the ground an area may not cover. */
export interface GroundObstacle { id: string; /** Null: someone else's session, which has no name for this person. */ name: string | null; rect: GroundRect }

export type GroundRefusal =
    | { reason: 'water' }
    | { reason: 'edge' }
    | { reason: 'taken'; by: GroundObstacle };

/** What the rule needs to know of a session to lay it out. */
export interface SessionToLay {
    id: string;
    title: string;
    /** ISO; the order sessions nobody placed are laid out in. */
    createdAt: string;
    /** Null: nobody placed it yet. */
    worldArea: SessionArea | null;
    objectCount: number;
    extent: BoardExtent | null;
    /** Measured from its open board (`boardSize`), so it takes the place of the estimate from the two above. */
    size?: { w: number; h: number };
}

/** `auto`: nobody placed it, so its area is this rule's and is not stored. `off`: taken off the ground. `full`: no spot is left. */
export type SessionStand = { on: 'ground'; auto: boolean; area: PlacedSessionArea } | { on: 'off' } | { on: 'full' };

// ---- may an area stand here ----

/** Dry land is asked at most this far apart along an area. */
const SHORE_STEP = 2;

function isDry({ x, y, w, h }: GroundRect): boolean {
    const across = Math.max(1, Math.ceil(w / SHORE_STEP)), down = Math.max(1, Math.ceil(h / SHORE_STEP));
    for (let i = 0; i <= across; i += 1) {
        for (let j = 0; j <= down; j += 1) if (!isDryLand(x + (w * i) / across, y + (h * j) / down)) return false;
    }
    return true;
}

const isInside = (a: GroundRect, b: GroundRect): boolean =>
    a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;

/** Everything a session may not cover: what always stands there, the other sessions on the ground, and ground taken by sessions this person is not in. */
export function sessionObstacles(
    others: readonly { id: string; title: string; area: GroundRect }[], taken: readonly GroundRect[] = [],
): GroundObstacle[] {
    return [
        ...fixedSites(),
        ...others.map(({ id, title, area }) => ({ id, name: title, rect: area })),
        ...taken.map((rect, index) => ({ id: `taken:${index}`, name: null, rect })),
    ];
}

/** Why an area may not stand here, and what is in its way; null when it may. */
export function groundRefusal(area: GroundRect, obstacles: readonly GroundObstacle[]): GroundRefusal | null {
    if (!isInside(area, WORLD_BOUNDS)) return { reason: 'edge' };
    if (!isDry(area)) return { reason: 'water' };
    const by = obstacles.find(({ rect }) => areasOverlap(area, rect));
    return by ? { reason: 'taken', by } : null;
}

// ---- the nearest spot ----

const RING_STEP = 1;
const RING_SPOTS = 24;

/** The spot nearest to this one where an area of this size may stand, at most `reach` away; null when there is none. */
export function nearestSpot<Area extends GroundRect>(area: Area, obstacles: readonly GroundObstacle[], reach = 60): Area | null {
    if (!groundRefusal(area, obstacles)) return area;
    for (let far = RING_STEP; far <= reach; far += RING_STEP) {
        for (let i = 0; i < RING_SPOTS; i += 1) {
            const turn = (i * 2 * Math.PI) / RING_SPOTS;
            const at = { ...area, x: area.x + Math.cos(turn) * far, y: area.y + Math.sin(turn) * far };
            if (!groundRefusal(at, obstacles)) return at;
        }
    }
    return null;
}

// ---- a resize ----

const HALVINGS = 12;

/**
 * A resize from one rectangle to another goes as far as the ground lets it and stops at the first thing in its way, which it names.
 * `from` is where the session stands now; what it already covers there never blocks it.
 */
export function clampResize(from: GroundRect, to: GroundRect, obstacles: readonly GroundObstacle[]): { area: GroundRect; stoppedBy: GroundRefusal | null } {
    const inTheWay = obstacles.filter(({ rect }) => !areasOverlap(from, rect));
    const wanted = atLeast(from, to);
    const stoppedBy = groundRefusal(wanted, inTheWay);
    if (!stoppedBy) return { area: wanted, stoppedBy: null };
    const at = (share: number): GroundRect => ({
        x: from.x + (wanted.x - from.x) * share, y: from.y + (wanted.y - from.y) * share,
        w: from.w + (wanted.w - from.w) * share, h: from.h + (wanted.h - from.h) * share,
    });
    let good = 0, bad = 1, first = stoppedBy;
    for (let i = 0; i < HALVINGS; i += 1) {
        const middle = (good + bad) / 2, refusal = groundRefusal(at(middle), inTheWay);
        if (refusal) { bad = middle; first = refusal; } else good = middle;
    }
    return { area: at(good), stoppedBy: first };
}

/** Never smaller than a session may be: the side that was not dragged stays where it is. */
function atLeast(from: GroundRect, to: GroundRect): GroundRect {
    const w = Math.max(to.w, SESSION_AREA_MIN.w), h = Math.max(to.h, SESSION_AREA_MIN.h);
    const westMoved = to.x !== from.x, northMoved = to.y !== from.y;
    return { x: westMoved ? to.x + to.w - w : to.x, y: northMoved ? to.y + to.h - h : to.y, w, h };
}

// ---- sessions nobody placed ----

/** Spots and sizes go by this grid, so one more object seldom changes a size, and looking for a spot stays quick for hundreds. */
const CELL = 4;
/** Ground kept free round a session nobody placed, so its neighbours can be told apart. */
const AISLE = 1;
/** Ground kept between an area's edge and the objects in it. */
export const SESSION_AREA_PAD = 1.5;
/** An object's own size beyond its corner, px: a card with room round it. */
const OBJECT_PX = { width: 340, height: 300 };
/** The ground one object needs, design units squared. */
const OBJECT_GROUND = 16;
const AUTO_MOST = { w: 80, h: 64 };
/** Where the first one goes: just east of the quarter, where a board's objects have always stood. */
const FIRST = { x: 66, y: 0 };

const toCells = (length: number): number => Math.ceil(length / CELL - 1e-9);
const columns = Math.floor(WORLD_BOUNDS.w / CELL), rows = Math.floor(WORLD_BOUNDS.h / CELL);

const wholeCells = (w: number, h: number): { w: number; h: number } => ({ w: toCells(w + AISLE) * CELL - AISLE, h: toCells(h + AISLE) * CELL - AISLE });

/** The size of a session nobody placed: enough for the objects it holds, as far as a list of sessions knows them. */
export function autoSize({ objectCount, extent }: Pick<SessionToLay, 'objectCount' | 'extent'>): { w: number; h: number } {
    const across = extent ? (extent.maxX - extent.minX + OBJECT_PX.width) * GROUND_PER_PX + SESSION_AREA_PAD * 2 : 0;
    const down = extent ? (extent.maxY - extent.minY + OBJECT_PX.height) * GROUND_PER_PX + SESSION_AREA_PAD * 2 : 0;
    const w = Math.min(AUTO_MOST.w, Math.max(SESSION_AREA_SIZE.w, across));
    const h = Math.min(AUTO_MOST.h, Math.max(SESSION_AREA_SIZE.h, down, (objectCount * OBJECT_GROUND) / w));
    return wholeCells(w, h);
}

/** The size that holds all of an open board. `extent` is the box round its objects with their own sizes, and nothing caps it. */
export function boardSize({ minX, minY, maxX, maxY }: BoardExtent): { w: number; h: number } {
    return wholeCells(Math.max(SESSION_AREA_SIZE.w, (maxX - minX) * GROUND_PER_PX + SESSION_AREA_PAD * 2),
        Math.max(SESSION_AREA_SIZE.h, (maxY - minY) * GROUND_PER_PX + SESSION_AREA_PAD * 2));
}

/** A colour of its own, the same for everyone and for good: it comes from the id. */
export function autoHue(id: string): number {
    let hash = 0;
    for (let i = 0; i < id.length; i += 1) hash = (Math.imul(hash, 31) + id.charCodeAt(i)) >>> 0;
    // The golden angle keeps ids that differ little far apart in colour.
    return Math.round((hash * 137.508) % 360) % 360;
}

const cellRect = (column: number, row: number, across = 1, down = 1): GroundRect =>
    ({ x: WORLD_BOUNDS.x + column * CELL, y: WORLD_BOUNDS.y + row * CELL, w: across * CELL, h: down * CELL });

/** The grid's cells, nearest to the first spot first. They never change, so they are ordered once. */
let order: readonly number[] | null = null;
function cellsInOrder(): readonly number[] {
    order ??= Array.from({ length: columns * rows }, (_, cell) => cell)
        .map((cell) => { const { x, y } = cellRect(cell % columns, Math.floor(cell / columns)); return { cell, far: (x - FIRST.x) ** 2 + (y - FIRST.y) ** 2 }; })
        .sort((a, b) => a.far - b.far || a.cell - b.cell)
        .map(({ cell }) => cell);
    return order;
}

/** The cells with water in them. The coast never moves, so it is read once. */
let sea: Uint8Array | null = null;
function seaCells(): Uint8Array {
    sea ??= Uint8Array.from({ length: columns * rows }, (_, cell) => (isDry(cellRect(cell % columns, Math.floor(cell / columns))) ? 0 : 1));
    return sea;
}

/** Which cells are free, and the first spot for each size from there on. */
class FreeGround {
    private readonly blocked = seaCells().slice();
    /** Ground is only ever taken, so the search for a size goes on from where it last found a spot. */
    private readonly from = new Map<string, number>();

    constructor(obstacles: readonly GroundObstacle[]) {
        for (const { rect } of obstacles) this.take(rect);
    }

    take({ x, y, w, h }: GroundRect): void {
        const left = Math.max(0, Math.floor((x - WORLD_BOUNDS.x) / CELL)), right = Math.min(columns, Math.ceil((x + w - WORLD_BOUNDS.x) / CELL));
        const top = Math.max(0, Math.floor((y - WORLD_BOUNDS.y) / CELL)), bottom = Math.min(rows, Math.ceil((y + h - WORLD_BOUNDS.y) / CELL));
        for (let row = top; row < bottom; row += 1) for (let column = left; column < right; column += 1) this.blocked[row * columns + column] = 1;
    }

    private isFree(column: number, row: number, across: number, down: number): boolean {
        if (column + across > columns || row + down > rows) return false;
        for (let j = row; j < row + down; j += 1) for (let i = column; i < column + across; i += 1) if (this.blocked[j * columns + i]) return false;
        return true;
    }

    find(w: number, h: number): { x: number; y: number } | null {
        const across = toCells(w + AISLE), down = toCells(h + AISLE), size = `${across}x${down}`;
        const cells = cellsInOrder();
        for (let i = this.from.get(size) ?? 0; i < cells.length; i += 1) {
            const column = cells[i]! % columns, row = Math.floor(cells[i]! / columns);
            if (!this.isFree(column, row, across, down)) continue;
            this.from.set(size, i);
            const { x, y } = cellRect(column, row);
            return { x: x + AISLE / 2, y: y + AISLE / 2 };
        }
        this.from.set(size, cells.length);
        return null;
    }
}

/**
 * Where every session stands. A stored area is kept as it is. The sessions nobody placed follow, oldest first, each on the nearest
 * free spot: the same list gives the same ground in every browser, and nothing is stored until a person moves one.
 */
export function laySessions<Row extends SessionToLay>(sessions: readonly Row[], taken: readonly GroundRect[] = []): (Row & { stand: SessionStand })[] {
    const placed = sessions.flatMap(({ id, title, worldArea }) => (isPlacedArea(worldArea) ? [{ id, title, area: worldArea }] : []));
    const stands = new Map<string, SessionStand>();
    for (const { id, area } of placed) stands.set(id, { on: 'ground', auto: false, area });
    const waiting = sessions.filter(({ worldArea }) => worldArea === null)
        .sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : 1));
    if (waiting.length) {
        const ground = new FreeGround(sessionObstacles(placed, taken));
        for (const row of waiting) {
            const size = row.size ?? autoSize(row), at = ground.find(size.w, size.h);
            if (!at) { stands.set(row.id, { on: 'full' }); continue; }
            const area = { ...at, ...size, hue: autoHue(row.id) };
            ground.take(area);
            stands.set(row.id, { on: 'ground', auto: true, area });
        }
    }
    return sessions.map((row) => ({ ...row, stand: stands.get(row.id) ?? { on: 'off' } }));
}

// ---- who stands where ----

/** The session a ground point is in: an object belongs to the one its centre stands in. Null on open ground. */
export function sessionAt(point: { x: number; z: number }, sessions: readonly { id: string; area: GroundRect | null }[]): string | null {
    return sessions.find(({ area }) => area && point.x >= area.x && point.x < area.x + area.w && point.z >= area.y && point.z < area.y + area.h)?.id ?? null;
}

/** An area as its centre and size, which is how what is drawn and framed on the ground is given. */
export const groundRectOfArea = ({ x, y, w, h }: GroundRect): { x: number; z: number; width: number; depth: number } =>
    ({ x: x + w / 2, z: y + h / 2, width: w, depth: h });

/** Where a board's (0, 0) lies so its first corner stands inside its session's area (`BoardOrigin`, `boardGround.ts`). */
export function boardOriginIn(area: GroundRect, extent: Pick<BoardExtent, 'minX' | 'minY'> | null): { x: number; z: number } {
    return {
        x: area.x + SESSION_AREA_PAD - (extent?.minX ?? 0) * GROUND_PER_PX,
        z: area.y + SESSION_AREA_PAD - (extent?.minY ?? 0) * GROUND_PER_PX,
    };
}
