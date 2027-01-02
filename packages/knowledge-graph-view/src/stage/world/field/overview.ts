/**
 * Where the camera hangs to show a stretch of ground at once: facing north and leaning, as the mockup does it. Over the whole World
 * (`atlas`) it is the mockup's own view, from behind the HQ to the sea in front of the beach, and where what stands does not fit that,
 * the nearest one that holds all of it; over one session (`enter`) it is the nearer one. Both are worked out for the part of the stage
 * an open panel leaves free. Design units. Pure.
 */

import { WORLD_CAMERA, worldFrameBeside } from '@builderforce/agent-world/placement';
import type { GroundRect } from '../../../viewSpec/worldEditing';

/** The mockup's lean over ground, from straight down (radians). */
const OVERVIEW_PHI = 0.68;
/** A panel over more than this leaves too little beside it to frame anything in (`worldFrameBeside`'s own limit). */
const WIDEST_PANEL = 0.8;
/** What the mockup's camera looks at over its whole World. */
const ATLAS_AT = { x: 2, z: 31 } as const;
/** How far out the mockup goes: farther on a narrower stage, between these two. */
const ATLAS = { nearest: 108, farthest: 120, perHeight: 150 } as const;
/**
 * The part of the stage what stands may fill, -1..1 from its middle: to the sides of what is free, with room for the edge controls;
 * upward and downward as in the mockup, which keeps the hills behind the HQ above and the sea in the bottom fifth.
 */
const FRAME = { side: 0.94, top: 0.72, bottom: -0.64 } as const;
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

const viewAt = (x: number, z: number, distance: number): Overview => ({ x, z, distance, yaw: 0, pitch: 90 - (OVERVIEW_PHI * 180) / Math.PI });

/** The view from `distance` with the point in the middle of the free part of the stage. */
function lookingAt(x: number, z: number, distance: number, aspect: number, share: number): Overview {
    const { target } = worldFrameBeside(x, z, distance, 0, share, aspect);
    return viewAt(target[0], target[2], distance);
}

/** Half of what the stage shows from its middle upward, seen from one unit away. */
const UP = Math.tan((WORLD_CAMERA.fov * Math.PI) / 360);

interface Seen { left: number; right: number; bottom: number; top: number }

/** What of the stage these stretches of ground take up from `view`, -1..1 each way. */
function seenOf(parts: readonly GroundRect[], { x, z, distance }: Overview, aspect: number): Seen {
    const seen: Seen = { left: Infinity, right: -Infinity, bottom: Infinity, top: -Infinity };
    for (const part of parts) for (const south of [-0.5, 0.5]) for (const east of [-0.5, 0.5]) {
        const right = part.x + east * part.width - x, down = part.z + south * part.depth - z;
        // Ground to the south is nearer to the camera and lower on the stage. What is level with the camera fills all of it.
        const half = Math.max(1e-3, distance - down * Math.sin(OVERVIEW_PHI)) * UP;
        const across = right / (half * aspect), up = (-down * Math.cos(OVERVIEW_PHI)) / half;
        seen.left = Math.min(seen.left, across); seen.right = Math.max(seen.right, across);
        seen.bottom = Math.min(seen.bottom, up); seen.top = Math.max(seen.top, up);
    }
    return seen;
}

/** Each step leaves a fraction of the error of the one before; this many leave none that shows. */
const SETTLING = 16;
const HALVINGS = 30;

/** The view from `distance` with all of these in the middle of the frame, whatever the perspective makes of their sides. */
function centredOn(parts: readonly GroundRect[], from: Overview, distance: number, aspect: number, share: number): Overview {
    const view = { ...from, distance }, middle = (FRAME.top + FRAME.bottom) / 2;
    for (let i = 0; i < SETTLING; i += 1) {
        const { left, right, bottom, top } = seenOf(parts, view, aspect);
        view.x += ((left + right) / 2 - share) * distance * UP * aspect;
        view.z += ((middle - (bottom + top) / 2) * distance * UP) / Math.cos(OVERVIEW_PHI);
    }
    return view;
}

/** The view over the whole World: the mockup's while it holds all that stands, else the nearest that does, with it in the middle. */
export function overviewOf(ground: WholeGround, stage: StageSize, panelShare = 0): Overview {
    const share = Math.min(panelShare, WIDEST_PANEL), aspect = stage.width / Math.max(1, stage.height), parts = ground.parts ?? [ground];
    const holds = (view: Overview): boolean => {
        const { left, right, bottom, top } = seenOf(parts, view, aspect), side = FRAME.side * (1 - share);
        return left >= share - side && right <= share + side && bottom >= FRAME.bottom && top <= FRAME.top;
    };
    const drawn = Math.min(ATLAS.farthest, Math.max(ATLAS.nearest, ATLAS.perHeight / Math.max(1e-6, aspect * (1 - share))));
    const atlas = lookingAt(ATLAS_AT.x, ATLAS_AT.z, drawn, aspect, share);
    if (holds(atlas)) return atlas;
    const middle = lookingAt(ground.x, ground.z, drawn, aspect, share), from = (distance: number) => centredOn(parts, middle, distance, aspect, share);
    let near: number = drawn, far: number = drawn;
    while (!holds(from(far)) && far < drawn * 1024) { near = far; far *= 2; }
    for (let i = 0; i < HALVINGS && far > near; i += 1) {
        const between = (near + far) / 2;
        if (holds(from(between))) far = between; else near = between;
    }
    return from(far);
}

/** The view over one session's area, as the mockup enters it. */
export function enteringOf({ x, z, width, depth }: GroundRect, stage: StageSize, panelShare = 0): Overview {
    const share = Math.min(panelShare, WIDEST_PANEL), aspect = stage.width / Math.max(1, stage.height);
    return lookingAt(x, z, Math.max(ENTER.nearest, depth * ENTER.perDepth, (width * ENTER.perWidth) / Math.max(1e-6, aspect * (1 - share))), aspect, share);
}

/** So many times the ground that entering shows is no view of the one session any more, wherever its middle is. */
const PAST_ENTERING = 2;

/**
 * Whether a view `width` across is of the World rather than of this session: far wider than entering it shows, or wider than that with
 * its middle outside the area.
 */
export function looksPastSession(view: { x: number; z: number; width: number }, area: GroundRect, stage: StageSize): boolean {
    const entered = 2 * enteringOf(area, stage).distance * UP * (stage.width / Math.max(1, stage.height));
    const inside = Math.abs(view.x - area.x) * 2 <= area.width && Math.abs(view.z - area.z) * 2 <= area.depth;
    return view.width > entered * (inside ? PAST_ENTERING : 1);
}
