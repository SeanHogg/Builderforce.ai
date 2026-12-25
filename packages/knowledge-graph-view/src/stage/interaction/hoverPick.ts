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

const point = new Vector3();

function volumeOf(t: Target): number {
    return Math.max(THIN, t.max[0] - t.min[0]) * Math.max(THIN, t.max[1] - t.min[1]) * Math.max(THIN, t.max[2] - t.min[2]);
}

const nearestOf = (hits: readonly Hit[]): Hit | null =>
    hits.reduce<Hit | null>((best, h) => (!best || h.distance < best.distance || (h.distance === best.distance && h.volume < best.volume) ? h : best), null);

/** The roster target (not a stage mark) under the ray: the nearest, or the nearest smaller one within it; null when it passes through none. */
export function hoverTargetOn(ray: Ray, targets: readonly Target[]): Target | null {
    const hits: Hit[] = [];
    for (const t of targets) {
        if (t.source === 'mark') continue;
        const box = new Box3(new Vector3(...t.min), new Vector3(...t.max));
        if (ray.intersectBox(box, point)) hits.push({ target: t, box, volume: volumeOf(t), distance: point.distanceTo(ray.origin) });
    }
    let best = nearestOf(hits);
    // Step inward: each step is to a strictly smaller box, so it ends.
    for (let inner = best; inner; inner = nearestOf(hits.filter((h) => h.volume < best!.volume && h.box.intersectsBox(best!.box)))) best = inner;
    return best?.target ?? null;
}
