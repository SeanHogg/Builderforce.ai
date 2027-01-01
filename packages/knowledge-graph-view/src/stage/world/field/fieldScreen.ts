/** Where the field's objects are on the screen: the box round one (its grips stand on it) and the ones a selecting box holds. Pure. */

import { clampTo, type ScreenBox as CoverBox } from '@builderforce/agent-world/stage';
import type { Projector } from '@builderforce/stage3d/kit';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import type { GroundRect } from '../../../viewSpec/worldEditing';
import { DRAWER_STRIP_PX, HUD_PX, RAIL_PX } from '../signs/keepOnStage';
import type { FieldObjects } from './fieldObjects';

const xy = new Float64Array(2);

export interface ScreenBox { left: number; top: number; right: number; bottom: number }
export interface ScreenPoint { x: number; y: number }

/** Do two grips `size` a side cover each other? */
export const gripsMeet = (a: ScreenPoint, b: ScreenPoint, size: number): boolean => Math.abs(a.x - b.x) < size && Math.abs(a.y - b.y) < size;

/** The px box round a ground rectangle's four corners; null when a corner is behind the camera or the box is off the stage. */
export function screenBoxOf(projector: Projector, { x, z, width, depth }: GroundRect): ScreenBox | null {
    const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        if (!projector.project((x + (sx * width) / 2) * U, 0, (z + (sz * depth) / 2) * U, xy)) return null;
        box.left = Math.min(box.left, xy[0]!); box.right = Math.max(box.right, xy[0]!);
        box.top = Math.min(box.top, xy[1]!); box.bottom = Math.max(box.bottom, xy[1]!);
    }
    return box.right < 0 || box.bottom < 0 || box.left > projector.width || box.top > projector.height ? null : box;
}

/** A box is never read smaller than `size` a side, so the grips on its corners do not cover each other when it is far away. */
export function roomForGrips(box: ScreenBox, size: number, handles: number): ScreenBox {
    const cx = (box.left + box.right) / 2, cy = (box.top + box.bottom) / 2;
    const half = Math.max((box.right - box.left) / 2, size), tall = Math.max((box.bottom - box.top) / 2, (size * (handles + 1)) / 2);
    return { left: cx - half, right: cx + half, top: cy - tall, bottom: cy + tall };
}

/**
 * Where the handles of an object resized from every side stand: on the side itself, as the camera turns. A side is (-1..1, -1..1)
 * from the middle; `inset` stands a grip one handle inside it. Far away the sides are held apart, so no two handles overlap.
 * Null for a side behind the camera.
 */
export function sidePointsOf(projector: Projector, { x, z, width, depth }: GroundRect, size: number): (sx: number, sz: number, inset?: boolean) => { x: number; y: number } | null {
    const at = (across: number, down: number) => (projector.project((x + (across * width) / 2) * U, 0, (z + (down * depth) / 2) * U, xy) ? { x: xy[0]!, y: xy[1]! } : null);
    const middle = at(0, 0), right = at(1, 0), near = at(0, 1);
    const reach = (side: typeof middle) => (middle && side ? Math.max(Math.hypot(side.x - middle.x, side.y - middle.y), 1) : size * 2);
    const across = reach(right), down = reach(near), least = size * 2;
    const kx = Math.max(1, least / across), kz = Math.max(1, least / down);
    return (sx, sz, inset = false) => at(sx * (kx - (inset ? size / across : 0)), sz * (kz - (inset ? size / down : 0)));
}

/**
 * Where one object's grips go: whole on the stage (clear of its edges, the HUD row, the zoom rail and the drawer's strip), off what
 * `covers` it and off each other. Grips that all do so already come back as they are. Otherwise each goes, in the order given, to
 * the nearest free spot; null for one that finds none (a stage too short for all), so the first are the ones that stay. Pure.
 */
export function keepGrips(wanted: readonly ScreenPoint[], size: number, { width, height }: Pick<Projector, 'width' | 'height'>, covers: readonly CoverBox[] = []): readonly (ScreenPoint | null)[] {
    const half = size / 2, left = DRAWER_STRIP_PX + half, top = HUD_PX + half;
    const right = Math.max(left, width - RAIL_PX - half), bottom = Math.max(top, height - half);
    const whole = ({ x, y }: ScreenPoint) => x >= left && x <= right && y >= top && y <= bottom
        && !covers.some((c) => x + half > c.x0 && x - half < c.x1 && y + half > c.y0 && y - half < c.y1);
    if (wanted.every((p, i) => whole(p) && !wanted.some((q, j) => j < i && gripsMeet(p, q, size)))) return wanted;
    const taken: ScreenPoint[] = [];
    return wanted.map((point) => {
        const at = { x: clampTo(Math.round(point.x), left, right), y: clampTo(Math.round(point.y), top, bottom) };
        // The nearest free spot has `at`'s own x and y, or stands against something in its way.
        const xs = [at.x, ...taken.flatMap((q) => [q.x - size, q.x + size]), ...covers.flatMap((c) => [Math.floor(c.x0 - half), Math.ceil(c.x1 + half)])];
        const ys = [at.y, ...taken.flatMap((q) => [q.y - size, q.y + size]), ...covers.flatMap((c) => [Math.floor(c.y0 - half), Math.ceil(c.y1 + half)])];
        let spot: ScreenPoint | null = null, nearest = Infinity;
        for (const x of xs) for (const y of ys) {
            const far = Math.hypot(x - at.x, y - at.y), p = { x, y };
            if (far >= nearest || !whole(p) || taken.some((q) => gripsMeet(p, q, size))) continue;
            spot = p;
            nearest = far;
        }
        if (spot) taken.push(spot);
        return spot;
    });
}

/** The objects whose middle is inside a selecting box (px in the stage's box). */
export function objectsInBox(projector: Projector, objects: FieldObjects, box: ScreenBox): string[] {
    const inside: string[] = [];
    for (const [id, { at }] of objects) {
        if (!projector.project(at.x * U, 0, at.z * U, xy)) continue;
        if (xy[0]! >= box.left && xy[0]! <= box.right && xy[1]! >= box.top && xy[1]! <= box.bottom) inside.push(id);
    }
    return inside;
}
