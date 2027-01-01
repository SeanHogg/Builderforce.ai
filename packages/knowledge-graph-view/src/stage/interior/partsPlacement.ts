/**
 * The parts of an object as rooms on one floor: each a walled square with its door to the front and its mark in the middle, the
 * mark's colour saying what the rules say of it. Every wall is one line batch and every mark one instance, so the number of parts
 * does not change the number of draw calls. Pure.
 */
import type { AnatomyIcon, ObjectPart } from '@builderforce/creation-canvas-contract';
import { polylineBatch, type WorldPath } from '../../compute/tasks/placement/links';
import type { MarkType } from '../../shapes';
import type { ThemeTone } from '../../scene/themeTokens';
import type { InteriorFrame } from '../../viewSpec/interior/interiorLevel';
import { floorRig, markScene } from '../host/markScene';
import { toneIndex } from '../tones';
import { DASH_DESCRIBES, DASH_SOLID, type Caption, type Placement, type Vec3 } from '../types';

export interface PartRoom {
    part: Pick<ObjectPart, 'id' | 'icon' | 'filled'>;
    name: string;
    detail: string;
    /** It has an inside of its own. */
    enterable: boolean;
    verdict: 'fail' | 'advice' | 'unknown' | 'pass' | null;
    /** The verdict in words, for a reader who cannot see the colour. */
    says: string;
}

export const partKey = (partId: string): string => `part:${partId}`;
export const partOfKey = (key: string): string => key.slice('part:'.length);

const ROOM = 78, STEP = 100, PAD = 54, DOOR = 24, RADIUS = 13;
const WALL_Y = 1;
/** A room's caption is a glance; the panel has the whole of it. */
const MAX_CAPTION = 32;

/** A part that is a thing of its own stands differently from one that is written. Everything else is a plain block. */
const MARK_OF: Readonly<Partial<Record<AnatomyIcon, MarkType>>> = {
    data: 'data', number: 'data', people: 'entity', sender: 'entity', page: 'system', connection: 'system', step: 'function', check: 'claim', media: 'style',
};

/** A pass is drawn as any part is. Unknown is neither a pass nor a fail: a tone of its own, and its words in the caption. */
const VERDICT_TONE: Readonly<Record<Exclude<PartRoom['verdict'], 'pass' | null>, ThemeTone>> = { fail: 'violation', advice: 'warnTop', unknown: 'nodeSymbol' };

const toneOf = ({ part, verdict }: PartRoom): ThemeTone => (verdict && verdict !== 'pass' ? VERDICT_TONE[verdict] : part.filled ? 'accent' : 'muted');

const captionOf = ({ detail, verdict, says }: PartRoom): string => (verdict === 'unknown' ? [says, detail].filter(Boolean).join(' · ') : detail);

/** The camera of one reading of one frame: two objects never share a view, however alike their floors are. */
export const interiorCamera = (reading: 'parts' | 'flow', { placeId, path }: InteriorFrame): string => JSON.stringify([reading, placeId, ...path]);
/** The camera is the key's second field (`placementCamera`), so a `|` in an id is escaped as JSON may. */
export const interiorCacheKey = (generation: number, camera: string): string => `inside:${generation}|${camera.replaceAll('|', '\\u007c')}`;

/** A room's walls, open at the front where its door is. A part with nothing written in it is only marked out. */
function walls([x, , z]: Vec3, filled: boolean): WorldPath {
    const h = ROOM / 2, gap = DOOR / 2;
    const at = (dx: number, dz: number): Vec3 => [x + dx, WALL_Y, z + dz];
    return {
        pts: [at(gap, h), at(h, h), at(h, -h), at(-h, -h), at(-h, h), at(-gap, h)],
        tone: toneIndex(filled ? 'edge' : 'muted'), width: 2, dash: filled ? DASH_SOLID : DASH_DESCRIBES, flags: 0,
    };
}

const short = (text: string): string => (text.length > MAX_CAPTION ? `${text.slice(0, MAX_CAPTION - 1).trimEnd()}…` : text);

/** `camera` is {@link interiorCamera}'s: a person's pan and zoom last for as long as it is the same. */
export function placeParts(rooms: readonly PartRoom[], name: string, generation: number, camera = '') {
    const columns = Math.max(1, Math.ceil(Math.sqrt(rooms.length)));
    const points = rooms.map((_, index): Vec3 => [PAD + (index % columns) * STEP, 0, PAD + Math.floor(index / columns) * STEP]);
    const cacheKey = interiorCacheKey(generation, camera);
    const { marks, paint, placed, top } = markScene(rooms.map((room, index) => ({
        key: partKey(room.part.id), type: MARK_OF[room.part.icon] ?? 'class', point: points[index]!, label: room.name,
        name: [room.name, room.detail, room.says].filter(Boolean).join('. '), title: room.detail || room.name, tone: toneIndex(toneOf(room)), priority: 2,
    })), { digest: cacheKey, generation, radius: RADIUS });
    const width = PAD * 2 + (columns - 1) * STEP, depth = PAD * 2 + Math.max(0, Math.ceil(rooms.length / columns) - 1) * STEP;
    const captions = rooms.flatMap((room, index): Caption[] => {
        const text = captionOf(room);
        return text ? [{ text: short(text), position: [points[index]![0], WALL_Y, points[index]![2] + ROOM / 2 - 8], anchor: 'middle', tone: toneIndex('muted'), project: true }] : [];
    });
    const placement: Placement = {
        generation, cacheKey, anchor: 'station', ...placed, captions,
        links: [polylineBatch('wall', rooms.map((room, index) => walls(points[index]!, room.part.filled)), 'px')],
        planes: [{ kind: 'room', min: [0, -4, 0], max: [width, 0, depth], tone: toneIndex('floor'), edge: toneIndex('edge') }],
        bounds: { min: [0, -4, 0], max: [width, top, depth] },
        rig: floorRig(width, depth, top, 47),
        level: {
            level: 'inside', ref: null, name, total: rooms.length, notOnMap: { stations: 0, files: 0, examples: [] },
            children: rooms.map((room, slot) => ({ slot, key: partKey(room.part.id), name: room.name, kind: room.enterable ? 'room' : 'part', form: 'box',
                w: ROOM, d: ROOM, h: placed.extrude[slot]!, files: 0, minis: 0 })),
        },
    };
    return { marks, paint, placement };
}
