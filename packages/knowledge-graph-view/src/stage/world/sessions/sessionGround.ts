/**
 * THE ONE RULE FOR WHERE A SESSION STANDS. Every session is a rectangle on the World's ground: on dry land, inside the world's edge,
 * over nothing that always stands there and over no other session. Placing, moving, resizing, merging, the lit ground and the spots
 * of sessions nobody placed all ask here. Design units (`GroundRect`, `worldTerrain.ts`). Pure.
 */

import {
    AREA_SLACK, SESSION_AREA_MAX, SESSION_AREA_MIN, SESSION_AREA_SIZE, areasOverlap, groundSettled, isPlacedArea, type BoardExtent, type PlacedSessionArea, type SessionArea,
} from '@builderforce/creation-canvas-contract';
import { GROUND_PER_PX } from '../field/boardGround';
import { WORLD_BOUNDS, fixedSites, type GroundRect } from '../terrain/worldTerrain';
import { AISLE, FIRST_SPOT, FreeGround, isDry, wholeCells } from './freeGround';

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
    /** What the list told of it when the ground was first laid: the others stay as they were laid by that, however it grew since. */
    listed?: Pick<SessionToLay, 'objectCount' | 'extent'>;
    /** Measured from its open board (`fitBoard`), so it takes the place of the estimate from the two above. */
    size?: { w: number; h: number };
    /** Where its area grew to round its open board: it stands there while that ground is free. */
    spot?: { x: number; y: number };
}

/** `auto`: nobody placed it, so its area is this rule's and is not stored. `off`: taken off the ground. `full`: no spot is left. */
export type SessionStand = { on: 'ground'; auto: boolean; area: PlacedSessionArea } | { on: 'off' } | { on: 'full' };

// ---- may an area stand here ----

/** Whether one rectangle has the whole of the other in it. */
export const areaHolds = (outer: GroundRect, inner: GroundRect): boolean =>
    inner.x >= outer.x - AREA_SLACK && inner.y >= outer.y - AREA_SLACK
    && inner.x + inner.w <= outer.x + outer.w + AREA_SLACK && inner.y + inner.h <= outer.y + outer.h + AREA_SLACK;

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
    if (!areaHolds(WORLD_BOUNDS, area)) return { reason: 'edge' };
    if (!isDry(area)) return { reason: 'water' };
    const by = obstacles.find(({ rect }) => areasOverlap(area, rect));
    return by ? { reason: 'taken', by } : null;
}

/** The spot nearest to this one where an area of this size may stand, at most `reach` away; null when there is none. */
export function nearestSpot<Area extends GroundRect>(area: Area, obstacles: readonly GroundObstacle[], reach = 60): Area | null {
    if (!groundRefusal(area, obstacles)) return area;
    const at = new FreeGround(obstacles.map(({ rect }) => rect)).nearest(area, reach);
    return at && { ...area, ...at };
}

// ---- a resize ----

const HALVINGS = 12;

/**
 * A resize from one rectangle to another goes as far as the ground lets it and stops at the first thing in its way, which it names.
 * `from` is where the session stands now; what it already covers there never blocks it.
 */
export function clampResize(from: GroundRect, to: GroundRect, obstacles: readonly GroundObstacle[]): { area: GroundRect; stoppedBy: GroundRefusal | null } {
    const inTheWay = obstacles.filter(({ rect }) => !areasOverlap(from, rect));
    const wanted = allowedSize(from, to);
    const stoppedBy = groundRefusal(wanted, inTheWay);
    if (!stoppedBy) return { area: settledInward(wanted), stoppedBy: null };
    const at = (share: number): GroundRect => ({
        x: from.x + (wanted.x - from.x) * share, y: from.y + (wanted.y - from.y) * share,
        w: from.w + (wanted.w - from.w) * share, h: from.h + (wanted.h - from.h) * share,
    });
    let good = 0, bad = 1, first = stoppedBy;
    for (let i = 0; i < HALVINGS; i += 1) {
        const middle = (good + bad) / 2, refusal = groundRefusal(at(middle), inTheWay);
        if (refusal) { bad = middle; first = refusal; } else good = middle;
    }
    return { area: settledInward(at(good)), stoppedBy: first };
}

/** To the hundredths an area is stored in, never larger than it was: rounded outward it could reach over what stopped it. */
function settledInward({ x, y, w, h }: GroundRect): GroundRect {
    const up = (edge: number) => -Math.floor(-edge * 100 + 1e-6) / 100 + 0, down = (edge: number) => Math.floor(edge * 100 + 1e-6) / 100;
    const west = up(x), north = up(y);
    return { x: groundSettled(west), y: groundSettled(north), w: groundSettled(down(x + w) - west), h: groundSettled(down(y + h) - north) };
}

/** Never smaller or larger than a session may be: the side that was not dragged stays where it is. */
function allowedSize(from: GroundRect, to: GroundRect): GroundRect {
    const w = Math.min(SESSION_AREA_MAX, Math.max(to.w, SESSION_AREA_MIN.w)), h = Math.min(SESSION_AREA_MAX, Math.max(to.h, SESSION_AREA_MIN.h));
    const westMoved = to.x !== from.x, northMoved = to.y !== from.y;
    return { x: westMoved ? to.x + to.w - w : to.x, y: northMoved ? to.y + to.h - h : to.y, w, h };
}

// ---- two sessions made one ----

/** How much more ground one boundary round two sessions may take than they have, for them to be neighbours. */
const NEIGHBOUR_GROUND = 1.4;
/** How far from the first session the two may go together when there is no room beside it. */
const MERGE_REACH = 90;

/** `moves`: how far each of the two goes, with all it holds; one that stays is not in it. */
export interface MergedAreaPlan { area: GroundRect; moves: readonly { of: 'first' | 'second'; dx: number; dy: number }[] }

/**
 * The ground of two sessions merged into one. Neighbours stay and get one boundary round both. Otherwise the second moves beside the
 * first, on the side that takes least ground; with no room there, both go to the nearest ground that has it. Null when none has.
 * `obstacles`: without the two of them.
 */
export function mergedAreaPlan(first: GroundRect, second: GroundRect, obstacles: readonly GroundObstacle[]): MergedAreaPlan | null {
    const inTheWay = obstacles.filter(({ rect }) => !areasOverlap(first, rect) && !areasOverlap(second, rect));
    const mayBe = ({ w, h }: GroundRect) => w <= SESSION_AREA_MAX && h <= SESSION_AREA_MAX;
    const around = unionOf(first, second);
    if (mayBe(around) && around.w * around.h <= NEIGHBOUR_GROUND * (first.w * first.h + second.w * second.h) && !groundRefusal(around, inTheWay)) {
        return { area: around, moves: [] };
    }
    const beside = [
        { x: first.x + first.w, y: first.y }, { x: first.x - second.w, y: first.y },
        { x: first.x, y: first.y + first.h }, { x: first.x, y: first.y - second.h },
    ].map(({ x, y }) => ({ area: unionOf(first, { ...second, x, y }), dx: groundSettled(x - second.x), dy: groundSettled(y - second.y) }))
        .filter(({ area }) => mayBe(area)).sort((a, b) => a.area.w * a.area.h - b.area.w * b.area.h);
    const here = beside.find(({ area }) => !groundRefusal(area, inTheWay));
    if (here) return { area: here.area, moves: [{ of: 'second', dx: here.dx, dy: here.dy }] };
    for (const { area, dx, dy } of beside) {
        const at = nearestSpot(area, inTheWay, MERGE_REACH);
        if (!at) continue;
        const east = groundSettled(at.x - area.x), south = groundSettled(at.y - area.y);
        return { area: at, moves: [{ of: 'first', dx: east, dy: south }, { of: 'second', dx: groundSettled(dx + east), dy: groundSettled(dy + south) }] };
    }
    return null;
}

/** The rectangle round both. */
function unionOf(a: GroundRect, b: GroundRect): GroundRect {
    const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
    return { x, y, w: groundSettled(Math.max(a.x + a.w, b.x + b.w) - x), h: groundSettled(Math.max(a.y + a.h, b.y + b.h) - y) };
}

// ---- sessions nobody placed ----

/** Ground kept between an area's edge and the objects in it. */
export const SESSION_AREA_PAD = 1.5;
/** The ground one object needs, design units squared. */
const OBJECT_GROUND = 16;
/**
 * The most ground a session nobody placed gets, from as much as its objects ask for to the least. One that finds no room at its own
 * size takes the next; when even the least leaves somebody out, everybody's ground is cut to the next.
 */
const AUTO_MOST = [{ w: 80, h: 64 }, { w: 55, h: 43 }, { w: 39, h: 31 }, { w: 27, h: 19 }, { w: 15, h: 11 }, { w: 7, h: 7 }] as const;

/** The size of a session nobody placed: enough for the objects it holds, as far as a list of sessions knows them. */
export function autoSize({ objectCount, extent }: Pick<SessionToLay, 'objectCount' | 'extent'>): { w: number; h: number } {
    const needs = extent ? groundNeeded(extent) : SESSION_AREA_SIZE, w = Math.min(AUTO_MOST[0].w, needs.w);
    return wholeCells(w, Math.min(AUTO_MOST[0].h, Math.max(needs.h, (objectCount * OBJECT_GROUND) / w)));
}

/** The ground all of a board needs, room left round it. */
const groundNeeded = ({ minX, minY, maxX, maxY }: BoardExtent): { w: number; h: number } => ({
    w: Math.max(SESSION_AREA_SIZE.w, (maxX - minX) * GROUND_PER_PX + SESSION_AREA_PAD * 2),
    h: Math.max(SESSION_AREA_SIZE.h, (maxY - minY) * GROUND_PER_PX + SESSION_AREA_PAD * 2),
});

/** The size that holds all of an open board: nothing caps it. */
export function boardSize(extent: BoardExtent): { w: number; h: number } {
    const { w, h } = groundNeeded(extent);
    return wholeCells(w, h);
}

/** A colour of its own, the same for everyone and for good: it comes from the id. */
export function autoHue(id: string): number {
    let hash = 0;
    for (let i = 0; i < id.length; i += 1) hash = (Math.imul(hash, 31) + id.charCodeAt(i)) >>> 0;
    // The golden angle keeps ids that differ little far apart in colour.
    return Math.round((hash * 137.508) % 360) % 360;
}

interface Size { w: number; h: number }
type Areas = Map<string, PlacedSessionArea>;

/** The size the list first told, which is what the ground is laid by, and the size it needs now. */
const listedSize = (row: SessionToLay): Size => autoSize(row.listed ?? row);
function sizeOf(row: SessionToLay): Size {
    if (row.size) return row.size;
    const listed = listedSize(row), now = autoSize(row);
    return { w: Math.max(listed.w, now.w), h: Math.max(listed.h, now.h) };
}

/** The sizes a session may have, the one it asks for first. An entered one has all of its size or none. */
const sizesFor = ({ w, h }: Size, whole: boolean, from = 0): Size[] =>
    whole ? [{ w, h }] : AUTO_MOST.slice(from).map((most) => ({ w: Math.min(w, most.w), h: Math.min(h, most.h) }));

/** The first of these sizes there is a spot for, and that spot. */
function firstFit(sizes: readonly Size[], spotFor: (size: Size) => { x: number; y: number } | null): GroundRect | null {
    for (const size of sizes) {
        const at = spotFor(size);
        if (at) return { ...at, ...size };
    }
    return null;
}

const coloured = (row: SessionToLay, area: GroundRect): PlacedSessionArea => ({ ...area, hue: autoHue(row.id) });

/** The open boards that hold a spot of their own, each on it while that ground is free. */
function layHeld(rows: readonly SessionToLay[], obstacles: readonly GroundObstacle[]): Areas {
    const areas: Areas = new Map(), inTheWay = [...obstacles];
    for (const row of rows) {
        const area = row.spot && row.size && { ...row.spot, ...row.size };
        if (!area || groundRefusal(area, inTheWay)) continue;
        inTheWay.push({ id: row.id, name: row.title, rect: area });
        areas.set(row.id, coloured(row, area));
    }
    return areas;
}

/**
 * Everybody by the size the list told, oldest first; a board that turned out larger then goes to the nearest ground that is free of all
 * the others. Its listed seat stays empty, so nobody is moved by what one board needs. One that found no ground is not in the answer.
 */
function layAsListed(rows: readonly SessionToLay[], obstacles: readonly GroundObstacle[], entered: ReadonlySet<string>): Areas {
    const fixed = obstacles.map(({ rect }) => rect), areas = layHeld(rows, obstacles);
    const seats = new FreeGround(fixed), stood = new FreeGround([...fixed, ...areas.values()]);
    const outgrown: { row: SessionToLay; seat: GroundRect | null }[] = [];
    for (const row of rows) {
        const listed = listedSize(row), now = sizeOf(row), isOut = areas.has(row.id) || now.w > listed.w || now.h > listed.h;
        // A seat that is left empty is laid as if nobody had outgrown theirs: it is where it always was.
        const seat = firstFit(sizesFor(listed, false), ({ w, h }) => seats.find(w, h, isOut ? undefined : stood));
        if (seat) seats.take(seat);
        if (isOut) { if (!areas.has(row.id)) outgrown.push({ row, seat }); }
        else if (seat) { stood.take(seat); areas.set(row.id, coloured(row, seat)); }
    }
    for (const { row, seat } of outgrown.sort((a, b) => Number(entered.has(b.row.id)) - Number(entered.has(a.row.id)))) {
        const from = seat ?? FIRST_SPOT;
        const area = firstFit(sizesFor(sizeOf(row), entered.has(row.id)), (size) => stood.nearest({ x: from.x, y: from.y, ...size }, Infinity, AISLE));
        if (area) { stood.take(area); areas.set(row.id, coloured(row, area)); }
    }
    return areas;
}

/** One try with the ground short: each in turn on the first free spot, no larger than `AUTO_MOST[from]`. */
function layInTurn(rows: readonly SessionToLay[], obstacles: readonly GroundObstacle[], entered: ReadonlySet<string>, from: number): Areas {
    const areas = layHeld(rows, obstacles), ground = new FreeGround([...obstacles.map(({ rect }) => rect), ...areas.values()]);
    for (const row of rows) {
        const area = areas.has(row.id) ? null : firstFit(sizesFor(sizeOf(row), entered.has(row.id), from), ({ w, h }) => ground.find(w, h));
        if (area) { ground.take(area); areas.set(row.id, coloured(row, area)); }
    }
    return areas;
}

/** All of them on the ground if they can be: as listed, and only when that leaves somebody out the entered ones first and less ground for each. */
function layWaiting(waiting: readonly SessionToLay[], obstacles: readonly GroundObstacle[], entered: ReadonlySet<string>): Areas {
    const bare = new FreeGround(obstacles.map(({ rect }) => rect));
    // A board too large for any open ground stands off it, whatever the others give up.
    const rows = waiting.filter((row) => { const { w, h } = sizeOf(row); return !entered.has(row.id) || bare.find(w, h) !== null; });
    const listed = layAsListed(waiting, obstacles, entered);
    if (rows.every(({ id }) => listed.has(id))) return listed;
    const first = rows.filter(({ id }) => entered.has(id));
    const orders = first.length ? [rows, [...first, ...rows.filter(({ id }) => !entered.has(id))]] : [rows];
    let areas: Areas = new Map();
    for (let from = 0; from < AUTO_MOST.length; from += 1) {
        for (const order of orders) {
            areas = layInTurn(order, obstacles, entered, from);
            if (areas.size === rows.length) return areas;
        }
    }
    return areas;
}

const NOBODY: ReadonlySet<string> = new Set();

/**
 * Where every session stands. A stored area is kept as it is. The sessions nobody placed follow, oldest first, each on the nearest
 * free spot: the same list gives the same ground in every browser, and nothing is stored until a person moves one. `entered`: the
 * open boards, which need room for all their objects, so they come first when there is not enough for everybody.
 */
export function laySessions<Row extends SessionToLay>(
    sessions: readonly Row[], taken: readonly GroundRect[] = [], entered: ReadonlySet<string> = NOBODY,
): (Row & { stand: SessionStand })[] {
    const placed = sessions.flatMap(({ id, title, worldArea }) => (isPlacedArea(worldArea) ? [{ id, title, area: worldArea }] : []));
    const waiting = sessions.filter(({ worldArea }) => worldArea === null)
        .sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : 1));
    const areas = waiting.length ? layWaiting(waiting, sessionObstacles(placed, taken), entered) : new Map<string, PlacedSessionArea>();
    return sessions.map((row) => {
        const area = areas.get(row.id);
        const stand: SessionStand = isPlacedArea(row.worldArea) ? { on: 'ground', auto: false, area: row.worldArea }
            : area ? { on: 'ground', auto: true, area } : { on: row.worldArea === null ? 'full' : 'off' };
        return { ...row, stand };
    });
}

/** How far out at sea a board without ground stands. */
const OFF_SHORE = 24;

/** Where the open board of a session that has no ground stands: out at sea, so that its objects cover nobody. */
export const offGroundArea = ({ w, h }: { w: number; h: number } = SESSION_AREA_SIZE): GroundRect =>
    ({ x: Math.ceil(WORLD_BOUNDS.x + WORLD_BOUNDS.w) + OFF_SHORE, y: FIRST_SPOT.y, w, h });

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
