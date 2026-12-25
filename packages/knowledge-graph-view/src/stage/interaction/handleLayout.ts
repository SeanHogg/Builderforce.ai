/**
 * Where each handle badge goes this frame (the mockup's `fitHandle`, M:3009-3043): a dot far away, an icon in the middle
 * distance, icon + verb near (and always for what is hovered, focused or picked). A badge that would cover another moves
 * up, then shrinks, then hides; one off the stage hides. Pure: the DOM writes what this returns.
 */

import { U } from '../../compute/tasks/placement/levelGeometry';
import { ZOOM_BANDS } from '../world/signs/keepOnStage';

export type HandleMode = 'verb' | 'icon' | 'dot';

export interface HandleSpot {
    key: string;
    /** Screen point of the object's top (CSS px in the stage box). */
    x: number;
    y: number;
    /** The verb badge's measured width (px). */
    verbWidth: number;
    /** Hovered, focused or picked: the verb shows whenever it fits. */
    asked: boolean;
    /** How far above the point the badge's bottom sits (px); absent ⇒ the default lift over an object's top. */
    lift?: number;
}

export interface PlacedHandle {
    key: string;
    mode: HandleMode;
    /** The badge's centre-bottom (CSS px). */
    left: number;
    top: number;
}

export interface HandleView {
    width: number;
    height: number;
    /** Screen px per world unit (the projector's): how near the camera is. */
    pxPerWorld: number;
}

interface Rect { x0: number; x1: number; y0: number; y1: number }

const SIZE: Readonly<Record<Exclude<HandleMode, 'verb'>, readonly [number, number]>> = { icon: [26, 24], dot: [12, 12] };
const VERB_HEIGHT = 24;
/** Badges sit this far above the object's top, and try these extra steps up before they shrink. */
const LIFT = 10, STEPS = [0, 26, 52] as const;
const EDGE = 4, GAP = 2;
/**
 * Closer than this many px per world unit: icons; closer than NEAR: the nearest few show their verb too. The mockup's
 * camera distances (rig.r 58 and 40, M:3020-3021) in the overlays' ONE zoom reading (`ZOOM_BANDS`, px per mockup metre):
 * the old 1.2 / 4 left every place a bare dot at the mockup's own opening view.
 */
export const FAR_PX = ZOOM_BANDS.handleIcon / U, NEAR_PX = ZOOM_BANDS.handleVerbs / U;
/** A place's badge pins on its name plate's anchor and stands this far up, clear of a one-row plate (`.aw-place-plate`). */
export const PLATE_CLEAR_PX = 30;
const NEAR_VERBS = 3;

const hit = (a: Rect, b: Rect) => a.x0 < b.x1 + GAP && a.x1 > b.x0 - GAP && a.y0 < b.y1 + GAP && a.y1 > b.y0 - GAP;

/** The modes a badge may take, best first. */
export function modesFor(view: HandleView, asked: boolean, nearRank: number): readonly HandleMode[] {
    if (asked || (view.pxPerWorld >= NEAR_PX && nearRank < NEAR_VERBS)) return ['verb', 'icon', 'dot'];
    return view.pxPerWorld >= FAR_PX ? ['icon', 'dot'] : ['dot'];
}

/** Places the badges: asked ones first, then by distance from the stage's centre (the nearest win the room). */
export function fitHandles(spots: readonly HandleSpot[], view: HandleView, blocked: readonly Rect[] = []): PlacedHandle[] {
    const cx = view.width / 2, cy = view.height / 2;
    const order = spots.filter((s) => s.x >= EDGE && s.x <= view.width - EDGE && s.y >= 0 && s.y <= view.height)
        .sort((a, b) => Number(b.asked) - Number(a.asked) || Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy));
    const placed: Rect[] = [...blocked];
    const out: PlacedHandle[] = [];
    let rank = 0;
    for (const s of order) {
        const modes = modesFor(view, s.asked, s.asked ? 0 : rank++);
        const fit = fitOne(s, modes, view, placed);
        if (fit) out.push(fit);
    }
    return out;
}

function fitOne(s: HandleSpot, modes: readonly HandleMode[], view: HandleView, placed: Rect[]): PlacedHandle | null {
    for (const mode of modes) {
        const [w, h] = mode === 'verb' ? [s.verbWidth, VERB_HEIGHT] : SIZE[mode];
        for (const up of STEPS) {
            const y1 = s.y - (s.lift ?? LIFT) - up;
            const r = { x0: s.x - w / 2, x1: s.x + w / 2, y0: y1 - h, y1 };
            if (r.y0 < EDGE || r.x0 < EDGE || r.x1 > view.width - EDGE || placed.some((q) => hit(r, q))) continue;
            placed.push(r);
            return { key: s.key, mode, left: s.x, top: y1 };
        }
    }
    return null;
}

/** Clamps an action bar's centre so the whole bar stays on the stage. */
export function clampBar(x: number, halfWidth: number, width: number, margin = 8): number {
    return Math.min(Math.max(x, margin + halfWidth), Math.max(margin + halfWidth, width - margin - halfWidth));
}
