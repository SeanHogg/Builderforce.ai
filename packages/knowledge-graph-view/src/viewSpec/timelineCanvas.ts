/** Draws the timeline's activity strip (mockup drawLanes): one lane per agent in its colour, its paused spans, change and wait ticks, review flags, commit diamonds and the cursor. */
import type { AgentIdentity } from '@builderforce/agent-world/stage';
import { agentLaneColour, DIAMOND_PX, laneRows, plotWidth, plotX, tokenColour, type TimelineModel } from './timelineLanes';

/** Lane opacity before and after the cursor (mockup drawLanes). */
const LANE_PAST_ALPHA = 0.85;
const LANE_AHEAD_ALPHA = 0.3;
const TICK_PX = 2;
const FLAG_W = 7;
const FLAG_H = 5;
const MAX_DPR = 2;
/** The part whose detail is gone: hatched, so it never reads as a quiet time. */
const HATCH_PX = 6;

const TRACK_PX = 2;
const HEAD_PX = 14;

/** Nothing happened yet: a thin track with the live head at its end, on no ground of its own. Only real activity gets lanes. */
function drawQuiet(ctx: CanvasRenderingContext2D, width: number, height: number, token: (name: string) => string) {
    const middle = Math.round(height / 2);
    ctx.fillStyle = token('--bf-border');
    ctx.fillRect(0, middle - TRACK_PX / 2, width, TRACK_PX);
    ctx.fillStyle = token('--bf-accent');
    ctx.fillRect(width - TRACK_PX, middle - HEAD_PX / 2, TRACK_PX, HEAD_PX);
}

function drawWithoutDetail(ctx: CanvasRenderingContext2D, until: number, height: number, token: (name: string) => string) {
    if (until <= 0) return;
    ctx.fillStyle = token('--bf-border');
    ctx.globalAlpha = LANE_PAST_ALPHA;
    for (let x = 0; x < until; x += HATCH_PX) ctx.fillRect(x, 0, 1, height);
    ctx.fillStyle = token('--bf-text-muted');
    ctx.fillRect(until - 1, 0, 2, height);
    ctx.globalAlpha = 1;
}

/** `agents`: who the lanes' agents are, so a lane is its agent's colour; one that is gone keeps its id's. */
export function drawTimeline(el: HTMLCanvasElement, model: TimelineModel, cursor: number, selected: (sha: string) => boolean, agents?: ReadonlyMap<string, AgentIdentity>): void {
    const ctx = typeof el.getContext === 'function' ? el.getContext('2d') : null;
    if (!ctx) return;
    const width = el.clientWidth || 300, height = el.clientHeight || 50, dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    if (el.width !== Math.round(width * dpr)) el.width = Math.round(width * dpr);
    if (el.height !== Math.round(height * dpr)) el.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const style = getComputedStyle(el);
    const token = (name: string) => tokenColour(style, name);
    if (model.empty && model.detailFrom === undefined) return drawQuiet(ctx, width, height, token);
    const x = (at: number) => plotX(at, model, width);
    const now = model.start + cursor * model.span;
    const rows = laneRows(model.lanes.length, height);
    const laneY = new Map<string, number>();

    ctx.fillStyle = token('--bf-surface-2');
    ctx.fillRect(0, 0, width, height);
    if (model.detailFrom !== undefined) drawWithoutDetail(ctx, Math.min(width, x(model.detailFrom)), height, token);
    model.lanes.forEach((lane, i) => {
        const y = rows.y(i);
        laneY.set(lane.agentId, y);
        ctx.globalAlpha = lane.from <= now ? LANE_PAST_ALPHA : LANE_AHEAD_ALPHA;
        ctx.fillStyle = agentLaneColour(agents?.get(lane.agentId) ?? lane.agentId, style);
        ctx.fillRect(x(lane.from), y, Math.max(2, x(lane.to) - x(lane.from)), rows.bar);
    });
    // A paused span is drawn over its agent's lane in the warning tone; one still open runs to the live head.
    ctx.globalAlpha = LANE_PAST_ALPHA;
    ctx.fillStyle = token('--bf-warning');
    for (const pause of model.pauses) {
        const y = laneY.get(pause.agentId);
        if (y === undefined) continue;
        const from = x(pause.from), to = x(pause.to ?? model.start + model.span);
        ctx.fillRect(from, y, Math.max(2, to - from), rows.bar);
    }
    ctx.globalAlpha = 1;
    // A file change is a tick in the agent's lane; a wait for a person, a red one.
    const ticks = (events: readonly { agentId: string; ts: number }[], colour: string) => {
        ctx.fillStyle = colour;
        for (const e of events) {
            const y = laneY.get(e.agentId);
            if (y !== undefined) ctx.fillRect(x(e.ts) - TICK_PX / 2, y - 1, TICK_PX, rows.bar + 2);
        }
    };
    if (model.lanes.length) {
        ticks(model.ticks, token('--bf-text'));
        ticks(model.waits, token('--bf-danger'));
    }
    // A review run started: a flag on the axis.
    ctx.fillStyle = token('--bf-success');
    for (const at of model.flags) { ctx.fillRect(x(at) - TICK_PX / 2, 0, TICK_PX, height); ctx.fillRect(x(at), 0, FLAG_W, FLAG_H); }
    // A diamond on the time axis per commit; the replayed ones are larger.
    if (model.marks.length) {
        const warning = token('--bf-warning');
        for (const m of model.marks) {
            const cx = x(m.at), r = selected(m.sha) ? DIAMOND_PX + 1 : DIAMOND_PX - 1;
            ctx.fillStyle = warning;
            ctx.beginPath(); ctx.moveTo(cx, rows.axis - r); ctx.lineTo(cx + r, rows.axis); ctx.lineTo(cx, rows.axis + r); ctx.lineTo(cx - r, rows.axis); ctx.closePath(); ctx.fill();
        }
    }
    ctx.fillStyle = token('--bf-accent');
    ctx.fillRect(cursor * plotWidth(width) + DIAMOND_PX - 1, 0, 2, height);
}
