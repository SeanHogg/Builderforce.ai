/**
 * The World from straight above, for the map in the left panel: what stands where, as shares of the map's box. Pure.
 */
import { boundsOf } from '../../stage/world/field/placedSlots';
import { groundRectOfArea } from '../../stage/world/sessions/sessionGround';
import type { AgentWorldRow } from '../agentWorldTypes';
import { standsOnGround, type WorldSessions } from '../sessions/worldSessions';
import type { GroundRect } from '../worldEditing';
import { hqYard, townStretch, type TownId } from '../worldTowns';

/** Air round what stands at the edge, as a share of the whole. */
const MARGIN = 0.08;

/** Where a mark is in the map's box, in per cent: its left and top edge, and its size. */
export interface MapBox { left: number; top: number; width: number; height: number }

export interface MapMark {
    id: string;
    name: string;
    ground: GroundRect;
}
export interface MapSession extends MapMark { hue: number; here: boolean }
export interface MapTown extends MapMark { town: TownId }

export interface WorldMap {
    ground: GroundRect;
    sessions: readonly MapSession[];
    /** Ground under sessions this person is not in. It has no name. */
    taken: readonly GroundRect[];
    towns: readonly MapTown[];
    objects: readonly MapMark[];
}

/** Everything with a place on the ground, and the stretch of ground that holds all of it. */
export function worldMapOf(places: readonly AgentWorldRow[], all: WorldSessions | undefined): WorldMap {
    const sessions = (all?.list ?? []).filter(standsOnGround).map(({ id, title, stand }): MapSession =>
        ({ id, name: title, ground: groundRectOfArea(stand.area), hue: stand.area.hue, here: id === all?.entered }));
    const taken = (all?.taken ?? []).map(groundRectOfArea);
    const towns: MapTown[] = [], objects: MapMark[] = [];
    for (const row of places) {
        const { id, title, object, town } = row, stretch = townStretch(row);
        if (object) objects.push({ id, name: title, ground: { x: object.x, z: object.z, width: object.width, depth: object.depth } });
        else if (town && stretch) towns.push({ id, name: title, town: town.town, ground: stretch });
    }
    const held = boundsOf([hqYard(places), ...taken, ...[...sessions, ...towns, ...objects].map(({ ground }) => ground)])!;
    return { sessions, taken, towns, objects, ground: { ...held, width: held.width * (1 + 2 * MARGIN), depth: held.depth * (1 + 2 * MARGIN) } };
}

/** The narrowest the map is drawn and the heights it is kept between, px (`groundTools.css`). Names that have room there have room in any other size. */
const LEAST_MAP = { width: 280, height: 220, tallest: 440 };
/** A name on the map, px: a letter's width (a wide script's letter counts as two), what stands round the letters, its height, and its widest. */
const CHIP = { letter: 6.5, round: 34, height: 26, widest: 0.45 * LEAST_MAP.width };
/** How far a town's name may stand from its place, px, the nearest first. */
const SHIFTS = Array.from({ length: 12 }, (_, i) => (i % 2 ? -1 : 1) * (Math.floor(i / 2) + 1) * (CHIP.height / 2));
const WIDE_LETTER = /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uff00-\uff60]/;

const chipWidth = (name: string): number =>
    Math.min(CHIP.widest, [...name].reduce((sum, letter) => sum + CHIP.letter * (WIDE_LETTER.test(letter) ? 2 : 1), CHIP.round));

/**
 * The towns and sessions whose name is written out on the map. Where names would lie over each other the first of these keeps its own: the
 * session the person is in, the towns, then the other sessions in the order of their list. A town always has its name: where it would lie
 * over another it stands just above or under its place (`shifts`, a share of the map's height, per cent). A session without its name is a
 * dot, and says it while it is pointed at or has the keyboard. Each name is held against the ones near it only.
 */
export function placeNames({ ground, sessions, towns }: Pick<WorldMap, 'ground' | 'sessions' | 'towns'>): { written: ReadonlySet<string>; shifts: ReadonlyMap<string, number> } {
    const tall = Math.min(LEAST_MAP.tallest, Math.max(LEAST_MAP.height, (LEAST_MAP.width * ground.depth) / ground.width));
    const written = new Set<string>(), shifts = new Map<string, number>(), always = new Set(towns.map(({ id }) => id));
    // By squares as large as the largest name, so what a name could touch is in its own square or one beside it.
    const near = new Map<string, { x: number; y: number; width: number }[]>();
    for (const { id, name, ground: at } of [...sessions.filter(({ here }) => here), ...towns, ...sessions.filter(({ here }) => !here)]) {
        const box = mapBoxOf(at, ground);
        const x = ((box.left + box.width / 2) / 100) * LEAST_MAP.width, own = ((box.top + box.height / 2) / 100) * tall, width = chipWidth(name);
        const column = Math.floor(x / CHIP.widest), rowOf = (y: number) => Math.floor(y / CHIP.height);
        const free = (y: number) => ![-1, 0, 1].flatMap((dx) => [-1, 0, 1].flatMap((dy) => near.get(`${column + dx}:${rowOf(y) + dy}`) ?? []))
            .some((other) => Math.abs(other.x - x) < (other.width + width) / 2 && Math.abs(other.y - y) < CHIP.height);
        const room = (y: number) => y >= CHIP.height / 2 && y <= tall - CHIP.height / 2 && free(y);
        let y = own;
        if (!free(own)) {
            const beside = always.has(id) ? SHIFTS.map((shift) => own + shift).find(room) : undefined;
            // So many names round a town that no place near it is free: its own is where it is looked for.
            if (beside === undefined && !always.has(id)) continue;
            y = beside ?? own;
            if (y !== own) shifts.set(id, ((y - own) / tall) * 100);
        }
        written.add(id);
        const square = `${column}:${rowOf(y)}`, there = near.get(square);
        if (there) there.push({ x, y, width }); else near.set(square, [{ x, y, width }]);
    }
    return { written, shifts };
}

/** Where a stretch of ground is on a map of `ground`. */
export function mapBoxOf({ x, z, width, depth }: GroundRect, ground: GroundRect): MapBox {
    return {
        left: ((x - width / 2 - (ground.x - ground.width / 2)) / ground.width) * 100,
        top: ((z - depth / 2 - (ground.z - ground.depth / 2)) / ground.depth) * 100,
        width: (width / ground.width) * 100,
        height: (depth / ground.depth) * 100,
    };
}
