/**
 * What a person can take hold of in Build, one function for each kind: the objects of the board, a System of them, a fixed thing, a
 * piece of the landscape, a session. Each says what it covers where it is carried, why it may not go there, and how it is put down, so
 * the layer that follows the pointer knows none of them apart. Design units. Pure, but for the one write at the end.
 */

import { areaHolds, decorationRect, type Decoration, type SessionAreaRect, type WorldLayoutPatch } from '@builderforce/creation-canvas-contract';
import { settleHere, isManaged } from '../../../viewSpec/sessions/sessionActions';
import { DRAG_SNAP, aimAt, inTheWayOf, middleOf, standingOf } from '../../../viewSpec/sessions/sessionMoves';
import { withDecorations } from '../../../viewSpec/sessions/decorAlong';
import { groundText, problemText, whyNotThere } from '../../../viewSpec/sessions/sessionWords';
import type { BuildPiece, BuildTool } from '../../../viewSpec/build/worldBuild';
import type { GroundRect, WorldEditing } from '../../../viewSpec/worldEditing';
import { groundRectOfArea } from '../sessions/sessionGround';
import { hiddenBy } from '../terrain/sceneryLayout';
import type { SceneryPiece } from '../terrain/sceneryPlan';
import {
    areaOfRect, clearedReason, decorationGround, layoutGroundOf, layoutReason, needOf, objectsJudge, ownGroundReason, pieceRect, shifted, type BuildGround, type GroundNeed,
} from './buildCheck';
import { smallestAt, type WorldThing } from './worldThings';

/** How what is held would stand. */
export interface Standing { readonly rects: readonly GroundRect[]; /** Null ⇒ it may. */ readonly reason: string | null }

export interface Grab {
    /** Its middle before it is moved. */
    readonly middle: { readonly x: number; readonly z: number };
    /** The rows drawn on their way with it. */
    readonly lifted: ReadonlySet<string>;
    /** Carried this far from where it stands. */
    at(dx: number, dz: number): Standing;
    /** The ground it goes on, for the advice when it is refused. Absent ⇒ dry land. */
    readonly needs?: GroundNeed;
    drop(dx: number, dz: number): void;
    /** It was pressed and not carried. */
    click?(): void;
}

export interface BuildHand extends BuildGround {
    readonly tool: BuildTool;
    readonly canLayout: boolean;
    readonly editing: WorldEditing | undefined;
    /** The ground the island's own scenery leaves free (`clearGround`): a piece put there would not be drawn. */
    readonly clear: readonly SessionAreaRect[];
}

const NOTHING_LIFTED: ReadonlySet<string> = new Set();

/** Objects by their ids; `locked` when one of them is, and nothing for none that is there. What a frame holds comes along. */
export function objectsGrab(hand: BuildHand, ids: readonly string[]): Grab | 'locked' | null {
    const { editing, objects, tool, copy, sessions } = hand;
    const moving = ids.flatMap((id) => { const object = objects.get(id); return object ? [{ id, at: object.at }] : []; });
    if (!editing?.editable || !moving.length) return null;
    if (moving.some(({ at }) => at.locked)) return 'locked';
    const lifted = new Set([...moving.map(({ id }) => id), ...editing.carried(moving.map(({ id }) => id))]);
    const grounds = [...lifted].flatMap((id) => objects.get(id)?.at ?? []).map(({ x, z, width, depth }): GroundRect => ({ x, z, width, depth }));
    const judge = objectsJudge(hand, lifted), share = 1 / moving.length;
    return {
        middle: { x: moving.reduce((sum, { at }) => sum + at.x, 0) * share, z: moving.reduce((sum, { at }) => sum + at.z, 0) * share },
        lifted,
        at: (dx, dz) => { const rects = grounds.map((rect) => shifted(rect, dx, dz)); return { rects, reason: judge(rects) }; },
        drop: (dx, dz) => {
            editing.move(moving.map(({ id, at }) => ({ id, x: at.x + dx, z: at.z + dz })));
            tool.movedObjects();
            const own = standingOf(sessions ?? { list: [] }, sessions?.entered ?? null)?.stand.area;
            const out = own && moving.some(({ at }) => !areaHolds(own, areaOfRect(shifted(at, dx, dz))));
            tool.say(out ? copy.buildOutside : null);
        },
    };
}

/** What a step of the layout does to one thing or piece, and where that is then. */
function layoutGrab(hand: BuildHand, rect: GroundRect, lifted: ReadonlySet<string>, patch: (dx: number, dz: number) => WorldLayoutPatch,
    { click, reason }: { click?: () => void; reason?: (rect: GroundRect) => string | null } = {}): Grab {
    const on = layoutGroundOf(hand);
    return {
        middle: rect, lifted,
        at: (dx, dz) => { const at = shifted(rect, dx, dz); return { rects: [at], reason: reason?.(at) ?? layoutReason(hand, on, patch(dx, dz)) }; },
        drop: (dx, dz) => { hand.tool.change(patch(dx, dz)); hand.tool.say(null); },
        ...(click && { click }),
    };
}

/** A fixed thing. A district takes along the buildings people moved in it; the others stand where it stands anyway. */
export function thingGrab(hand: BuildHand, thing: WorldThing): Grab {
    const { layout: { things: laid }, things } = hand, { x, y, w, h } = thing.rect;
    const along = things.filter(({ id, district }) => district === thing.id && laid[id]);
    return layoutGrab(hand, groundRectOfArea(thing.rect), new Set(thing.rows), (dx, dz) => ({ things: {
        [thing.id]: { x: x + w / 2 + dx, z: y + h / 2 + dz, w, d: h },
        ...Object.fromEntries(along.map(({ id }) => { const spot = laid[id]!; return [id, { ...spot, x: spot.x + dx, z: spot.z + dz }]; })),
    } }));
}

export function decorationGrab(hand: BuildHand, id: string, piece: Decoration): Grab {
    return layoutGrab(hand, decorationGround(piece), NOTHING_LIFTED, (dx, dz) => ({ decor: { [id]: { ...piece, x: piece.x + dx, z: piece.z + dz } } }),
        { click: () => hand.tool.pick({ part: 'decor', id }) });
}

/** A piece of the island's own, where it stands now. */
export function sceneryGrab(hand: BuildHand, piece: SceneryPiece): Grab {
    const change = hand.layout.scenery[piece.id], from = change && !('off' in change) ? change : { dx: 0, dz: 0 }, { copy } = hand;
    const needs = needOf(piece.id);
    const grab = layoutGrab(hand, groundRectOfArea(pieceRect(piece)), NOTHING_LIFTED, (dx, dz) => ({ scenery: { [piece.id]: { dx: from.dx + dx, dz: from.dz + dz } } }),
        { click: () => hand.tool.pick({ part: 'scenery', id: piece.id }), reason: (rect) => ownGroundReason(needs, areaOfRect(rect), copy) });
    return {
        ...grab, needs,
        at: (dx, dz) => {
            const standing = grab.at(dx, dz), hiding = standing.reason ? undefined : hiddenBy(piece.solids.map(({ x, z }) => ({ x: x + dx, z: z + dz })), hand.clear);
            return hiding ? { ...standing, reason: clearedReason(hiding, hand) } : standing;
        },
    };
}

/** The piece of landscape that was clicked, as its ground; null once it is gone. */
export function pickedGround(picked: BuildPiece | null, { decor }: BuildGround['layout'], pieces: readonly SceneryPiece[]): GroundRect | null {
    if (!picked) return null;
    if (picked.part === 'decor') return decor[picked.id] ? decorationGround(decor[picked.id]!) : null;
    const piece = pieces.find(({ id }) => id === picked.id);
    return piece ? groundRectOfArea(pieceRect(piece)) : null;
}

/** A piece taken in hand by its name; null once it is gone. */
export function pieceGrab(hand: BuildHand, { part, id }: BuildPiece, pieces: readonly SceneryPiece[]): Grab | null {
    if (part === 'decor') { const piece = hand.layout.decor[id]; return piece ? decorationGrab(hand, id, piece) : null; }
    const piece = pieces.find((one) => one.id === id);
    return piece ? sceneryGrab(hand, piece) : null;
}

/** The landscape a person presses: the smallest piece there, so a pine on the grass and not the grass. */
export function landscapeGrab(hand: BuildHand, pieces: readonly SceneryPiece[], at: { x: number; z: number }): Grab | null {
    const { decor } = hand.layout;
    const found = smallestAt([
        ...Object.entries(decor).map(([id, piece]) => ({ rect: decorationRect(piece), grab: () => decorationGrab(hand, id, piece) })),
        ...pieces.map((piece) => ({ rect: pieceRect(piece), grab: () => sceneryGrab(hand, piece) })),
    ], at);
    return found?.grab() ?? null;
}

/** A whole session with all it holds; the decorations on its ground go along (`decorAlong.ts`). A click makes it ready to be resized. */
export function sessionGrab(hand: BuildHand, id: string): Grab | null {
    const { sessions, copy, tool } = hand, entry = standingOf(sessions ?? { list: [] }, id);
    if (!sessions || !isManaged(sessions) || !entry?.canEdit) return null;
    const { desk } = sessions.manage;
    // One write at a time: a drag begun meanwhile could not be put down.
    if (desk.state.busy) return null;
    const { area } = entry.stand, middle = middleOf(area), inTheWay = inTheWayOf(sessions, [id]);
    const aim = (dx: number, dz: number) => withDecorations(aimAt({ x: middle.x + dx, z: middle.z + dz }, area, inTheWay, DRAG_SNAP), area, desk, copy);
    const select = () => { if (!desk.state.busy) desk.start({ kind: 'resize', id }); };
    return {
        middle, lifted: NOTHING_LIFTED,
        at: (dx, dz) => { const to = aim(dx, dz), why = whyNotThere(to); return { rects: [groundRectOfArea(to.area)], reason: why && groundText(why, copy) }; },
        drop: (dx, dz) => {
            void settleHere(sessions, { kind: 'move', id }, aim(dx, dz)).then((moved) => {
                const { problem } = desk.state;
                if (!moved) { if (problem) tool.say(problemText(problem, copy)); return; }
                tool.say(null);
                select();
            });
        },
        click: select,
    };
}
