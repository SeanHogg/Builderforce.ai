/**
 * How much of a step of the layout may be taken, by the one rule (`layoutRefusal`), and in how many steps it is written. Pure.
 */

import {
    HQ_THING, layoutRefusal, patchedLayout, siteOfThing, WORLD_LAYOUT_MAX, type LayoutGround, type LayoutRefusal, type WorldLayout, type WorldLayoutPatch,
} from '@builderforce/creation-canvas-contract';
import { layoutGroundOf, layoutRefusalText, sessionInTheWay } from '../build/buildCheck';
import { partOf, patchOf } from './arrangeLayout';
import type { GroundAhead } from './groundAhead';

/** In the order the rule reads a step, so its next answer is of something after the last one. */
const JUDGED = ['things', 'decor', 'scenery'] as const satisfies readonly (keyof WorldLayout)[];

type OneRefused = Exclude<LayoutRefusal, { reason: 'full' }>;

/** All of a step that may not stand with the whole step done. Each thing of it is judged once. */
function allRefused(layout: WorldLayout, patch: WorldLayoutPatch, ground: LayoutGround): LayoutRefusal[] {
    const first = layoutRefusal(layout, patch, ground);
    if (!first || first.reason === 'full') return first ? [first] : [];
    const found: OneRefused[] = [first], laid = patchedLayout(layout, patch), waiting = new Set(JUDGED.flatMap((part) => Object.keys(patch[part] ?? {})));
    for (let last: OneRefused | null = first; last;) {
        for (const id of waiting) { waiting.delete(id); if (id === last.id) break; }
        // On the layout that has the step already, a part of the step changes nothing and is judged alone.
        const next = waiting.size ? layoutRefusal(laid, patchOf(patch, (id) => waiting.has(id)), ground) : null;
        last = next && next.reason !== 'full' ? next : null;
        if (last) found.push(last);
    }
    return found;
}

/** The ids that are new here and too many for the part. */
function tooMany(part: keyof WorldLayout, patch: WorldLayoutPatch, { layout }: GroundAhead): string[] {
    const count = (of: WorldLayout) => Object.keys(of[part]).length;
    const over = count(patchedLayout(layout, patch)) - Math.max(WORLD_LAYOUT_MAX[part], count(layout));
    return Object.keys(patch[part] ?? {}).filter((id) => !Object.hasOwn(layout[part], id)).slice(-over);
}

/** What stays as it is: its reason, and the thing in its way when the step moves that too. */
interface Stays { said: string; by: string | null }

/**
 * Which of the refused ones go out of the step: those that something is in the way of whatever becomes of the others. Where each only has
 * another refused one in its way, those go out that make room for the rest, first who was given a second chance.
 */
function goingOut(found: readonly OneRefused[], blockerOf: (refusal: OneRefused) => string | null, second: ReadonlySet<string>): OneRefused[] {
    const all = new Set(found.map(({ id }) => id));
    const surely = found.filter((refusal) => { const by = blockerOf(refusal); return by === null || !all.has(by); });
    if (surely.length) return surely;
    const out = new Set<string>();
    return [...found.filter(({ id }) => second.has(id)), ...found.filter(({ id }) => !second.has(id))].filter((refusal) => {
        if (out.has(blockerOf(refusal)!)) return false;
        out.add(refusal.id);
        return true;
    });
}

/**
 * As much of a step as may be taken on the ground as it is decided by now, together: two things that change places are in nobody's way.
 * `refused`: the others, each with its reason. One that only another refused one was in the way of is asked once more without that.
 */
export function fittingPatch(ahead: GroundAhead, wanted: WorldLayoutPatch): { patch: WorldLayoutPatch; refused: ReadonlyMap<string, string> } {
    const refused = new Map<string, Stays>(), second = new Set<string>();
    const thingOfSite = new Map(Object.keys(wanted.things ?? {}).map((id) => [siteOfThing(id), id]));
    /** The ground left of a moved HQ is the HQ's as well. */
    const blockerOf = (refusal: OneRefused) => (refusal.reason !== 'taken' ? null : refusal.by === 'hq-behind' ? HQ_THING : thingOfSite.get(refusal.by) ?? refusal.by);
    let patch = wanted, here = ahead.ground(patch), ground = layoutGroundOf(here);
    for (;;) {
        const found = allRefused(ahead.layout, patch, ground), [first] = found;
        let changed: string[];
        if (!first) {
            changed = [...refused].filter(([id, { by }]) => by !== null && refused.has(by) && !second.has(id)).map(([id]) => id);
            if (!changed.length) break;
            for (const id of changed) { second.add(id); refused.delete(id); }
        } else if (first.reason === 'full') {
            changed = tooMany(first.part, patch, ahead);
            for (const id of changed) refused.set(id, { said: layoutRefusalText(first, ahead.copy), by: null });
        } else {
            const out = goingOut(found as OneRefused[], blockerOf, second);
            changed = out.map(({ id }) => id);
            for (const refusal of out) refused.set(refusal.id, { said: layoutRefusalText(refusal, ahead.copy, sessionInTheWay(here.sessions, refusal, patch)), by: blockerOf(refusal) });
        }
        patch = patchOf(wanted, (id) => !refused.has(id));
        // A thing that stays where it is stands there again.
        if (changed.some((id) => partOf(id) === 'thing')) { here = ahead.ground(patch); ground = layoutGroundOf(here); }
    }
    return { patch, refused: new Map([...refused].map(([id, { said }]) => [id, said])) };
}

/** A step in parts that may each be sent: none has more of anything than a layout may. What is taken away goes first and makes the room. */
export function withinLimits(patch: WorldLayoutPatch): WorldLayoutPatch[] {
    const parts = JUDGED.map((part) => {
        const entries = Object.entries(patch[part] ?? {});
        return { part, most: WORLD_LAYOUT_MAX[part], entries: [...entries.filter(([, entry]) => entry === null), ...entries.filter(([, entry]) => entry !== null)] };
    });
    const count = Math.max(...parts.map(({ most, entries }) => Math.ceil(entries.length / most)));
    if (count <= 1) return count ? [patch] : [];
    return Array.from({ length: count }, (_, at): WorldLayoutPatch =>
        Object.fromEntries(parts.map(({ part, most, entries }) => [part, Object.fromEntries(entries.slice(at * most, (at + 1) * most))])));
}
