/**
 * What the pointer is on in the world (the mockup's hover, M:2849-2852 and M:4553-4563: "hover = a rim outline + a tooltip
 * with the name and the primary verb" for EVERY object, by a ray through its hit box). The stage's own picker covers its
 * marks (buildings, rooms); this covers everything else on the roster — every place object a layer tags (landmarks, kiosks,
 * the HQ room, the board pad, its cards, lots, furniture) and every agent — with ONE rule: the innermost box the ray goes
 * through wins (a figure or a piece inside the HQ room's box, not the room), the nearer one on a tie. Pure.
 */

import { Box3, Vector3, type Ray } from 'three';
import type { Target } from './affordances';

/** A flat box (a card lying on the ground) still has this thickness when boxes are compared (world units). */
const THIN = 1e-3;

const box = new Box3();
const hit = new Vector3();

function volumeOf(t: Target): number {
    return Math.max(THIN, t.max[0] - t.min[0]) * Math.max(THIN, t.max[1] - t.min[1]) * Math.max(THIN, t.max[2] - t.min[2]);
}

/** The roster target (not a stage mark) whose box the ray passes through, innermost first; null when it passes through none. */
export function hoverTargetOn(ray: Ray, targets: readonly Target[]): Target | null {
    let best: Target | null = null, bestVolume = Infinity, bestDistance = Infinity;
    for (const t of targets) {
        if (t.source === 'mark') continue;
        box.min.set(t.min[0], t.min[1], t.min[2]);
        box.max.set(t.max[0], t.max[1], t.max[2]);
        if (!ray.intersectBox(box, hit)) continue;
        const volume = volumeOf(t), distance = hit.distanceTo(ray.origin);
        if (volume < bestVolume || (volume === bestVolume && distance < bestDistance)) {
            best = t; bestVolume = volume; bestDistance = distance;
        }
    }
    return best;
}
