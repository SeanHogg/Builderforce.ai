/**
 * The open session's objects as a World file has them: each where it stood inside the session's area, wherever that area stands now.
 * Judged on the ground as the plan leaves it by Build's own rule (`objectsJudge`); what may not stand there stays where it is. Pure.
 */

import { areasOverlap, type SessionAreaRect, type ThingSpot } from '@builderforce/creation-canvas-contract';
import type { TwinWorld } from '@builderforce/stage3d/models';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import type { GroundRect } from '../../../viewSpec/worldEditing';
import { areaOfRect, flatIds, objectsJudge, shifted } from '../build/buildCheck';
import { SAME_PLACE } from '../field/boardGround';
import { fieldObjects, type FieldObject } from '../field/fieldObjects';
import { nameIn, type ArrangeObjects, type LeftOut, type LeftWhy } from './arrangement';
import type { GroundAhead } from './groundAhead';

const differs = (a: number, b: number): boolean => Math.abs(a - b) > SAME_PLACE;

/** An object that is to change: where it stands now and will, both with the session's area where it is now. */
interface Mover { object: FieldObject; to: GroundRect; resized: boolean }

const canResize = ({ at }: FieldObject): boolean => at.resizable !== undefined && !at.collapsed;

function moverOf(object: FieldObject, { x, z, w, d }: ThingSpot, by: { x: number; y: number }): Mover | null {
    const { at } = object, resized = canResize(object) && (differs(at.width, w) || differs(at.depth, d));
    const to = { x: x + by.x, z: z + by.y, width: resized ? w : at.width, depth: resized ? d : at.depth };
    return resized || differs(at.x, to.x) || differs(at.z, to.z) ? { object, to, resized } : null;
}

/** Those of them that would come to lie on one another. Two that lie on each other already may go on doing so. */
function inEachOthersWay(movers: readonly Mover[]): Set<string> {
    const stopped = new Set<string>();
    const all = movers.map(({ object, to }) => ({ id: object.row.id, now: areaOfRect(object.at), rect: areaOfRect(to) })).sort((a, b) => a.rect.x - b.rect.x);
    let open: { id: string; now: SessionAreaRect; rect: SessionAreaRect }[] = [];
    for (const one of all) {
        open = open.filter(({ rect }) => rect.x + rect.w > one.rect.x);
        if (open.some((other) => areasOverlap(other.rect, one.rect) && !areasOverlap(other.now, one.now))) stopped.add(one.id); else open.push(one);
    }
    return stopped;
}

/**
 * By each object, those that would come to lie on it if it stayed. Read once from west to east: only what reaches over the same strip is
 * compared, and a strip holds no more objects than a session is deep.
 */
function comingOnto(movers: readonly Mover[], gone: { x: number; y: number }): ReadonlyMap<string, readonly string[]> {
    const coming = new Map<string, string[]>();
    const all = movers.flatMap(({ object: { row: { id }, at }, to }) => [{ id, goes: true, rect: areaOfRect(shifted(to, gone.x, gone.y)) }, { id, goes: false, rect: areaOfRect(shifted(at, gone.x, gone.y)) }])
        .sort((a, b) => a.rect.x - b.rect.x);
    let open: typeof all = [];
    for (const one of all) {
        open = open.filter(({ rect }) => rect.x + rect.w > one.rect.x);
        for (const other of open) {
            if (other.goes === one.goes || other.id === one.id || !areasOverlap(other.rect, one.rect)) continue;
            const [goer, stands] = one.goes ? [one.id, other.id] : [other.id, one.id], goers = coming.get(stands);
            if (goers) goers.push(goer); else coming.set(stands, [goer]);
        }
        open.push(one);
    }
    return coming;
}

const NOTHING: ArrangeObjects ={ resizes: [], moves: [] };

/** `changed`: how many of them move or change their size. */
export function arrangeObjects(file: TwinWorld, ahead: GroundAhead, left: LeftOut[]): { objects: ArrangeObjects; changed: number } {
    const { places, sessions, editing } = ahead.from, { before, after } = ahead.opened, here = fieldObjects(places);
    const stood = file.sessions.find(({ id }) => id === sessions?.entered)?.area;
    const leave = (row: Pick<AgentWorldRow, 'id' | 'title'>, why: LeftOut['why']) => { left.push({ part: 'object', id: row.id, name: row.title || null, why }); };
    for (const id of Object.keys(file.objects)) if (!here.has(id)) leave({ id, title: nameIn(file, id) ?? '' }, 'notOnBoard');

    const known = [...here.values()].filter(({ row }) => Object.hasOwn(file.objects, row.id));
    if (!before || !after || !stood || 'off' in stood) { for (const { row } of known) leave(row, 'noGround'); return { objects: NOTHING, changed: 0 }; }
    const inArea = { x: before.x - stood.x, y: before.y - stood.y }, gone = { x: after.x - before.x, y: after.y - before.y };
    const wanted = new Map(known.flatMap((object) => { const mover = moverOf(object, file.objects[object.row.id]!, inArea); return mover ? [[object.row.id, mover] as const] : []; }));
    const stay = (id: string, why: LeftWhy | { said: string }) => { leave(wanted.get(id)!.object.row, why); wanted.delete(id); };
    for (const [id, { object }] of [...wanted]) if (!editing?.editable || !sessions?.manage) stay(id, 'boardReadOnly'); else if (object.at.locked) stay(id, 'locked');

    // A fenced area holds others and a drawing lies under them, so the two only ask for the ground.
    const flat = flatIds(places);
    const ground = ahead.ground(), ids = new Set(wanted.keys()), order = new Map([...wanted.keys()].map((id, at) => [id, at])), overlaps = ahead.copy.buildOverlapsObject;
    const stands = objectsJudge(ground, ids), lies = objectsJudge({ ...ground, objects: new Map() }, ids);
    const solid = [...wanted.values()].filter(({ object }) => !flat.has(object.row.id)), stopped = inEachOthersWay(solid), coming = comingOnto(solid, gone);
    let staying = [...wanted].flatMap(([id, { to }]) => {
        const said = (flat.has(id) ? lies : stands)([shifted(to, gone.x, gone.y)]) ?? (stopped.has(id) ? overlaps : null);
        return said ? [{ id, said }] : [];
    });
    // One that stays is in the way of others again: of those that would come to lie on it, and of no one else.
    while (staying.length) {
        for (const { id, said } of staying) stay(id, { said });
        const held = new Set(staying.flatMap(({ id }) => coming.get(id) ?? []));
        staying = [...held].filter((id) => wanted.has(id)).sort((a, b) => order.get(a)! - order.get(b)!).map((id) => ({ id, said: overlaps }));
    }
    return { objects: changesOf(wanted, file, here, flat, editing?.carried), changed: wanted.size };
}

function changesOf(
    wanted: ReadonlyMap<string, Mover>, file: TwinWorld, here: ReadonlyMap<string, FieldObject>, flat: ReadonlySet<string>, carried: ((ids: readonly string[]) => readonly string[]) | undefined,
): ArrangeObjects {
    const resizes: ArrangeObjects['resizes'][number][] = [], moves = new Map<string, { x: number; z: number }>();
    for (const [id, { object, to, resized }] of wanted) {
        // A fenced area that changes its corner and its size at once leaves what is in it where it stands.
        if (resized || (flat.has(id) && canResize(object) && !object.at.ink)) resizes.push({ id, ...to }); else moves.set(id, { x: to.x, z: to.z });
    }
    // What is carried along without asking, and stands in the file, stays where the file has it.
    for (const id of carried?.([...moves.keys()]) ?? []) {
        const object = here.get(id);
        if (object && !wanted.has(id) && Object.hasOwn(file.objects, id)) moves.set(id, { x: object.at.x, z: object.at.z });
    }
    return { resizes, moves: [...moves].map(([id, at]) => ({ id, ...at })) };
}
