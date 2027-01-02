/**
 * Where the camera hangs to show a stretch of ground at once: facing north and leaning, as the mockup does it. Over the whole World
 * (`atlas`) it is the mockup's own view, from behind the HQ to the sea in front of the beach; over one session (`enter`) it is the
 * nearer one. Both are worked out for the part of the stage an open panel leaves free. Design units. Pure.
 */

import { WORLD_CAMERA, worldFrameBeside } from '@builderforce/agent-world/placement';
import type { GroundRect } from '../../../viewSpec/worldEditing';
import { boundsOf } from './placedSlots';

/** The mockup's lean over ground, from straight down (radians). */
const OVERVIEW_PHI = 0.68;
/** The ground fills this share of the free stage at most; the rest is its edge, where the controls are. */
const OVERVIEW_FILL = 0.94;
/** A panel over more than this leaves too little beside it to frame anything in (`worldFrameBeside`'s own limit). */
const WIDEST_PANEL = 0.8;
/** The ground of the mockup's whole World: its middle is what the mockup's camera looks at. */
const WHOLE: GroundRect = { x: 2, z: 31, width: 115.4, depth: 92 };
/** How far out the mockup goes: farther on a narrower stage, between these two. */
const ATLAS = { nearest: 108, farthest: 120, perHeight: 150 } as const;
/** How far out it is over a session, by the area's depth, and by its width on a stage as wide as it is high. */
const ENTER = { nearest: 29, perDepth: 2.15, perWidth: 1.85 } as const;

export interface Overview {
    /** What the camera looks at. */
    x: number;
    z: number;
    distance: number;
    /** Degrees: 0 faces north, and a pitch of 90 is straight down. */
    yaw: number;
    pitch: number;
}

/** A stretch of ground and, where it goes round several, what stands in it: its corners may be open sea, which need not be in view. */
export interface WholeGround extends GroundRect { parts?: readonly GroundRect[] }

interface StageSize { width: number; height: number }

/** The view from `distance` with the point in the middle of the free part of the stage. */
function lookingAt(x: number, z: number, distance: number, aspect: number, share: number): Overview {
    const { target } = worldFrameBeside(x, z, distance, 0, share, aspect);
    return { x: target[0], z: target[2], distance, yaw: 0, pitch: 90 - (OVERVIEW_PHI * 180) / Math.PI };
}

/** How far out all of `ground` is in the free part of the stage, with (`x`, `z`) in its middle. */
function fittingDistance(ground: GroundRect, x: number, z: number, aspect: number, share: number): number {
    // Half of what the stage shows, seen from one unit away.
    const up = Math.tan((WORLD_CAMERA.fov * Math.PI) / 360), across = up * aspect;
    const needs = [-0.5, 0.5].flatMap((south) => [-0.5, 0.5].map((east) => {
        const right = ground.x + east * ground.width - x, down = ground.z + south * ground.depth - z;
        // Ground to the south is nearer to the camera and lower on the stage.
        const ahead = -down * Math.sin(OVERVIEW_PHI), low = Math.abs(down) * Math.cos(OVERVIEW_PHI);
        return Math.max(Math.abs(right / across - share * ahead) / (1 - share), low / up) / OVERVIEW_FILL - ahead;
    }));
    return Math.max(...needs);
}

/** The view over the whole World: the mockup's, and from farther out where the ground that is used reaches beyond it. */
export function overviewOf(ground: WholeGround, stage: StageSize, panelShare = 0): Overview {
    const share = Math.min(panelShare, WIDEST_PANEL), aspect = stage.width / Math.max(1, stage.height);
    const { x, z } = boundsOf([WHOLE, ground])!;
    const drawn = Math.min(ATLAS.farthest, Math.max(ATLAS.nearest, ATLAS.perHeight / Math.max(1e-6, aspect * (1 - share))));
    const distance = (ground.parts ?? [ground]).reduce((far, part) => Math.max(far, fittingDistance(part, x, z, aspect, share)), drawn);
    return lookingAt(x, z, distance, aspect, share);
}

/** The view over one session's area, as the mockup enters it. */
export function enteringOf({ x, z, width, depth }: GroundRect, stage: StageSize, panelShare = 0): Overview {
    const share = Math.min(panelShare, WIDEST_PANEL), aspect = stage.width / Math.max(1, stage.height);
    return lookingAt(x, z, Math.max(ENTER.nearest, depth * ENTER.perDepth, (width * ENTER.perWidth) / Math.max(1e-6, aspect * (1 - share))), aspect, share);
}
