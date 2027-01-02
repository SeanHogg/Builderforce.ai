/** A new decoration in hand: its outline follows the pointer until the ground is clicked. Pure, but for the one write at the end. */

import type { Decoration, DecorationKind } from '@builderforce/creation-canvas-contract';
import { decorationGround, layoutGroundOf, layoutReason } from './buildCheck';
import type { BuildHand, Grab } from './buildGrabs';

/** It has no name until it is put down: this one is only judged. */
const UNNAMED = 'd-new';

/** It comes from nowhere, so it is carried from the middle of the ground. */
export function paintGrab(hand: BuildHand, kind: DecorationKind): Grab {
    const on = layoutGroundOf(hand), piece = (x: number, z: number): Decoration => ({ kind, x, z });
    return {
        middle: { x: 0, z: 0 }, lifted: new Set(),
        at: (x, z) => ({ rects: [decorationGround(piece(x, z))], reason: layoutReason(hand, on, { decor: { [UNNAMED]: piece(x, z) } }) }),
        drop: (x, z) => { hand.tool.add(piece(x, z)); hand.tool.say(null); },
    };
}
