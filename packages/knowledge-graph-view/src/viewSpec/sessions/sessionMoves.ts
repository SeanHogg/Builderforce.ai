/**
 * What a pointer, an arrow key or a number makes of the session in hand, and what two sessions become when they are merged. Every
 * answer about the ground is the placement rule's (`sessionGround.ts`); this only says what is asked of it. Pure.
 */

import {
    SESSION_AREA_MAX, SESSION_AREA_MIN, SESSION_AREA_SIZE, groundSettled, mergeShift, type BoardShift, type PlacedSessionArea, type SessionAreaRect,
} from '@builderforce/creation-canvas-contract';
import { GROUND_PER_PX } from '../../stage/world/field/boardGround';
import type { GroundPoint } from '../../stage/world/field/ribbons';
import { resizedFrom, type ResizeSide } from '../../stage/world/field/resizeSides';
import {
    autoHue, clampResize, groundRectOfArea, groundRefusal, mergedAreaPlan, nearestSpot, sessionObstacles, type GroundObstacle,
} from '../../stage/world/sessions/sessionGround';
import type { GroundTask, SessionAim } from './sessionDesk';
import { standsOnGround, type StandingSession, type WorldSessionEntry, type WorldSessions } from './worldSessions';

/** How far from where a person points the session may still go: to the nearest ground that is free. */
export const SNAP = 6;
/** It is dragged, so it stays near the hand. */
export const DRAG_SNAP = 3;
/** The first spot offered may be anywhere in sight. */
export const FIRST_REACH = 60;

/** The session with this id where it stands on the ground. */
export function standingOf(sessions: Pick<WorldSessions, 'list'>, id: string | null): StandingSession | null {
    const session = id === null ? undefined : sessions.list.find((entry) => entry.id === id);
    return session && standsOnGround(session) ? session : null;
}

/** All that is in the way of a session, itself not counted. */
export function inTheWayOf(sessions: Pick<WorldSessions, 'list' | 'taken' | 'sites'>, selves: readonly string[]): GroundObstacle[] {
    return sessionObstacles(
        sessions.list.filter(standsOnGround).filter(({ id }) => !selves.includes(id)).map(({ id, title, stand }) => ({ id, title, area: stand.area })),
        sessions.taken, sessions.sites,
    );
}

const settled = ({ x, y, w, h }: SessionAreaRect): SessionAreaRect => ({ x: groundSettled(x), y: groundSettled(y), w: groundSettled(w), h: groundSettled(h) });

/** The same size with its middle here. */
const centredOn = ({ x, z }: GroundPoint, { w, h }: { w: number; h: number }): SessionAreaRect => settled({ x: x - w / 2, y: z - h / 2, w, h });

/** Its middle at this point, or on the nearest ground that is free; with the reason when there is none near. */
export function aimAt(point: GroundPoint, size: { w: number; h: number }, obstacles: readonly GroundObstacle[], reach = SNAP): SessionAim {
    const wanted = centredOn(point, size), area = nearestSpot(wanted, obstacles, reach);
    return area ? { area: settled(area), refusal: null } : { area: wanted, refusal: groundRefusal(wanted, obstacles) };
}

const within = (value: number, least: number): number => Math.min(SESSION_AREA_MAX, Math.max(least, value));

/** The ground a person drew from one corner to the other, never under the least a session has. */
export function aimDrawn(from: GroundPoint, to: GroundPoint, obstacles: readonly GroundObstacle[]): SessionAim {
    const w = within(Math.abs(to.x - from.x), SESSION_AREA_MIN.w), h = within(Math.abs(to.z - from.z), SESSION_AREA_MIN.h);
    const area = settled({ x: to.x < from.x ? from.x - w : from.x, y: to.z < from.z ? from.z - h : from.z, w, h });
    return { area, refusal: groundRefusal(area, obstacles) };
}

/** One of its eight handles went by (dx, dz): as far as the ground lets it, and what stopped it. */
export function aimResized(from: SessionAreaRect, side: ResizeSide, dx: number, dz: number, obstacles: readonly GroundObstacle[]): SessionAim {
    const { x, z, width, depth } = resizedFrom(groundRectOfArea(from), side, dx, dz, { width: SESSION_AREA_MIN.w, depth: SESSION_AREA_MIN.h });
    const { area, stoppedBy } = clampResize(from, { x: x - width / 2, y: z - depth / 2, w: width, h: depth }, obstacles);
    return { area, refusal: null, stoppedBy };
}

/** The middle of an area. */
export const middleOf = ({ x, y, w, h }: SessionAreaRect): GroundPoint => ({ x: x + w / 2, z: y + h / 2 });

/** How large the session in hand is, and its colour. Null when it is not on the ground any more. */
export function inHand(task: GroundTask, sessions: Pick<WorldSessions, 'list'>): { title: string; hue: number; size: { w: number; h: number }; area: PlacedSessionArea | null } | null {
    if (task.kind === 'place') return { title: task.title, hue: task.hue, size: SESSION_AREA_SIZE, area: null };
    const entry = sessions.list.find(({ id }) => id === task.id), area = standingOf(sessions, task.id)?.stand.area ?? null;
    // One that is off the ground is put back on it with the size of a new one.
    if (!entry || (!area && task.kind === 'resize')) return null;
    return { title: entry.title, hue: area?.hue ?? autoHue(entry.id), size: area ?? SESSION_AREA_SIZE, area };
}

/** The ids whose ground is free for this task: its own. */
export const selvesOf = (task: GroundTask): readonly string[] => (task.kind === 'place' ? [] : [task.id]);

// ---- merging ----

/** May this session be merged with another one: the workspace has it, and the person may change it. */
export const canMerge = (session: WorldSessionEntry): session is StandingSession => standsOnGround(session) && session.canEdit && !session.onDevice;

export interface SessionMergePlan {
    target: StandingSession;
    source: StandingSession;
    /** Whose name and colour the merged session has. */
    kept: StandingSession;
    area: PlacedSessionArea;
    /** How far the source's objects move on the target's board. */
    shift: BoardShift;
    /** `around`: one boundary round both where they stand. `beside`: `moved` goes next to the other. `away`: both go to open ground. */
    how: { kind: 'around' } | { kind: 'beside'; moved: StandingSession; other: StandingSession } | { kind: 'away' };
}

/**
 * Two sessions as one. The one the person is in keeps its id, so they stay where they are; else the one whose name is kept does. Null
 * when one of them cannot be merged or no ground is large enough for both.
 */
export function planSessionMerge(sessions: Pick<WorldSessions, 'list' | 'taken' | 'sites' | 'entered'>, ids: readonly [string, string], keep: string): SessionMergePlan | null {
    const [first, second] = ids.map((id) => sessions.list.find((entry) => entry.id === id)) as [WorldSessionEntry | undefined, WorldSessionEntry | undefined];
    if (!first || !second || first === second || !canMerge(first) || !canMerge(second)) return null;
    const plan = mergedAreaPlan(first.stand.area, second.stand.area, inTheWayOf(sessions, ids));
    if (!plan) return null;
    const kept = keep === second.id ? second : first, target = [first, second].find(({ id }) => id === sessions.entered) ?? kept, source = target === first ? second : first;
    const after = (session: StandingSession) => {
        const move = plan.moves.find(({ of }) => of === (session === first ? 'first' : 'second'));
        return { area: { x: session.stand.area.x + (move?.dx ?? 0), y: session.stand.area.y + (move?.dy ?? 0) }, corner: session.corner ?? null };
    };
    const [only] = plan.moves, moved = only?.of === 'first' ? first : second;
    return {
        target, source, kept,
        area: { ...settled(plan.area), hue: kept.stand.area.hue },
        shift: mergeShift(after(target), after(source), GROUND_PER_PX),
        how: !only ? { kind: 'around' } : plan.moves.length > 1 ? { kind: 'away' } : { kind: 'beside', moved, other: moved === first ? second : first },
    };
}
