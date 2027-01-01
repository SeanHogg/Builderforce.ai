/**
 * Where each handle badge goes this frame (the mockup's `fitHandle`, M:3009-3043): a dot far away, an icon in the middle
 * distance, icon + verb near (and always for what is hovered, focused or picked). A badge that would cover another moves
 * up, then shrinks, then hides; one off the stage hides. Pure: the DOM writes what this returns.
 */

import { cameraDistance, HUD_PX, RAIL_PX, ZOOM_BANDS } from '../world/signs/keepOnStage';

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
    /** Screen px per world unit (the projector's): with the height, how near the camera is (`cameraDistance`). */
    pxPerWorld: number;
}

interface Rect { x0: number; x1: number; y0: number; y1: number }

const SIZE: Readonly<Record<Exclude<HandleMode, 'verb'>, readonly [number, number]>> = { icon: [26, 24], dot: [12, 12] };
const VERB_HEIGHT = 24;
/** Badges sit this far above the object's top, and try these extra steps up before they shrink. */
const LIFT = 10, STEPS = [0, 26, 52] as const;
const EDGE = 4, GAP = 2;
/** A one-row plate's height (`.aw-place-plate`): what a badge clears until its plate has been measured. */
const ONE_ROW_PLATE_PX = 25;
const PLATE_GAP_PX = 5;
/** How far up a place's badge stands from its plate's anchor (the plate's bottom): clear of the plate's measured height. */
export const plateClearance = (plateHeight: number = ONE_ROW_PLATE_PX): number => plateHeight + PLATE_GAP_PX;
/** This many of the nearest badges show their verb once the camera is close (M:3021). */
const NEAR_VERBS = 3;

const hit = (a: Rect, b: Rect) => a.x0 < b.x1 + GAP && a.x1 > b.x0 - GAP && a.y0 < b.y1 + GAP && a.y1 > b.y0 - GAP;

/** The modes a badge may take, best first, by the camera's distance alone (M:3020-3021), whatever the stage's height. */
export function modesFor(view: HandleView, asked: boolean, nearRank: number): readonly HandleMode[] {
    const distance = cameraDistance(view);
    if (asked || (distance < ZOOM_BANDS.handleVerbs && nearRank < NEAR_VERBS)) return ['verb', 'icon', 'dot'];
    return distance > ZOOM_BANDS.handleIcon ? ['dot'] : ['icon', 'dot'];
}

/**
 * What the selected object's grips (centres of squares `size` a side) keep from the badges of everything else. A badge's button is as
 * large as a grip however small it is drawn, so the squares grow by what the smallest drawing (a dot) leaves out; it stands on its
 * point, so that is at the sides and upwards.
 */
export function gripRects(grips: readonly Point[], size: number): Rect[] {
    const half = size / 2, unseen = Math.max(0, size - SIZE.dot[0]);
    return grips.map(({ x, y }) => ({ x0: x - half - unseen / 2, x1: x + half + unseen / 2, y0: y - half, y1: y + half + unseen }));
}

/**
 * Places the badges, none on a `blocked` spot: asked ones first, then by distance from the stage's centre (the nearest win the room).
 * `side` is the least side of a badge's button, which is larger than its drawing: near a side of the stage it moves in, so all of it is there.
 * A finger's buttons (over `MOUSE_SIDE`) also keep clear of each other; a mouse's keep only their drawings clear.
 */
export function fitHandles(spots: readonly HandleSpot[], view: HandleView, blocked: readonly Rect[] = [], side = 0): PlacedHandle[] {
    const cx = view.width / 2, cy = view.height / 2;
    const order = spots.filter((s) => s.x >= EDGE && s.x <= view.width - EDGE && s.y >= 0 && s.y <= view.height)
        .sort((a, b) => Number(b.asked) - Number(a.asked) || Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy));
    const placed: Rect[] = [];
    const out: PlacedHandle[] = [];
    let rank = 0;
    for (const s of order) {
        const modes = modesFor(view, s.asked, s.asked ? 0 : rank++);
        const fit = fitOne(s, modes, view, blocked, placed, side);
        if (fit) out.push(fit);
    }
    return out;
}

/** A badge's button for a mouse (`--bf-ctl-size`, px). */
const MOUSE_SIDE = 32;

/** One badge: its drawing clear of the `blocked` spots (which already allow for the button), its button or drawing clear of the `placed` ones. */
function fitOne(s: HandleSpot, modes: readonly HandleMode[], view: HandleView, blocked: readonly Rect[], placed: Rect[], side: number): PlacedHandle | null {
    const reach = side > MOUSE_SIDE ? side : 0;
    for (const mode of modes) {
        const [w, h] = mode === 'verb' ? [s.verbWidth, VERB_HEIGHT] : SIZE[mode];
        // Drawn on the point itself it would reach over the stage's side: only a smaller drawing may still fit.
        if (s.x - w / 2 < EDGE || s.x + w / 2 > view.width - EDGE) continue;
        const x = Math.min(Math.max(s.x, side / 2), Math.max(side / 2, view.width - side / 2));
        for (const up of STEPS) {
            const y1 = s.y - (s.lift ?? LIFT) - up;
            const r = { x0: x - w / 2, x1: x + w / 2, y0: y1 - h, y1 };
            if (r.y0 < EDGE || blocked.some((q) => hit(r, q))) continue;
            const half = Math.max(w, reach) / 2, button = { x0: x - half, x1: x + half, y0: y1 - Math.max(h, reach), y1 };
            if (placed.some((q) => hit(button, q))) continue;
            placed.push(button);
            return { key: s.key, mode, left: x, top: y1 };
        }
    }
    return null;
}

const BAR_MARGIN = 8;
/** The width an action bar never has: the zoom rail's and its own margins. `.aw-actbar` reads it as `--aw-bar-spare`. */
export const BAR_SPARE_PX = RAIL_PX + 2 * BAR_MARGIN;

/** Clamps an action bar's centre so the whole bar stays on the stage, right of what covers its `left`. */
export function clampBar(x: number, halfWidth: number, width: number, margin = BAR_MARGIN, left = 0): number {
    const first = left + margin + halfWidth;
    return Math.min(Math.max(x, first), Math.max(first, width - margin - halfWidth));
}

/** The part of the stage nothing covers (px). */
export interface FreeStage { left: number; top: number; right: number; bottom: number }

interface Point { x: number; y: number }

/** The free stage for a bar `width` wide round `x`: under the HUD row and what else stands over it there, and over what covers the foot. */
export function freeStageAt(x: number, width: number, stage: { width: number; height: number; left: number }, covers: readonly Rect[]): FreeStage {
    const right = stage.width - RAIL_PX, middle = clampBar(x, width / 2, right, BAR_MARGIN, stage.left);
    let top = HUD_PX, bottom = stage.height;
    for (const c of covers) {
        if (c.x1 <= middle - width / 2 || c.x0 >= middle + width / 2) continue;
        if (c.y0 + c.y1 < stage.height) top = Math.max(top, c.y1); else bottom = Math.min(bottom, c.y0);
    }
    return { left: stage.left, top, right, bottom };
}

/** The bar stays this far from a grip, and from the top and bottom of the free stage. */
const BAR_GAP = 6;

/**
 * Where an action bar goes (its centre, and its bottom edge): at `at`, over the object's top, unless it would cover a grip of the
 * object. Then over all the grips, under them all, or between them, whichever first fits the free stage and covers none. Where
 * nothing does, the place that covers the fewest. `grips` are centres of squares `size` a side.
 */
export function placeBar(at: Point, bar: { width: number; height: number }, free: FreeStage, grips: readonly Point[], size: number): { left: number; bottom: number } {
    const left = clampBar(at.x, bar.width / 2, free.right, BAR_MARGIN, free.left);
    const highest = free.top + bar.height + BAR_GAP, lowest = Math.max(highest, free.bottom - BAR_GAP);
    const keep = (bottom: number) => Math.min(Math.max(bottom, highest), lowest);
    const half = size / 2;
    // Only a grip the bar reaches across to can be covered, whatever height the bar takes.
    const near = grips.filter((g) => Math.abs(g.x - left) < bar.width / 2 + half);
    const covers = (bottom: number) => near.reduce((n, g) => n + Number(g.y + half > bottom - bar.height && g.y - half < bottom), 0);
    const first = keep(at.y);
    if (!covers(first)) return { left, bottom: first };
    const over = near.map((g) => g.y - half - BAR_GAP), under = near.map((g) => g.y + half + BAR_GAP + bar.height);
    const between = [...over, ...under].sort((a, b) => Math.abs(a - at.y) - Math.abs(b - at.y));
    let best = first, fewest = covers(first);
    for (const wanted of [Math.min(...over), Math.max(...under), ...between]) {
        const bottom = keep(wanted), covered = covers(bottom);
        if (covered >= fewest) continue;
        best = bottom;
        fewest = covered;
        if (!covered) break;
    }
    return { left, bottom: best };
}
