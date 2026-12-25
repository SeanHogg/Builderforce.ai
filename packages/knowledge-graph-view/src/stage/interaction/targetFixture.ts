/**
 * Test fixtures: one interactive target of a kind (a 2×3×2 box at the origin), with any field overridden, and a stage view
 * from a mockup camera distance (`rig.r`).
 */

import { orbitPxPerWorld } from '@builderforce/stage3d/kit';
import { U } from '../../compute/tasks/placement/levelGeometry';
import type { InteractKind, Target } from './affordances';
import type { HandleView } from './handleLayout';

export function target(kind: InteractKind, over: Partial<Target> = {}): Target {
    return { key: `${kind}-1`, kind, name: `The ${kind}`, source: 'tag', ref: `${kind}-1`, slot: -1, min: [0, 0, 0], max: [2, 3, 2], radius: 1.2, ...over };
}

/** The view of a stage `height` px tall whose camera (the mockup's 40° one, M:1525) stands `distance` mockup metres from its target. */
export function viewAt(distance: number, height = 600): HandleView {
    return { width: 800, height, pxPerWorld: orbitPxPerWorld({ distance: distance * U, fov: 40, height }) };
}
