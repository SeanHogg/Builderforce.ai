/**
 * The fixed things, the scenery and the decorations of a World file on this ground: what of them differs. What of that may be done is
 * `fittingPatch`. Pure.
 */

import { DESIGN_LAYOUT, worldThingKind, type WorldLayout, type WorldLayoutPatch } from '@builderforce/creation-canvas-contract';
import type { TwinWorld } from '@builderforce/stage3d/models';
import { groundGrown, needOf, ownGroundReason } from '../build/buildCheck';
import { nameIn, type ArrangePart, type LeftOut } from './arrangement';
import { isCityThing } from './cityThings';
import type { GroundAhead } from './groundAhead';
import { spotOfRect } from './worldRecord';

const PARTS = Object.keys(DESIGN_LAYOUT) as (keyof WorldLayout)[];
type Changes<Part extends keyof WorldLayout> = Record<string, WorldLayout[Part][string] | null>;

/** The same entry, whatever order its fields were written in. */
const isSame = (a: object | undefined, b: object): boolean => {
    const fields = Object.entries(a ?? {});
    return fields.length === Object.keys(b).length && fields.every(([key, value]) => (b as Record<string, unknown>)[key] === value);
};

/** `own`: the file is of this very World, so what it does not name of the code city stood where it was planned. */
function wantedThings(file: TwinWorld, ahead: GroundAhead, own: boolean, left: LeftOut[]): Changes<'things'> {
    const standing = new Map(ahead.things().map((thing) => [thing.id, thing])), held = ahead.layout.things, wanted: Changes<'things'> = {};
    for (const [id, { x, z }] of Object.entries(file.layout.things)) {
        const thing = standing.get(id), now = thing ? spotOfRect(thing.rect) : isCityThing(id) ? held[id] : undefined;
        // Its size is what it is here: a town has as much ground as its buildings need now.
        if (now) { if (now.x !== x || now.z !== z) wanted[id] = { ...now, x, z }; } else left.push({ part: 'thing', id, name: nameIn(file, id), why: isCityThing(id) ? 'city' : 'gone' });
    }
    for (const id of Object.keys(held)) {
        if (!Object.hasOwn(file.layout.things, id) && (Object.hasOwn(file.stands, id) || (own && isCityThing(id)))) wanted[id] = null;
    }
    return wanted;
}

function wantedScenery(file: TwinWorld, { layout: { scenery }, copy }: GroundAhead, left: LeftOut[]): Changes<'scenery'> {
    const wanted: Changes<'scenery'> = {};
    for (const [id, change] of Object.entries(file.layout.scenery)) {
        if (isSame(scenery[id], change)) continue;
        const rect = groundGrown(id), said = rect && !('off' in change) ? ownGroundReason(needOf(id), { ...rect, x: rect.x + change.dx, y: rect.y + change.dz }, copy) : null;
        if (!rect || said) left.push({ part: 'landscape', id, name: null, why: said ? { said } : 'gone' }); else wanted[id] = change;
    }
    for (const id of Object.keys(scenery)) if (!Object.hasOwn(file.layout.scenery, id)) wanted[id] = null;
    return wanted;
}

function wantedDecor({ layout }: TwinWorld, { layout: { decor } }: GroundAhead): Changes<'decor'> {
    const wanted: Changes<'decor'> = {};
    for (const [id, piece] of Object.entries(layout.decor)) if (!isSame(decor[id], piece)) wanted[id] = piece;
    for (const id of Object.keys(decor)) if (!Object.hasOwn(layout.decor, id)) wanted[id] = null;
    return wanted;
}

/** All that the file has otherwise than this ground. What is not here at all is told of in `left`. */
export const wantedLayout = (file: TwinWorld, ahead: GroundAhead, own: boolean, left: LeftOut[]): WorldLayoutPatch =>
    ({ things: wantedThings(file, ahead, own, left), scenery: wantedScenery(file, ahead, left), decor: wantedDecor(file, ahead) });

/** A patch without these ids, or with them alone. An id names one thing, whichever part it is in. */
export const patchOf = (patch: WorldLayoutPatch, keep: (id: string) => boolean): WorldLayoutPatch =>
    Object.fromEntries(PARTS.map((part) => [part, Object.fromEntries(Object.entries(patch[part] ?? {}).filter(([id]) => keep(id)))]));

export const idsOf = (patch: WorldLayoutPatch): string[] => PARTS.flatMap((part) => Object.keys(patch[part] ?? {}));
export const partOf = (id: string): ArrangePart => (worldThingKind(id) ? 'thing' : 'landscape');
