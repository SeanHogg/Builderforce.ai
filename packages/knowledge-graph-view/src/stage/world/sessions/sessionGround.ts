/**
 * THE ONE RULE FOR WHERE A SESSION STANDS. Every session is a rectangle on the World's ground: on dry land, inside the world's edge,
 * over nothing that always stands there and over no other session. Placing, moving, resizing, merging, the lit ground and the spots
 * of sessions nobody placed all ask here. Design units (`GroundRect`, `worldTerrain.ts`). Pure.
 */

import {
    AISLE, FIRST_SPOT, SESSION_AREA_MAX, SESSION_AREA_MIN, SESSION_AREA_SIZE, areaHolds, areasOverlap, groundSettled, isPlacedArea, nearestSpotOn, olderFirst, refusalOn, standPlaced, wholeCells,
    type BoardExtent, type FixedSite, type GroundObstacle, type GroundRefusal, type PlacedSessionArea, type SessionArea,
} from '@builderforce/creation-canvas-contract';
import { GROUND_PER_PX } from '../field/boardGround';
import { WORLD_BOUNDS, fixedSites, type GroundRect } from '../terrain/worldTerrain';
import { WORLD_GROUND, freeGround } from './freeGround';

export { areaHolds, type GroundObstacle, type GroundRefusal };

/** Where a session nobody placed stood last, and the size it asked for then. */
export interface HeldGround extends GroundRect { asked?: { w: number; h: number } }

/** What the rule needs to know of a session to lay it out. */
export interface SessionToLay {
    id: string;
    title: string;
    /** ISO; the order sessions nobody placed are laid out in. */
    createdAt: string;
    /** Null: nobody placed it yet. */
    worldArea: SessionArea | null;
    /** Only this device has it, so the API does not know where it stands (`standPlaced`). */
    onDevice?: boolean;
    objectCount: number;
    extent: BoardExtent | null;
    /** What the list told of it when the ground was first laid: the others stay as they were laid by that, however it grew since. */
    listed?: Pick<SessionToLay, 'objectCount' | 'extent'>;
    /** Measured from its open board (`fitBoard`), so it takes the place of the estimate from the two above. */
    size?: { w: number; h: number };
    /** Where its area grew to round its open board: it stands there while that ground is free. */
    spot?: { x: number; y: number };
    /** What `laySessions` last gave it: it stays there while that ground is free, whoever comes, goes or is entered. */
    held?: HeldGround;
}

/** `auto`: nobody placed it, so its area is this rule's and is not stored. `off`: taken off the ground. `full`: no spot is left. */
export type SessionStand = { on: 'ground'; auto: boolean; area: PlacedSessionArea } | { on: 'off' } | { on: 'full' };

// ---- may an area stand here ----

/**
 * Everything a session may not cover: what always stands there, the other sessions on the ground, and ground taken by sessions this
 * person is not in. `sites`: what always stands there as the workspace laid it out (`sitesAsLaid`); absent, as it was designed.
 */
export function sessionObstacles(
    others: readonly { id: string; title: string; area: GroundRect }[], taken: readonly GroundRect[] = [], sites: readonly FixedSite[] = fixedSites(),
): GroundObstacle[] {
    return [
        ...sites,
        ...others.map(({ id, title, area }) => ({ id, name: title, rect: area })),
        ...taken.map((rect, index) => ({ id: `taken:${index}`, name: null, rect })),
    ];
}

/** Why an area may not stand here, and what is in its way; null when it may. */
export const groundRefusal = (area: GroundRect, obstacles: readonly GroundObstacle[]): GroundRefusal | null => refusalOn(WORLD_GROUND.facts, area, obstacles);

/** The spot nearest to this one where an area of this size may stand, at most `reach` away; null when there is none. */
export const nearestSpot = <Area extends GroundRect>(area: Area, obstacles: readonly GroundObstacle[], reach = 60): Area | null =>
    nearestSpotOn(WORLD_GROUND, area, obstacles, reach);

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

/** A whole number that is the id's own: what a session has for good, its colour and its seat, comes from it. */
function numberOf(id: string): number {
    let hash = 0;
    for (let i = 0; i < id.length; i += 1) hash = (Math.imul(hash, 31) + id.charCodeAt(i)) >>> 0;
    return hash;
}

/** A colour of its own, the same for everyone and for good. The golden angle keeps ids that differ little far apart in colour. */
export const autoHue = (id: string): number => Math.round((numberOf(id) * 137.508) % 360) % 360;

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

const coloured = (row: SessionToLay, { x, y, w, h }: GroundRect): PlacedSessionArea => ({ x, y, w, h, hue: autoHue(row.id) });
const exceeds = (size: Size, other: Size): boolean => size.w > other.w || size.h > other.h;

/** The open boards that hold a spot of their own, each on it while that ground is free. */
function layOpen(rows: readonly SessionToLay[], obstacles: readonly GroundObstacle[]): Areas {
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
 * Everybody on a seat: where they stood last, and who stood nowhere yet on one that comes from their own id, by the size the list told.
 * Of two that want the same seat the older has it and the other goes to the next. A board that turned out larger then goes to the
 * nearest ground that is free of all the others. Its seat stays empty, so nobody is moved by what one board needs. One that found no
 * ground is not in the answer.
 */
function layOnSeats(rows: readonly SessionToLay[], obstacles: readonly GroundObstacle[], entered: ReadonlySet<string>): Areas {
    const fixed = obstacles.map(({ rect }) => rect), areas = layOpen(rows, obstacles);
    const seats = freeGround(fixed), stood = freeGround([...fixed, ...areas.values()]);
    /** The ground of open boards, of who keeps their seat, and of boards laid somewhere else. */
    const kept = freeGround([...areas.values()]), elsewhere: GroundRect[] = [...areas.values()];
    const outgrown: { row: SessionToLay; seat: GroundRect | null }[] = [];
    const sit = (row: SessionToLay, seat: GroundRect | null, isOut: boolean): void => {
        if (seat) seats.take(seat);
        if (areas.has(row.id)) return;
        if (isOut) outgrown.push({ row, seat });
        else if (seat) { stood.take(seat); areas.set(row.id, coloured(row, seat)); }
    };
    const seatless = rows.filter((row) => {
        const { held } = row;
        if (!held) return true;
        if (!areas.has(row.id)) {
            // A neighbour a person placed may come as near as its edge: then the cells are not free, and the ground itself is asked.
            if (!kept.isOpen(held) || (!seats.isOpen(held) && groundRefusal(held, obstacles))) return true;
            kept.take(held);
        }
        const now = sizeOf(row);
        // One that got less than it asked for stays as it is, until it asks for more than that.
        sit(row, held, exceeds(now, held) && exceeds(now, held.asked ?? held));
        return false;
    });
    for (const row of seatless) {
        const listed = listedSize(row), isOut = areas.has(row.id) || exceeds(sizeOf(row), listed);
        // A seat that is left empty is laid as if nobody had outgrown theirs: it is where it always was.
        sit(row, firstFit(sizesFor(listed, false), ({ w, h }) => seats.seat(numberOf(row.id), w, h, isOut ? undefined : stood)), isOut);
    }
    for (const { row, seat } of outgrown) {
        const from = seat ?? FIRST_SPOT, whole = entered.has(row.id);
        const larger = sizesFor(sizeOf(row), whole).filter((size) => whole || !seat || size.w * size.h > seat.w * seat.h);
        const area = firstFit(larger, (size) => stood.nearest({ x: from.x, y: from.y, ...size }, Infinity, AISLE))
            ?? (!whole && seat && !elsewhere.some((other) => areasOverlap(other, seat)) ? seat : null);
        if (area) { stood.take(area); elsewhere.push(area); areas.set(row.id, coloured(row, area)); }
    }
    return areas;
}

/** One try with the ground short: each in turn on the first free spot, no larger than `AUTO_MOST[from]`. */
function layInTurn(rows: readonly SessionToLay[], obstacles: readonly GroundObstacle[], entered: ReadonlySet<string>, from: number): Areas {
    const areas = layOpen(rows, obstacles), ground = freeGround([...obstacles.map(({ rect }) => rect), ...areas.values()]);
    for (const row of rows) {
        const area = areas.has(row.id) ? null : firstFit(sizesFor(sizeOf(row), entered.has(row.id), from), ({ w, h }) => ground.find(w, h));
        if (area) { ground.take(area); areas.set(row.id, coloured(row, area)); }
    }
    return areas;
}

/**
 * All of them on the ground if they can be: on their seats, and only when that leaves somebody out the entered ones first and less
 * ground for each. That is for a ground that is laid for the first time: once somebody stands on it, nobody is moved to make room.
 */
function layWaiting(waiting: readonly SessionToLay[], obstacles: readonly GroundObstacle[], entered: ReadonlySet<string>): Areas {
    const seated = layOnSeats(waiting, obstacles, entered);
    if (waiting.some(({ held }) => held) || waiting.every(({ id }) => seated.has(id))) return seated;
    const bare = freeGround(obstacles.map(({ rect }) => rect));
    // A board too large for any open ground stands off it, whatever the others give up.
    const rows = waiting.filter((row) => { const { w, h } = sizeOf(row); return !entered.has(row.id) || bare.find(w, h) !== null; });
    if (rows.every(({ id }) => seated.has(id))) return seated;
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

/** The sessions people placed, by the rule the API answers by as well. */
const layPlaced = (sessions: readonly SessionToLay[], taken: readonly GroundRect[], sites: readonly FixedSite[]): Areas =>
    standPlaced(WORLD_GROUND, sessions.flatMap(({ id, createdAt, worldArea, onDevice }) =>
        (isPlacedArea(worldArea) ? [{ id, createdAt, area: worldArea, onDevice }] : [])), sites, taken);

/**
 * Where every session stands. A stored area is kept as it is while its ground is open (`standPlaced`). The sessions nobody placed each
 * have a seat of their own (`layOnSeats`): the same list gives the same ground in every browser. A host that hands back the `held` of
 * each answer with the next question keeps everybody where they are. `entered`: the open boards, which need room for all their objects or stand off the ground. `sites`: see
 * `sessionObstacles`; the seats do not depend on them, so a town that is moved moves only the sessions it is put on.
 */
export function laySessions<Row extends SessionToLay>(
    sessions: readonly Row[], taken: readonly GroundRect[] = [], entered: ReadonlySet<string> = NOBODY, sites: readonly FixedSite[] = fixedSites(),
): (Row & { stand: SessionStand; held?: HeldGround })[] {
    const own = layPlaced(sessions, taken, sites);
    const placed = sessions.flatMap(({ id, title }) => { const area = own.get(id); return area ? [{ id, title, area }] : []; });
    const waiting = sessions.filter(({ worldArea }) => worldArea === null).sort(olderFirst);
    const areas = waiting.length ? layWaiting(waiting, sessionObstacles(placed, taken, sites), entered) : new Map<string, PlacedSessionArea>();
    return sessions.map((row) => {
        const area = areas.get(row.id), placedAt = own.get(row.id);
        const stand: SessionStand = placedAt ? { on: 'ground', auto: false, area: placedAt }
            : area ? { on: 'ground', auto: true, area } : { on: row.worldArea === null || isPlacedArea(row.worldArea) ? 'full' : 'off' };
        if (!area) return { ...row, stand };
        const { x, y, w, h } = area;
        return { ...row, stand, held: { x, y, w, h, asked: sizeOf(row) } };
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
