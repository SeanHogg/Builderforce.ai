/** Where the field's objects are on the screen: the box round one (its grips stand on it) and the ones a selecting box holds. Pure. */

import type { Projector } from '@builderforce/stage3d/kit';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import type { GroundRect } from '../../../viewSpec/worldEditing';
import type { FieldObjects } from './fieldObjects';

const xy = new Float64Array(2);

export interface ScreenBox { left: number; top: number; right: number; bottom: number }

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

/** The objects whose middle is inside a selecting box (px in the stage's box). */
export function objectsInBox(projector: Projector, objects: FieldObjects, box: ScreenBox): string[] {
    const inside: string[] = [];
    for (const [id, { at }] of objects) {
        if (!projector.project(at.x * U, 0, at.z * U, xy)) continue;
        if (xy[0]! >= box.left && xy[0]! <= box.right && xy[1]! >= box.top && xy[1]! <= box.bottom) inside.push(id);
    }
    return inside;
}
