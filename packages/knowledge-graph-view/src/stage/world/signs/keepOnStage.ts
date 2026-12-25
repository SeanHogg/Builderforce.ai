/**
 * Where a card anchored in the world draws (mockup `keepOnStage`, M:2786-2793): never off an edge, never under the
 * HUD row or the zoom rail, and never on the spot of a sign already placed this frame (the later one drops below).
 * Also the zoom bands every in-world overlay reads, so the signs, the plates and the badges agree on near and far. Pure.
 */

import { clampTo } from '@builderforce/agent-world/stage';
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
}

const HUD_PX = 56;
const RAIL_PX = 60;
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
 * Where a sign of `size` anchored at `at` draws (its bottom-centre), or null when the anchor is behind the camera.
 * Pushes the result onto `placed`, so the next sign of the frame keeps clear of it.
 */
export function keepOnStage(at: { x: number; y: number; ok: boolean }, size: { width: number; height: number }, stageWidth: number,
    placed: PlacedSign[], options: KeepOptions = {}): { x: number; y: number } | null {
    if (!at.ok) return null;
    const half = size.width / 2 + MARGIN, h = size.height;
    const x = stageX(at.x, half, stageWidth, options);
    let y = Math.max(at.y, h + (options.hud ?? HUD_PX));
    for (const q of placed) if (Math.abs(q.x - x) < half + q.half && y > q.y - q.h - 6 && y - h < q.y + 6) y = q.y + h + 8;
    if (options.bottom !== undefined) y = Math.min(y, Math.max(h + MARGIN, options.bottom - MARGIN));
    placed.push({ x, y, h, half });
    return { x, y };
}

/**
 * Where a place's plate draws (its bottom-centre), or null when it must hide: the mockup's place captions (`place` and
 * `declutterCaptions`, M:3554, M:2984-2999) stand ON their object's projected point and show only while they are whole inside
 * the free stage — never clamped to an edge, which left "Launch" or "Knowledge" floating at the stage's border with nothing
 * under it. A plate that lands on one already placed this frame drops below it (as `keepOnStage` does), and hides when that
 * takes it off the stage. Pushes the result onto `placed`. Pure.
 */
export function pinOnStage(at: { x: number; y: number; ok: boolean }, size: { width: number; height: number }, stage: { width: number; height: number },
    placed: PlacedSign[], options: Pick<KeepOptions, 'hud' | 'rail' | 'left'> = {}): { x: number; y: number } | null {
    if (!at.ok) return null;
    const half = size.width / 2, h = size.height, x = at.x;
    const left = options.left ?? 0, right = stage.width - (options.rail ?? RAIL_PX), top = options.hud ?? HUD_PX;
    if (x - half < left || x + half > right) return null;
    let y = at.y;
    for (const q of placed) if (Math.abs(q.x - x) < half + MARGIN + q.half && y > q.y - q.h - 6 && y - h < q.y + 6) y = q.y + h + 8;
    if (y - h < top || y > stage.height) return null;
    placed.push({ x, y, h, half: half + MARGIN });
    return { x, y };
}

/**
 * Screen pixels per mockup metre at the camera's target (one mockup metre is `U` world units): the one zoom reading the
 * overlays share. The mockup's camera distances (`rig.r`) map to these on a typical stage.
 */
export const nearness = (pxPerWorld: number): number => pxPerWorld * U;

/** Zoom bands, in {@link nearness} px. */
export const ZOOM_BANDS = {
    /** Past this far (mockup rig.r > 80) plates drop their action line and tag, and the site sign is one line. */
    far: 14,
    /** A website's sign shows at all (mockup rig.r < 95)… */
    lotSign: 11.5,
    /** …on a phone only when close (rig.r < 36)… */
    lotSignPhone: 31,
    /** …and its files / agents line when closer (rig.r < 48). */
    lotDetail: 23,
    /** A handle badge is an icon from here in, a dot further out (mockup `syncHandles`: rig.r > 58 ⇒ dot, M:3020). */
    handleIcon: 19,
    /** The nearest badges show their verb from here in (rig.r < 40, M:3021). */
    handleVerbs: 28,
} as const;

/** A stage this narrow is a phone: signs wait until you are close, asks are pills. */
export const PHONE_STAGE_PX = 520;
