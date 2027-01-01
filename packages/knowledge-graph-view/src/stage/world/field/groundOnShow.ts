/**
 * Which ground the World's camera shows, worked out before it flies there: for a host that must know whether a view holds anything.
 * The view is the one `WorldCamera.look` gives from the World's opening angle, at the lean that distance rests at. Design units. Pure.
 */

import { WORLD_CAMERA, worldPitchAt } from '@builderforce/agent-world/placement';
import { clampTo } from '@builderforce/agent-world/stage';
import { orbitBasis, orbitDistanceFor } from '@builderforce/stage3d/kit';
import type { GroundRect } from '../../../viewSpec/worldEditing';
import { HUD_PX } from '../signs/keepOnStage';
import type { GroundPoint } from './ribbons';

/** What stands round the middle of the HQ quarter, its room and the first arc of kiosks. */
export const HQ_YARD: GroundRect = { x: 0, z: 0, width: 30, depth: 30 };

interface StageBox { width: number; height: number }

/** The ground under the four corners of the stage, the HUD row left out. The camera never leans up to the sky, so each corner has one. */
export function groundOnShow(view: { x: number; z: number; width: number }, stage: StageBox): GroundPoint[] {
    const { fov, theta, minimum, far } = WORLD_CAMERA;
    const distance = clampTo(orbitDistanceFor(stage.width / view.width, fov, stage.height), minimum, far);
    const eye = [0, 0, 0], up = [0, 0, 0], ahead = [0, 0, 0];
    orbitBasis({ tx: view.x, ty: 0, tz: view.z, yaw: (theta * 180) / Math.PI, pitch: worldPitchAt(distance), distance, fov, ...stage }, eye, up, ahead);
    /** The stage's half height, seen from one unit away. */
    const half = Math.tan((fov * Math.PI) / 360);
    const across = (half * stage.width) / stage.height, top = half * (1 - (2 * HUD_PX) / stage.height);
    return [[-across, top], [across, top], [across, -half], [-across, -half]].map(([right, rise]) => {
        // The camera never rolls, so the stage's right is level: a quarter turn from the way it looks.
        const dx = ahead[0]! + Math.cos(theta) * right! + up[0]! * rise!, dz = ahead[2]! - Math.sin(theta) * right! + up[2]! * rise!;
        const reach = -eye[1]! / (ahead[1]! + up[1]! * rise!);
        return { x: eye[0]! + dx * reach, z: eye[2]! + dz * reach };
    });
}

/** Whether a rectangle and a convex patch of ground share any ground: no line along a side of either keeps them apart. */
export function groundMeets(patch: readonly GroundPoint[], { x, z, width, depth }: GroundRect): boolean {
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => ({ x: x + (sx! * width) / 2, z: z + (sz! * depth) / 2 }));
    const sides = patch.map((from, i) => { const to = patch[(i + 1) % patch.length]!; return { x: to.z - from.z, z: from.x - to.x }; });
    return [{ x: 1, z: 0 }, { x: 0, z: 1 }, ...sides].every((way) => {
        const along = (points: readonly GroundPoint[]) => points.map((p) => p.x * way.x + p.z * way.z);
        const a = along(patch), b = along(corners);
        return Math.min(...a) <= Math.max(...b) && Math.min(...b) <= Math.max(...a);
    });
}
