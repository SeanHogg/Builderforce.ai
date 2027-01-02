/**
 * Where a card anchored in the world draws (mockup `keepOnStage`, M:2786-2793): never off an edge, never under the
 * HUD row or the zoom rail, and never on the spot of a sign already placed this frame (the later one drops below).
 * Also the zoom bands every in-world overlay reads, so the signs, the plates and the badges agree on near and far. Pure.
 */

import { WORLD_CAMERA } from '@builderforce/agent-world/placement';
import { clampTo } from '@builderforce/agent-world/stage';
import { orbitDistanceFor } from '@builderforce/stage3d/kit';
import { U } from '../../../compute/tasks/placement/levelGeometry';

/** A sign already placed this frame: its bottom-centre, height and half width (with margin). */
export interface PlacedSign { x: number; y: number; h: number; half: number }

export interface KeepOptions {
    /** The HUD row's height: a sign's top never rises above it, px. */
    hud?: number;
    /** The zoom rail's width on the right, px. */
    rail?: number;
    /** What covers the stage's left edge (the World drawer's collapsed strip, {@link DRAWER_STRIP_PX}), px. Absent ⇒ nothing. */
    left?: number;
    /** The stage's height: a sign that must always show (the site sign) stops at the bottom edge instead of leaving it. */
    bottom?: number;
    /** A sign with others in its way hides instead of dropping below them, where it would name its neighbour. */
    still?: boolean;
    /** The stage's own controls, which even a `still` sign steps below: they name nothing. */
    controls?: readonly PlacedSign[];
    /** A sign whose object is on the stage slides in from the edge it would cross, instead of hiding (a town on a phone). */
    slide?: boolean;
}

/** The HUD row's depth at the stage's top, its gap included. */
export const HUD_PX = 56;
/** The zoom rail's width on the stage's right, its gap included. */
export const RAIL_PX = 60;
const MARGIN = 8;
/**
 * The World drawer's collapsed chevron strip, px: the `.aw-drawer` width in `agentWorldSurface.css`. It overlays the stage's
 * left edge, so a sign clamped to that edge drew under it ("Launch" read "unch", the site sign's card sat beneath the chevron).
 */
export const DRAWER_STRIP_PX = 28;

/**
 * A sign's centre x kept on the visible stage: its `half` width (margin included) clear of the left inset (what overlays the
 * stage's left edge) and of the zoom rail on the right. A stage too narrow for both keeps the left edge. Pure.
 */
export function stageX(x: number, half: number, stageWidth: number, options: Pick<KeepOptions, 'left' | 'rail'> = {}): number {
    const min = (options.left ?? 0) + half;
    return clampTo(x, min, Math.max(min, stageWidth - half - (options.rail ?? RAIL_PX)));
}

/**
 * The first height from `y` down at which a sign covers none already placed. Dropping below one can land it on another, so all are
 * asked again until none is in the way; a sign only ever moves down, so each is dropped below once at most.
 */
function belowOthers(placed: readonly PlacedSign[], x: number, y: number, half: number, h: number): number {
    for (let i = 0; i < placed.length; i += 1) {
        const q = placed[i]!;
        if (Math.abs(q.x - x) < half + q.half && y > q.y - q.h - 6 && y - h < q.y + 6) { y = q.y + h + 8; i = -1; }
    }
    return y;
}

/**
 * Where a sign of `size` anchored at `at` draws (its bottom-centre), or null when the anchor is behind the camera.
 * Pushes the result onto `placed`, so the next sign of the frame keeps clear of it.
 */
export function keepOnStage(at: { x: number; y: number; ok: boolean }, size: { width: number; height: number }, stageWidth: number,
    placed: PlacedSign[], options: KeepOptions = {}): { x: number; y: number } | null {
    if (!at.ok) return null;
    const half = size.width / 2 + MARGIN, h = size.height;
    const x = stageX(at.x, half, stageWidth, options);
    let y = belowOthers(placed, x, Math.max(at.y, h + (options.hud ?? HUD_PX)), half, h);
    if (options.bottom !== undefined) y = Math.min(y, Math.max(h + MARGIN, options.bottom - MARGIN));
    placed.push({ x, y, h, half });
    return { x, y };
}

/**
 * Where a place's plate draws (its bottom-centre), or null when it must hide: the mockup's place captions (`place` and
 * `declutterCaptions`, M:3554, M:2984-2999) stand ON their object's projected point and show only while they are whole inside
 * the free stage — never clamped to an edge, which left "Launch" or "Knowledge" floating at the stage's border with nothing
 * under it. A plate that lands on one already placed this frame drops below it (as `keepOnStage` does), and hides when that
 * takes it off the stage, or at once when it may not move (`still`). One that may `slide` keeps its name whole at the edge while
 * its object is on the stage. Pushes the result onto `placed`. Pure.
 */
export function pinOnStage(at: { x: number; y: number; ok: boolean }, size: { width: number; height: number }, stage: { width: number; height: number },
    placed: PlacedSign[], options: Pick<KeepOptions, 'hud' | 'rail' | 'left' | 'still' | 'slide' | 'controls'> = {}): { x: number; y: number } | null {
    if (!at.ok) return null;
    const half = size.width / 2, h = size.height;
    const left = options.left ?? 0, right = stage.width - (options.rail ?? RAIL_PX), top = options.hud ?? HUD_PX;
    const x = options.slide && at.x > 0 && at.x < stage.width ? stageX(at.x, half, stage.width, options) : at.x;
    if (x - half < left || x + half > right) return null;
    const own = options.controls ? belowOthers(options.controls, x, at.y, half + MARGIN, h) : at.y;
    const y = belowOthers(placed, x, own, half + MARGIN, h);
    if (y - h < top || y > stage.height || (options.still && y !== own)) return null;
    placed.push({ x, y, h, half: half + MARGIN });
    return { x, y };
}

/**
 * The camera's distance from its target in mockup metres (the mockup's `rig.r`; one metre is `U` world units): the one zoom
 * reading the overlays share. The projector's scale at the target is that distance under the world camera's field of view and
 * the stage's height, so this undoes both: the same distance reads the same on a short stage and a tall one.
 */
export const cameraDistance = (view: { pxPerWorld: number; height: number }): number =>
    orbitDistanceFor(view.pxPerWorld, WORLD_CAMERA.fov, view.height) / U;

/** Zoom bands: the mockup's own camera distances (`rig.r`), read against {@link cameraDistance}. */
export const ZOOM_BANDS = {
    /** Past this, plates drop their action line and tag, and the site sign is one line (M:2649, M:3679). */
    far: 80,
    /** A website's sign shows at all within this (M:2786)… */
    lotSign: 95,
    /** …on a phone only when close… */
    lotSignPhone: 36,
    /** …and its files / agents line when closer (M:2772). */
    lotDetail: 48,
    /** A lot's folder (storey) labels show within this (M:2787). */
    storey: 62,
    /** A town's buildings are named within this, nearer than the World opens at… */
    building: 46,
    /** …and on a phone from as far as a whole town is framed there. */
    buildingPhone: 62,
    /** A handle badge is a dot past this, an icon within it (M:3020). */
    handleIcon: 58,
    /** The nearest badges show their verb within this (M:3021). */
    handleVerbs: 40,
} as const;

/** A stage this narrow is a phone: signs wait until you are close, asks are pills. */
export const PHONE_STAGE_PX = 520;
