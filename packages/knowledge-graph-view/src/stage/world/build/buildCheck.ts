/**
 * Whether what a person holds in Build may go where they point, in their words when it may not. What is fixed is asked of the one rule
 * the API asks too (`layoutRefusal`), and an object of the ground rule the sessions have; nothing is judged a second way here. Pure.
 */

import {
    areasOverlap, decorationRect, fixedSites, isDryArea, isDryLand, layoutRefusal, siteOfThing, sitesAsLaid, spotRect, worldThingKind,
    type Decoration, type FixedSiteKind, type LayoutGround, type LayoutRefusal, type SessionAreaRect, type WorldLayout, type WorldLayoutPatch, type WorldThingKind,
} from '@builderforce/creation-canvas-contract';
import { fillTemplate } from '../../../template';
import type { AgentWorldCopy, AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { inTheWayOf } from '../../../viewSpec/sessions/sessionMoves';
import { groundText, reasonOf } from '../../../viewSpec/sessions/sessionWords';
import { standsOnGround, takenGround, type WorldSessions } from '../../../viewSpec/sessions/worldSessions';
import type { GroundRect } from '../../../viewSpec/worldEditing';
import type { FieldObject, FieldObjects } from '../field/fieldObjects';
import { rowsIn } from '../placeRegistry';
import { groundRectOfArea, groundRefusal } from '../sessions/sessionGround';
import { sceneryPlan, type SceneryPiece } from '../terrain/sceneryPlan';
import { RectIndex } from './rectIndex';
import type { WorldThing } from './worldThings';

/** The ground as it is when a person picks something up. */
export interface BuildGround {
    readonly layout: WorldLayout;
    readonly places: readonly AgentWorldRow[];
    readonly things: readonly WorldThing[];
    readonly objects: FieldObjects;
    readonly sessions: WorldSessions | undefined;
    readonly copy: AgentWorldCopy;
}

const OBJECT = 'object:';
const SITE_OF: Readonly<Record<WorldThingKind, FixedSiteKind>> = { town: 'town', hq: 'hq', kiosk: 'kiosks', landmark: 'yard', district: 'city', building: 'city' };

/** A rectangle from its corner, as the ground rules have it. */
export const areaOfRect = ({ x, z, width, depth }: GroundRect): SessionAreaRect => ({ x: x - width / 2, y: z - depth / 2, w: width, h: depth });

/** The same carried this far. */
export const shifted = <Rect extends GroundRect>(rect: Rect, dx: number, dz: number): Rect => ({ ...rect, x: rect.x + dx, z: rect.z + dz });

/** The objects that are in nobody's way: a fenced area holds others, and a drawing lies under them. */
export const flatIds = (places: BuildGround['places']): ReadonlySet<string> => new Set([...rowsIn(places, 'frame'), ...rowsIn(places, 'ink')].map(({ id }) => id));

/** The objects that are in each other's way. */
function solidObjects({ places, objects }: Pick<BuildGround, 'places' | 'objects'>): FieldObject[] {
    const flat = flatIds(places);
    return [...objects.values()].filter(({ row }) => !flat.has(row.id));
}

// ---- the scenery's ground ----

/** From the middle of a piece's outermost part to its edge. */
const PIECE_EDGE = 0.6;

/** The ground a piece of scenery stands on. */
export function pieceRect({ solids }: Pick<SceneryPiece, 'solids'>): SessionAreaRect {
    const xs = solids.map(({ x }) => x), zs = solids.map(({ z }) => z);
    const west = Math.min(...xs) - PIECE_EDGE, north = Math.min(...zs) - PIECE_EDGE;
    return { x: west, y: north, w: Math.max(...xs) + PIECE_EDGE - west, h: Math.max(...zs) + PIECE_EDGE - north };
}

/** What a thing stands on: a boat anywhere on the sea, the pier only at the beach it was built at, everything else on dry land. */
export type GroundNeed = 'land' | 'water' | 'beach';
const PIECE_NEEDS: Readonly<Record<string, GroundNeed>> = { boat: 'water', pier: 'beach' };
/** What kind of piece it is: a named piece says so first (`boat:2`). */
export const pieceKind = (id: string): string => id.slice(0, id.indexOf(':'));
export const needOf = (id: string): GroundNeed => PIECE_NEEDS[pieceKind(id)] ?? 'land';
/** It stays where it was built, so no Move is offered for it. It can be taken away. */
export const isFixedPiece = (id: string): boolean => needOf(id) === 'beach';

/** Where a person should point instead; null where nothing else would do. */
const ADVICE: Readonly<Record<GroundNeed, 'sessionChooseGreen' | 'sessionChooseWater' | null>> = { land: 'sessionChooseGreen', water: 'sessionChooseWater', beach: null };
export function withAdvice(reason: string, need: GroundNeed, copy: AgentWorldCopy): string {
    const advice = ADVICE[need];
    return advice ? fillTemplate(copy[advice], { reason }) : reason;
}

/** Every named piece where it grew. Made once, as the plan is. */
let grown: ReadonlyMap<string, SessionAreaRect> | null = null;
export function groundGrown(id: string): SessionAreaRect | undefined {
    grown ??= new Map([...sceneryPlan().pines, ...sceneryPlan().beach].map((piece) => [piece.id, pieceRect(piece)]));
    return grown.get(id);
}

function sceneryGround(id: string, { scenery }: WorldLayout): SessionAreaRect | null {
    const change = scenery[id], rect = groundGrown(id);
    if (!rect || !change || 'off' in change || needOf(id) === 'water') return null;
    return { ...rect, x: rect.x + change.dx, y: rect.y + change.dz };
}

/** Why a boat may not lie here; null when all of it is on the sea. */
export function boatReason({ x, y, w, h }: SessionAreaRect, copy: AgentWorldCopy): string | null {
    const points = [[x, y], [x + w, y], [x, y + h], [x + w, y + h], [x + w / 2, y + h / 2]] as const;
    return points.some(([left, top]) => isDryLand(left, top)) ? copy.buildBoat : null;
}

/** Why a piece that does not stand on dry land may not go here: it is asked about its own ground first. What needs land is the layout's own rule. */
export const ownGroundReason = (need: GroundNeed, rect: SessionAreaRect, copy: AgentWorldCopy): string | null =>
    (need === 'water' ? boatReason(rect, copy) : need === 'beach' ? copy.buildPier : null);

// ---- the fixed things, the scenery and the decorations ----

/** What was refused, in words. `name`: the session that is in the way, where the person is in it. */
export function layoutRefusalText(refusal: LayoutRefusal, copy: AgentWorldCopy, name: string | null = null): string {
    if (refusal.reason === 'full') return copy.buildFull;
    if (refusal.reason === 'changed') return copy.buildChanged;
    if (refusal.reason === 'water') return copy.groundWater;
    const { by } = refusal;
    if (by === 'session') return groundText({ reason: 'overlap', name }, copy);
    const kind = worldThingKind(by), site = kind ? SITE_OF[kind] : by === 'hq-behind' ? 'hq' : fixedSites().find(({ id }) => id === by)?.site;
    if (site) return groundText({ reason: 'site', site }, copy);
    return by.startsWith(OBJECT) ? copy.buildOverlapsObject : copy.buildOverlapsDecor;
}

const isDry = (rect: SessionAreaRect): boolean => isDryArea({ isDryLand }, rect);

/** Why the decorations of a patch may not stand where it puts them; null when they may. They mind no session and no object, so the layout is enough. */
export function decorReason(layout: WorldLayout, decor: NonNullable<WorldLayoutPatch['decor']>, copy: AgentWorldCopy): string | null {
    const refusal = layoutRefusal(layout, { decor }, { sites: fixedSites(), isDry, sessions: [] });
    return refusal && layoutRefusalText(refusal, copy);
}

/** The ground a layout's step is judged on, made once for one drag. */
export function layoutGroundOf(ground: BuildGround): LayoutGround {
    const { things, sessions } = ground;
    return {
        sites: fixedSites(),
        isDry,
        sessions: takenGround(sessions),
        standing: [
            // The towns and the HQ are sites already.
            ...things.filter(({ id }) => siteOfThing(id) === null).map(({ id, rect }) => ({ id, rect })),
            ...solidObjects(ground).map(({ row, at }) => ({ id: `${OBJECT}${row.id}`, rect: areaOfRect(at) })),
        ],
        scenery: sceneryGround,
    };
}

/** The title of the session a thing of the step would stand on, where the person is in it. */
export function sessionInTheWay(sessions: BuildGround['sessions'], refusal: LayoutRefusal, { things }: WorldLayoutPatch): string | null {
    const spot = refusal.reason === 'taken' && refusal.by === 'session' ? things?.[refusal.id] : null;
    return (spot && sessions?.list.filter(standsOnGround).find(({ stand }) => areasOverlap(stand.area, spotRect(spot)))?.title) ?? null;
}

/** Why the step may not be taken; null when it may. */
export function layoutReason({ layout, sessions, copy }: BuildGround, on: LayoutGround, patch: WorldLayoutPatch): string | null {
    const refusal = layoutRefusal(layout, patch, on);
    return refusal && layoutRefusalText(refusal, copy, sessionInTheWay(sessions, refusal, patch));
}

/** Whose ground it is that the scenery leaves free here (`clearGround`), in the same words as any other ground that is taken. */
export function clearedReason({ x, y, w, h }: SessionAreaRect, { things, sessions, copy }: Pick<BuildGround, 'things' | 'sessions' | 'copy'>): string {
    const inIt = ({ rect }: WorldThing) => { const left = rect.x + rect.w / 2, top = rect.y + rect.h / 2; return left >= x && left <= x + w && top >= y && top <= y + h; };
    const session = sessions?.list.filter(standsOnGround).find(({ stand: { area } }) => area.x === x && area.y === y);
    const kind = session ? null : things.map((thing) => (inIt(thing) ? worldThingKind(thing.id) : null)).find((one) => one !== null);
    return groundText(kind ? { reason: 'site', site: SITE_OF[kind] } : { reason: 'overlap', name: session?.title ?? null }, copy);
}

export const decorationGround = (piece: Decoration): GroundRect => groundRectOfArea(decorationRect(piece));

// ---- the objects ----

/** Judges the objects in hand wherever they are carried. `ids`: all that move, which are not in each other's way. */
export function objectsJudge(ground: BuildGround, ids: ReadonlySet<string>): (rects: readonly GroundRect[]) => string | null {
    const { sessions, layout, copy } = ground;
    const inTheWay = inTheWayOf({ list: sessions?.list ?? [], taken: sessions?.taken ?? [], sites: sessions?.sites ?? sitesAsLaid(fixedSites(), layout) },
        sessions?.entered ? [sessions.entered] : []);
    const others = new RectIndex(solidObjects(ground).filter(({ row }) => !ids.has(row.id)).map(({ at }) => areaOfRect(at)));
    return (rects) => {
        for (const rect of rects) {
            const area = areaOfRect(rect), refusal = groundRefusal(area, inTheWay);
            if (refusal) return groundText(reasonOf(refusal), copy);
            if (others.overlaps(area)) return copy.buildOverlapsObject;
        }
        return null;
    };
}
