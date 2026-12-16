/**
 * An ask whose agent is off the stage is pinned to the nearest stage edge, with its arrow pointing toward the agent
 * (mockup `syncAskOverlay`, M:1839-1850). Pure: the caller measures the card and positions it.
 */

import { clampTo } from '@builderforce/agent-world/stage';

export type AskPin = 'top' | 'bottom' | 'left' | 'right';

/** A projected point in stage pixels; `ok` false = behind the camera. */
export interface StagePoint { x: number; y: number; ok: boolean }

export interface PinnedAsk {
    pin: AskPin;
    /** The card's bottom-centre (it draws at translate(-50%, -100%)). */
    x: number;
    y: number;
    /** The arrow's offset inside the card: along x for top / bottom, along y for left / right. */
    arrow: number;
}

/** Stage margin and the gap the arrow needs, px. */
const MARGIN = 8;
const GAP = 8;
/** The arrow stays this far inside the card's corners, px. */
const ARROW_INSET = 14;

/** The agent's head or feet is off the visible stage (or behind the camera): its ask pins to an edge. */
export function isOffStage(head: StagePoint, footY: number, stage: { width: number; height: number }): boolean {
    return !head.ok || head.x < 0 || head.x > stage.width || footY < 0 || head.y > stage.height;
}

/**
 * Where a card of `size` pins for an agent at `at`: the edge the agent lies beyond (the larger of its normalised x and y
 * offsets from the centre), the card slid along that edge toward the agent, and the arrow's offset toward it. Behind the
 * camera, the point is mirrored through the centre (it lies behind you, so the nearest edge is the opposite one).
 */
export function pinAsk(at: StagePoint, size: { width: number; height: number }, stage: { width: number; height: number }): PinnedAsk {
    const { width: sw, height: sh } = stage, { width: ow, height: oh } = size;
    const px = at.ok ? at.x : sw - at.x, py = at.ok ? at.y : sh - at.y;
    const nx = (px - sw / 2) / (sw / 2), ny = (py - sh / 2) / (sh / 2);
    const pin: AskPin = Math.abs(nx) > Math.abs(ny) ? (nx < 0 ? 'left' : 'right') : (ny < 0 ? 'top' : 'bottom');
    if (pin === 'top' || pin === 'bottom') {
        const x = clampTo(px, MARGIN + ow / 2, sw - MARGIN - ow / 2);
        return { pin, x, y: pin === 'top' ? MARGIN + GAP + oh : sh - MARGIN - GAP, arrow: clampTo(px - (x - ow / 2), ARROW_INSET, Math.max(ARROW_INSET, ow - ARROW_INSET)) };
    }
    const y = clampTo(py + oh / 2, MARGIN + oh, sh - MARGIN);
    return { pin, x: pin === 'left' ? MARGIN + GAP + ow / 2 : sw - MARGIN - GAP - ow / 2, y, arrow: clampTo(py - (y - oh), ARROW_INSET, Math.max(ARROW_INSET, oh - ARROW_INSET)) };
}
