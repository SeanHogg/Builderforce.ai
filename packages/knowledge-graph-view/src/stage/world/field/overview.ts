/**
 * Where the camera hangs to show a whole stretch of ground at once: facing north and leaning, as the mockup's view of the whole World,
 * and as far out as that ground needs on this stage. Worked out for the part of the stage an open panel leaves free. Design units. Pure.
 */

import { WORLD_CAMERA, worldFrameBeside } from '@builderforce/agent-world/placement';
import type { GroundRect } from '../../../viewSpec/worldEditing';

/** The mockup's lean over the whole World, from straight down (radians). */
const OVERVIEW_PHI = 0.68;
/** The ground fills this share of the free stage; the rest is its edge, where the controls are. */
const OVERVIEW_FILL = 0.92;
/** A panel over more than this leaves too little beside it to frame anything in (`worldFrameBeside`'s own limit). */
const WIDEST_PANEL = 0.8;

export interface Overview {
    /** What the camera looks at. */
    x: number;
    z: number;
    distance: number;
    /** Degrees: 0 faces north, and a pitch of 90 is straight down. */
    yaw: number;
    pitch: number;
}

export function overviewOf(ground: GroundRect, stage: { width: number; height: number }, panelShare = 0): Overview {
    const share = Math.min(panelShare, WIDEST_PANEL), aspect = stage.width / Math.max(1, stage.height);
    // Half of what the stage shows, seen from one unit away.
    const up = Math.tan((WORLD_CAMERA.fov * Math.PI) / 360) * OVERVIEW_FILL, across = up * aspect * (1 - share);
    const halfDepth = ground.depth / 2;
    // The near edge is the tightest: it has to fit at its own distance, which is this much less than the middle's.
    const nearer = halfDepth * Math.sin(OVERVIEW_PHI);
    const atEdge = Math.max(ground.width / 2 / Math.max(1e-6, across), (halfDepth * Math.cos(OVERVIEW_PHI)) / up);
    const { target: [x, , z] } = worldFrameBeside(ground.x, ground.z, atEdge, 0, share, aspect);
    return { x, z, distance: atEdge + nearer, yaw: 0, pitch: 90 - (OVERVIEW_PHI * 180) / Math.PI };
}
