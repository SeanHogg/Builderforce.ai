/** The timeline's pure maths (mockup drawLanes, scrubAt, syncSource): lanes, the shared axis, the cursor, live-session playback and the budget share. */
import type { Commit } from '../sourceTypes';
import type { WorldBudget } from './agentWorldTypes';
import { agentColourIndex, laneColour } from './agentColours';
import { AGENT_TONES, agentTone } from '../scene/themeTokens';

/** A file an agent changed at `ts`: a tick in its lane. */
export interface TimelineFile { agentId: string; ts: number }
/** An agent waited for a person at `ts` (an ask): a red tick in its lane. */
export interface TimelineWait { agentId: string; ts: number }
/** An agent held by a Pause from `from` to `to` (absent while it still is): a span over its lane. */
export interface TimelinePause { agentId: string; from: number; to?: number | undefined }
/** One agent's span, first to last event. */
export interface TimelineLane { agentId: string; from: number; to: number }
export interface TimelineMark { sha: string; at: number }

export interface TimelineModel {
    /** In join order (first event first), like the mockup's lanes. */
    lanes: TimelineLane[];
    ticks: readonly TimelineFile[];
    marks: TimelineMark[];
    waits: readonly TimelineWait[];
    /** Paused spans; an open one runs to the live head. */
    pauses: readonly TimelinePause[];
    flags: number[];
    start: number;
    span: number;
    /** Nothing at all to draw. */
    empty: boolean;
    /** The live session has something to play: a lane, a wait or a review. */
    session: boolean;
    /** Before this moment only daily totals are left (a recorded time): that part of the strip is shaded. */
    detailFrom?: number;
}

const NONE: readonly never[] = [];

/** One span per agent, its change ticks and waits, the review flags, and the axis they share with the commits. */
export function timelineModel(files: readonly TimelineFile[], commits: readonly Commit[] | undefined, waits: readonly TimelineWait[] = NONE, reviews: readonly number[] = NONE, pauses: readonly TimelinePause[] = NONE): TimelineModel {
    const byAgent = new Map<string, TimelineLane>();
    for (const f of files) {
        const lane = byAgent.get(f.agentId);
        if (!lane) byAgent.set(f.agentId, { agentId: f.agentId, from: f.ts, to: f.ts });
        else { lane.from = Math.min(lane.from, f.ts); lane.to = Math.max(lane.to, f.ts); }
    }
    for (const { agentId, ts } of waits) {
        if (!byAgent.has(agentId)) byAgent.set(agentId, { agentId, from: ts, to: ts });
    }
    // A paused span stretches its agent's lane over it (an open one to its start: the axis's end is the live head).
    for (const { agentId, from, to } of pauses) {
        const lane = byAgent.get(agentId);
        const until = to ?? from;
        if (!lane) byAgent.set(agentId, { agentId, from, to: until });
        else { lane.from = Math.min(lane.from, from); lane.to = Math.max(lane.to, until); }
    }
    // A stable sort: agents that joined together keep the order they arrived in.
    const lanes = [...byAgent.values()].sort((a, b) => a.from - b.from);
    const marks = (commits ?? []).map(c => ({ sha: c.sha, at: Date.parse(c.at) })).filter(c => Number.isFinite(c.at));
    const flags = reviews.filter(Number.isFinite);
    let start = Infinity, end = -Infinity;
    for (const lane of lanes) { start = Math.min(start, lane.from); end = Math.max(end, lane.to); }
    for (const at of [...marks.map(m => m.at), ...waits.map(w => w.ts), ...flags]) { start = Math.min(start, at); end = Math.max(end, at); }
    const session = lanes.length > 0 || waits.length > 0 || flags.length > 0;
    const empty = !session && !marks.length;
    if (empty) start = end = 0;
    return { lanes, ticks: files, marks, waits, pauses, flags, start, span: Math.max(1, end - start), empty, session };
}

/** Paused spans as of `now`: one still open runs to `now`, so a held agent's lane grows while it is held, not only after Resume. */
export function pausesAt(pauses: readonly TimelinePause[], now: number): readonly TimelinePause[] {
    return pauses.some(pause => pause.to === undefined) ? pauses.map(pause => (pause.to === undefined ? { ...pause, to: Math.max(pause.from, now) } : pause)) : pauses;
}

/** The live head: the last moment on the axis. */
export const timelineEnd = (model: Pick<TimelineModel, 'start' | 'span'>) => model.start + model.span;

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** Where the cursor stands, 0..1: the scrubbed moment, else the replayed commit, else the live head. */
export function cursorRatio(model: Pick<TimelineModel, 'start' | 'span'>, scrubAt: number | undefined, markAt?: number): number {
    if (scrubAt !== undefined) return clamp01((scrubAt - model.start) / model.span);
    if (markAt !== undefined) return clamp01((markAt - model.start) / model.span);
    return 1;
}

/** How far behind the live head the cursor is (ms); 0 at the head. */
export function behindMs(model: Pick<TimelineModel, 'start' | 'span'>, scrubAt: number | undefined): number {
    return scrubAt === undefined ? 0 : Math.max(0, timelineEnd(model) - scrubAt);
}

/** One frame of live-session playback: the next moment, or undefined once it reaches the live head (it follows live from there). */
export function advanceScrub(at: number, elapsedMs: number, speed: number, end: number): number | undefined {
    const next = at + Math.max(0, elapsedMs) * speed;
    return next >= end ? undefined : next;
}

/** The space either side of the axis a commit diamond takes (CSS px). */
export const DIAMOND_PX = 5;
/** The mockup's lane: at most 5 px, 3 px from the top. */
export const LANE_MAX_PX = 5;
const LANE_TOP_PX = 3;

/** The plot's usable width: a diamond's room at each end. */
export const plotWidth = (width: number) => Math.max(1, width - 2 * DIAMOND_PX);

/** A moment's x on a canvas `width` px wide. */
export function plotX(at: number, model: Pick<TimelineModel, 'start' | 'span'>, width: number): number {
    return ((at - model.start) / model.span) * plotWidth(width) + DIAMOND_PX;
}

/** The axis ratio under a pointer `x` px from the canvas's left edge. */
export const ratioAtX = (x: number, width: number) => clamp01((x - DIAMOND_PX) / plotWidth(width));

/** Lane `i`'s top and the bar height, for `count` lanes above the commit axis of a `height` px canvas. */
export function laneRows(count: number, height: number): { y: (i: number) => number; bar: number; axis: number } {
    const axis = height - DIAMOND_PX - 2;
    const area = Math.max(1, axis - DIAMOND_PX - LANE_TOP_PX);
    const pitch = Math.min(LANE_MAX_PX, area / Math.max(1, count));
    return { y: i => LANE_TOP_PX + i * pitch, bar: Math.max(1, pitch - 1), axis };
}

type StyleReader = Pick<CSSStyleDeclaration, 'getPropertyValue'>;

/** The agent's world-colour token: the stage's `agentTone` slot (`--stage-agent-1..7`) for the agent's stable hash index. */
export function agentToken(agentId: string): string {
    return '--stage-agent-' + (AGENT_TONES.indexOf(agentTone(agentColourIndex(agentId))) + 1);
}

/**
 * The agent's world colour: the stage token where the theme sets it, else its `--aw-agent-N` lane colour. Read from the canvas's
 * computed style (the stage's `agentColour(index, colors)` needs a full world reading the timeline does not hold).
 */
export function agentLaneColour(agentId: string, style?: StyleReader): string {
    return style?.getPropertyValue(agentToken(agentId)).trim() || laneColour(agentId, style);
}

/** A theme token's value, else the element's own text colour (itself a token), so the canvas never hard-codes a colour. */
export function tokenColour(style: StyleReader & { color?: string }, name: string): string {
    return style.getPropertyValue(name).trim() || style.color || 'currentColor';
}

/** The share of the budget spent, 0..100, and whether it is used up. */
export function budgetShare(budget: WorldBudget): { percent: number; over: boolean } {
    const cap = Math.max(0.01, budget.cap);
    return { percent: Math.min(100, Math.max(0, (budget.spent / cap) * 100)), over: budget.spent >= cap };
}

/** `mmm:ss`: minutes are not wrapped into hours (the mockup's "586:57"). */
export function mmss(ms: number): string {
    const s = Math.max(0, Math.round(ms / 1000));
    return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
}

/** The short "how far behind" the source button shows: `0:42`, not `00:42` (mockup syncSource). */
export const behindLabel = (ms: number) => mmss(ms).replace(/^0/, '');
