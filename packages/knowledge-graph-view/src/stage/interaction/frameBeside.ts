/**
 * The mockup's "frame it beside the panel" (M:3255-3259, M:3377): when an object opens in the panel over the world, the camera
 * flies so the object stands in the middle of the part of the stage the panel leaves free, at the mockup's distance. The
 * math is the placement's `worldFrameBeside`; this hands its target and distance to the stage's ONE rig (`dollyTo`).
 * Distances and points are stage units (`U` per world unit); the rig's yaw is the mockup's heading in degrees.
 */

import { WORLD_COMPACT_BREAKPOINT, worldFrameBeside } from '@builderforce/agent-world/placement';
import { now, type RigController } from '@builderforce/stage3d/kit';
import { U } from '../../compute/tasks/placement/levelGeometry';

/** The distance an opened object is framed at (mockup `openObjectMode`: `frameBeside(x, z, 30)`), world units. */
export const FRAME_BESIDE_DISTANCE = 30;

/**
 * The panel's share of the stage's width (0..1): 0 at phone width, where the panel covers the world (mockup `narrowRail`),
 * and 0 for an unmeasured stage.
 */
export function panelShareOf(panelWidth: number, stageWidth: number): number {
    if (!(stageWidth > 0) || stageWidth <= WORLD_COMPACT_BREAKPOINT) return 0;
    return Math.min(1, Math.max(0, panelWidth / stageWidth));
}

/** Flies `rig` so the ground point (`x`, `z`) stands beside a panel taking `share` of a stage of `aspect` (width / height). */
export function frameBeside(rig: Pick<RigController, 'yaw' | 'motionMs' | 'dollyTo'>, x: number, z: number, share: number, aspect: number,
    distance: number = FRAME_BESIDE_DISTANCE * U): void {
    const { target, distance: r } = worldFrameBeside(x, z, distance, (rig.yaw * Math.PI) / 180, share, aspect);
    rig.dollyTo(r, now(), rig.motionMs, target);
}
