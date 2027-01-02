/**
 * What the pointer is on in the world (the mockup's hover, M:2849-2852 and M:4553-4563: "hover = a rim outline + a tooltip
 * with the name and the primary verb" for EVERY object, by a ray through its hit box). The stage's own picker covers its
 * marks (buildings, rooms); this covers everything else on the roster — every place object a layer tags (landmarks, kiosks,
 * the HQ room, the board pad, its cards, lots, furniture) and every agent — with ONE rule: the nearest box the ray goes
 * through wins (M:4517), and a smaller box inside or overlapping it wins over it (a figure or a piece inside the HQ room's
 * box, not the room). A box that only stands behind the nearest one never wins. Pure.
 */

import { Box3, Vector3, type Ray } from 'three';
import type { Target } from './affordances';

/** A flat box (a card lying on the ground) still has this thickness when boxes are compared (world units). */
const THIN = 1e-3;

interface Hit { target: Target; box: Box3; volume: number; distance: number }

/** This runs on every pointer move: a target the ray misses allocates nothing (only a hit keeps a box of its own). */
const scratch = new Box3(), point = new Vector3();

function volumeOf(t: Target): number {
    return Math.max(THIN, t.max[0] - t.min[0]) * Math.max(THIN, t.max[1] - t.min[1]) * Math.max(THIN, t.max[2] - t.min[2]);
}

const nearestOf = (hits: readonly Hit[]): Hit | null =>
    hits.reduce<Hit | null>((best, h) => (!best || h.distance < best.distance || (h.distance === best.distance && h.volume < best.volume) ? h : best), null);

/** The roster target (not a stage mark) under the ray: the nearest, or the nearest smaller one within it; null when it passes through none. */
export function hoverTargetOn(ray: Ray, targets: readonly Target[]): Target | null {
    const hits: Hit[] = [];
    const test = (t: Target, { min, max }: Pick<Target, 'min' | 'max'>): void => {
        scratch.min.set(min[0], min[1], min[2]);
        scratch.max.set(max[0], max[1], max[2]);
        if (ray.intersectBox(scratch, point)) hits.push({ target: t, box: scratch.clone(), volume: volumeOf(t), distance: point.distanceTo(ray.origin) });
    };
    for (const t of targets) {
        if (t.source === 'mark') continue;
        // A target of several boxes is under the ray in any of them, and is as large as all of them together.
        if (t.boxes) for (const own of t.boxes) test(t, own); else test(t, t);
    }
    let best = nearestOf(hits);
    // Step inward: each step is to a strictly smaller box, so it ends.
    for (let inner = best; inner; inner = nearestOf(hits.filter((h) => h.volume < best!.volume && h.box.intersectsBox(best!.box)))) best = inner;
    return best?.target ?? null;
}
