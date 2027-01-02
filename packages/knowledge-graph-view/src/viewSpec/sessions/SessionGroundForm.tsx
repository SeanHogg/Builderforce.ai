/**
 * A session's place and size in numbers, for a World without a 3D ground to point at. It aims as the pointer does (`sessionMoves.ts`),
 * so the same rule answers and the same reasons are given.
 */

import { useEffect, useMemo } from 'react';
import { FIRST_SPOT, SESSION_AREA_MAX, SESSION_AREA_MIN, WORLD_BOUNDS, groundSettled } from '@builderforce/creation-canvas-contract';
import { groundRefusal } from '../../stage/world/sessions/sessionGround';
import type { AgentWorldCopy } from '../agentWorldCopyTypes';
import { finishResize, settleHere, type ManagedSessions } from './sessionActions';
import { useDeskAim, useDeskState, type GroundTask } from './sessionDesk';
import { FIRST_REACH, aimAt, inHand, inTheWayOf, middleOf, selvesOf } from './sessionMoves';
import { withDecorations } from './decorAlong';
import { aimText, whyNotThere } from './sessionWords';

type Side = 'x' | 'y' | 'w' | 'h';
/** The edges the fields count from and to, in whole units. */
const WEST = Math.floor(WORLD_BOUNDS.x), NORTH = Math.floor(WORLD_BOUNDS.y), ACROSS = Math.ceil(WORLD_BOUNDS.w), DOWN = Math.ceil(WORLD_BOUNDS.h);
/** With no camera to ask, a new session begins where the placement rule looks first. */
const BEGIN = { x: FIRST_SPOT.x, z: FIRST_SPOT.y };

export function SessionGroundForm({ sessions, task, copy }: { sessions: ManagedSessions; task: GroundTask; copy: AgentWorldCopy }) {
    const { desk } = sessions.manage, { busy } = useDeskState(desk), pointed = useDeskAim(desk), { list, taken, sites } = sessions;
    const hand = useMemo(() => inHand(task, { list }), [list, task]);
    const obstacles = useMemo(() => inTheWayOf({ list, taken, sites }, selvesOf(task)), [list, taken, sites, task]);
    useEffect(() => {
        if (!hand || desk.aim) return;
        desk.point(hand.area ? { area: hand.area, refusal: null } : aimAt(BEGIN, hand.size, obstacles, FIRST_REACH));
    }, [pointed, desk, hand, obstacles]);
    if (!hand || !pointed) return null;
    const aim = withDecorations(pointed, hand.area, desk, copy), refused = whyNotThere(aim) !== null, { area } = aim;
    const set = (side: Side, value: number) => {
        if (!Number.isFinite(value)) return;
        const next = { x: area.x, y: area.y, w: area.w, h: area.h, [side]: groundSettled(value) };
        desk.point({ area: next, refusal: groundRefusal(next, obstacles) });
    };
    // A session may stand between whole units, so a field takes any number: with a step the browser would hold back the whole form.
    const field = (side: Side, label: string, from: number, least: number, most: number) => <label>{label}
        <input type="number" step="any" min={least} max={most} disabled={busy} value={groundSettled(area[side] - from)} onChange={(e) => set(side, Number(e.target.value) + from)} />
    </label>;
    const sized = area.w >= SESSION_AREA_MIN.w && area.h >= SESSION_AREA_MIN.h && area.w <= SESSION_AREA_MAX && area.h <= SESSION_AREA_MAX;
    return <form className="aw-session__form" onSubmit={(e) => { e.preventDefault(); if (sized) void settleHere(sessions, task, aim); }}>
        <h3>{hand.title}</h3>
        <div className="aw-session__numbers">
            {field('x', copy.sessionWest, WEST, 0, ACROSS)}{field('y', copy.sessionNorth, NORTH, 0, DOWN)}
            {field('w', copy.sessionWidth, 0, SESSION_AREA_MIN.w, SESSION_AREA_MAX)}{field('h', copy.sessionDepth, 0, SESSION_AREA_MIN.h, SESSION_AREA_MAX)}
        </div>
        <p role="status">{refused ? aimText(aim, copy) : `${aimText(aim, copy)} · ${copy.sessionFits}`}</p>
        <div className="aw-session__acts">
            <button type="submit" className="ds-btn primary" disabled={busy || !sized || refused}>{copy.sessionPlaceHere}</button>
            {aim.refusal ? <button type="button" className="ds-btn" disabled={busy} onClick={() => desk.point(aimAt(middleOf(area), area, obstacles, FIRST_REACH))}>{copy.sessionNearest}</button> : null}
            <button type="button" className="ds-btn" disabled={busy} onClick={() => (task.kind === 'resize' ? finishResize(sessions, task) : desk.stop())}>{task.kind === 'resize' ? copy.sessionDone : copy.sessionCancel}</button>
        </div>
    </form>;
}
