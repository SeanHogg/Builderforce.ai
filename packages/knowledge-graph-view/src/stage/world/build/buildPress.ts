/** What a press on the ground takes hold of in each mode of Build, and what "Move here" carries. Pure. */

import type { BuildCarry, BuildMode } from '../../../viewSpec/build/worldBuild';
import { standsOnGround } from '../../../viewSpec/sessions/worldSessions';
import { systemsOf, wholeSystems } from '../../../viewSpec/systems/worldSystems';
import type { Target } from '../../interaction/affordances';
import { sessionAt } from '../sessions/sessionGround';
import type { SceneryPiece } from '../terrain/sceneryPlan';
import { landscapeGrab, objectsGrab, pieceGrab, sessionGrab, thingGrab, type BuildHand, type Grab } from './buildGrabs';
import { systemTitle } from './movables';
import { smallestAt, thingOn, thingUnder } from './worldThings';
import { areaOfRect } from './buildCheck';

/** Where a person pressed: the ground there, and what stands under the pointer. */
export interface Press { readonly at: { x: number; z: number }; readonly on: Pick<Target, 'source' | 'ref' | 'key'> | null; readonly shift: boolean }

/** The object under a press: the model itself, else the one whose ground it is, unless the walls of a fixed thing are in front of that. */
function objectUnder({ objects, things }: BuildHand, { on, at }: Press): string | null {
    if (on && objects.has(on.key)) return on.key;
    if (thingOn(things, on)) return null;
    return smallestAt([...objects.values()].map(({ row, at: rect }) => ({ id: row.id, rect: areaOfRect(rect) })), at)?.id ?? null;
}

/** All that is connected to these objects, themselves included. */
const systemGrab = (hand: BuildHand, ids: readonly string[]) => objectsGrab(hand, wholeSystems(ids, systemsOf(hand.places, hand.editing?.edges ?? [])));

function objectOrThing(hand: BuildHand, press: Press): Grab | 'locked' | null {
    const id = objectUnder(hand, press), { editing } = hand;
    if (id === null || !editing?.editable) {
        const thing = hand.canLayout ? thingUnder(hand.things, press.on, press.at) : null;
        return thing && thingGrab(hand, thing);
    }
    const grab = objectsGrab(hand, editing.selected.includes(id) ? editing.selected : [id]);
    const click = () => editing.select([id], press.shift ? 'toggle' : 'only');
    return grab === 'locked' || !grab ? grab : { ...grab, click };
}

const PRESSED: Readonly<Record<BuildMode, (hand: BuildHand, press: Press, pieces: readonly SceneryPiece[]) => Grab | 'locked' | null>> = {
    object: objectOrThing,
    system: (hand, press) => { const id = objectUnder(hand, press); return id === null ? null : systemGrab(hand, [id]); },
    session: (hand, { at }) => {
        const id = sessionAt(at, (hand.sessions?.list ?? []).filter(standsOnGround).map((session) => ({ id: session.id, area: session.stand.area })));
        return id === null ? null : sessionGrab(hand, id);
    },
    landscape: (hand, { at }, pieces) => (hand.canLayout ? landscapeGrab(hand, pieces, at) : null),
};

/** Null ⇒ there is nothing to take hold of: a drag there turns the camera. */
export const pressed = (hand: BuildHand, press: Press, pieces: readonly SceneryPiece[]): Grab | 'locked' | null => PRESSED[hand.tool.mode](hand, press, pieces);

/** What "Move here" has in hand, and its name; null once that is gone. */
export function carriedGrab(hand: BuildHand, carry: BuildCarry, pieces: readonly SceneryPiece[]): { grab: Grab | 'locked'; name: string } | null {
    if (carry.kind === 'piece') {
        const grab = hand.canLayout ? pieceGrab(hand, carry.piece, pieces) : null;
        return grab && { grab, name: hand.copy.buildDecoration };
    }
    if (carry.kind === 'system') {
        const grab = systemGrab(hand, carry.ids);
        return grab && { grab, name: systemTitle(carry.ids, hand.objects, hand.copy) };
    }
    const object = hand.objects.get(carry.id), thing = object ? undefined : hand.things.find(({ id, rows }) => id === carry.id || rows[0] === carry.id);
    const grab = object ? objectsGrab(hand, [carry.id]) : thing && hand.canLayout ? thingGrab(hand, thing) : null;
    return grab && { grab, name: object?.row.title ?? thing?.name ?? '' };
}
