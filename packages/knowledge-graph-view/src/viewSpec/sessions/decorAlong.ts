/**
 * WHAT PEOPLE PUT ON A SESSION'S GROUND GOES ALONG WHEN IT IS MOVED, however it is moved: dragged in Build, dragged by its handles,
 * or put down after Move. The outline asks here whether it may, and `settleHere` does it. One that gets another size moves nothing.
 */

import { decorInArea, groundSettled, type SessionAreaRect, type WorldLayout, type WorldLayoutPatch } from '@builderforce/creation-canvas-contract';
import { decorReason } from '../../stage/world/build/buildCheck';
import type { AgentWorldCopy } from '../agentWorldCopyTypes';
import type { SessionAim, SessionDesk } from './sessionDesk';

type Decor = NonNullable<WorldLayoutPatch['decor']>;

/** The decorations of one ground, as they stand on the other; null when none go along. */
function shifted(layout: WorldLayout, from: SessionAreaRect, to: SessionAreaRect): Decor | null {
    const dx = to.x - from.x, dz = to.y - from.y;
    const otherSize = groundSettled(from.w) !== groundSettled(to.w) || groundSettled(from.h) !== groundSettled(to.h);
    if (otherSize || (dx === 0 && dz === 0)) return null;
    const along = decorInArea(layout, from).map((id) => { const piece = layout.decor[id]!; return [id, { ...piece, x: piece.x + dx, z: piece.z + dz }] as const; });
    return along.length ? Object.fromEntries(along) : null;
}

/** The outline of a session that stands at `from`, with the reason why its decorations may not follow it there. */
export function withDecorations(aim: SessionAim, from: SessionAreaRect | null, { decorations }: SessionDesk, copy: AgentWorldCopy): SessionAim {
    if (aim.refusal || !from || !decorations) return aim;
    const layout = decorations.now(), decor = shifted(layout, from, aim.area), along = decor && decorReason(layout, decor, copy);
    return along ? { ...aim, along } : aim;
}

/** The session was moved, and that is its desk's last step: its decorations follow, as they stand on its old ground now. */
export function takeDecorations({ decorations }: SessionDesk, from: SessionAreaRect | null, to: SessionAreaRect): void {
    const decor = from && decorations && shifted(decorations.now(), from, to);
    if (decor) decorations!.change({ decor }, true);
}
