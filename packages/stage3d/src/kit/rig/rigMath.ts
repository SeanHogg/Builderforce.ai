/**
 * The camera rig's constants and pure helpers (`rig.ts` holds the state): the zoom and dolly limits, the orbit's degrees
 * per pixel, the interpolation helpers and the flight ease, the camera model (zoom drives tilt), the follow step, and the
 * {@link Projector} a rig view hands the stage bus (the no-canvas path).
 */

import type { Projector } from '../pick';
import { fittedOrbitDistance, groundScreenMatrix, orbitPxPerWorld, projectGround, projectOrbit, type GroundView, type OrbitPose } from '../projection';
import type { OrbitView } from '../types';
import type { OrbitState } from './rigPose';
import type { GroundExtent } from './rigState';

export const MIN_ZOOM_FACTOR = 0.2;
/** Deep: the semantic zoom (B1a rule 9) nests each band inside its parent mark, down to a method's code. */
export const MAX_ZOOM_FACTOR = 4096;
/** The ortho camera's distance from its target: far enough that a tilted, tall placement stays inside near/far. */
export const CAMERA_DISTANCE = 4000;
/** The fov a cross-projection tween uses when neither end names one. */
export const DEFAULT_FOV = 35;
/** Degrees of orbit per CSS px of drag, and per arrow-key press. */
export const ORBIT_DEG_PER_PX = 0.3;
export const ORBIT_KEY_DEG = 5;
/** An orbit pitched straight down (the Flat view of a 3D placement). */
export const FLAT_PITCH = 90;
/** Dolly limits relative to the home distance. */
export const DOLLY_MIN = 0.1, DOLLY_MAX = 6;
/** Walk mode's default camera distance (world units): about nine storeys back; a host with its own unit passes its own. */
export const WALK_DISTANCE = 360;
/** Walk mode's pitch: the mockup's third-person camera (polar angle 1.1 rad from straight down), about 27° above the ground. */
export const WALK_PITCH = 90 - (1.1 * 180) / Math.PI;
/** The wheel's zoom per px of travel (`exp(-deltaY × rate)`); a {@link CameraModel} may name its own. */
export const WHEEL_ZOOM = 0.0015;
/** The mockup's camera smoothing: each frame closes `1 − 0.0015^dt` of the gap (dt in s), about 95% in half a second. */
export const FLY_DECAY = 0.0015;
/** A follow is settled once every gap is under this share of the camera distance. */
export const FOLLOW_EPSILON = 1e-4;

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Shortest-way yaw interpolation (degrees). */
export const lerpAngle = (a: number, b: number, t: number): number => a + ((((b - a) % 360) + 540) % 360 - 180) * t;
export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** The share of the gap one frame of `dt` seconds closes (the mockup's `1 − 0.0015^dt`); 0 for no time, 1 never quite. */
export const approach = (dt: number): number => 1 - Math.pow(FLY_DECAY, Math.max(0, dt));

/**
 * The mockup's approach as a flight's ease over `seconds`: fast off the mark, settling into place (ease-out exponential),
 * normalised so it is exactly 0 at `x` 0 and exactly 1 at `x` 1. Monotonic.
 */
export function flyEase(x: number, seconds: number): number {
    const c = clamp(x, 0, 1), s = Math.max(1e-3, seconds);
    return (1 - Math.pow(FLY_DECAY, c * s)) / (1 - Math.pow(FLY_DECAY, s));
}

/** An orbit's extrude at `pitch`: full at the resting pitch, collapsing toward `flatDepth` at Flat; undefined = always full. */
export function orbitDepthAt(pitch: number, resting: number, flatDepth: number | undefined): number {
    if (flatDepth === undefined) return 1;
    return lerp(1, flatDepth, clamp((pitch - resting) / Math.max(1, FLAT_PITCH - resting), 0, 1));
}

/**
 * The orbit between `a` and `b` at eased `t`: linear target, pitch and fov, shortest-way yaw, geometric distance. Written
 * into `out` when given (a running flight reuses one object per frame instead of allocating one); `out` is never `a` or `b`.
 */
export function blendOrbit(a: OrbitState, b: OrbitState, t: number, out: OrbitState = { ...a }): OrbitState {
    out.tx = lerp(a.tx, b.tx, t); out.ty = lerp(a.ty, b.ty, t); out.tz = lerp(a.tz, b.tz, t); out.yaw = lerpAngle(a.yaw, b.yaw, t);
    out.pitch = lerp(a.pitch, b.pitch, t); out.distance = a.distance * Math.pow(b.distance / a.distance, t); out.fov = lerp(a.fov, b.fov, t);
    return out;
}

/**
 * A placement's camera behaviour (the Agent World's, `worldCameraModel` in `@builderforce/agent-world`): zoom drives the
 * tilt — the pitch the camera rests at follows its distance (far = a flat map, near = 3D) — and a drag leans off it.
 * Distances are world units, angles degrees (pitch 90 = straight down).
 */
export interface CameraModel {
    /** The dolly limits. */
    distance: readonly [number, number];
    /** The pitch limits, after the lean. */
    pitch: readonly [number, number];
    /** How far a drag may lean the pitch off {@link pitchAt}, below and above. */
    lean: readonly [number, number];
    /** The resting pitch at a distance. */
    pitchAt(distance: number): number;
    /** The marks' extrude multiplier at a pitch (heights sink as the view goes flat); absent = the placement's `flatDepth`. */
    extrudeAt?(pitch: number): number;
    /** Flat flies out to `flat` (top-down by `pitchAt`); 3D flies back in to `solid`. */
    flat: number;
    solid: number;
    /** Degrees of turn and of lean per CSS px of drag. */
    turnDegPerPx: number;
    leanDegPerPx: number;
    /** The wheel's zoom rate (see {@link WHEEL_ZOOM}). */
    wheelRate: number;
}

/** The model's pitch at `distance` with a drag's `lean`, inside the model's limits. */
export function coupledPitch(m: CameraModel, distance: number, lean: number): number {
    return clamp(m.pitchAt(clamp(distance, m.distance[0], m.distance[1])) + lean, m.pitch[0], m.pitch[1]);
}

/** What holds an orbit: a room's own distances, or the camera model, whose limits go before them. */
export interface OrbitHold { bounds: readonly [number, number] | undefined; model: CameraModel | null }

/** How near and far an orbit may fly, whose home is `home` away. */
export const flightRange = (home: number, { bounds, model }: OrbitHold): readonly [number, number] => model?.distance ?? bounds ?? [home / MAX_ZOOM_FACTOR, home * DOLLY_MAX];

/** An orbit placement's home in a box of this size: fitted, inside its limits. `resting`: its pitch in 3D; `flat`: the Flat view is on. */
export function orbitHomeOf(
    target: readonly [number, number, number], view: OrbitView, width: number, height: number, { bounds, model, resting, flat }: OrbitHold & { resting: number; flat: boolean },
): OrbitState {
    const fitted = fittedOrbitDistance(view, width, height), limits = model?.distance ?? bounds;
    // A camera model's Flat is a distance (far = top-down), not a pitch: the pitch follows the distance.
    const distance = model && flat ? model.flat : limits ? clamp(fitted, ...limits) : fitted;
    const pitch = model ? coupledPitch(model, distance, 0) : flat ? FLAT_PITCH : resting;
    return { tx: target[0], ty: target[1], tz: target[2], yaw: view.yaw, pitch, distance, fov: view.fov };
}

/**
 * The orbit carried along the ground by (`dx`, `dy`) world units of the screen: its target slides along the camera's horizontal right and
 * forward, no farther than `reach` from its home, or to where the content ends when that is beyond.
 */
export function groundPanned(o: OrbitState, dx: number, dy: number, home: Pick<OrbitState, 'tx' | 'tz'>, reach: number, content: GroundExtent | null): OrbitState {
    const yaw = (o.yaw * Math.PI) / 180, c = Math.cos(yaw), s = Math.sin(yaw);
    return {
        ...o,
        tx: clamp(o.tx - (dx * c + dy * s), Math.min(home.tx - reach, content?.minX ?? Infinity), Math.max(home.tx + reach, content?.maxX ?? -Infinity)),
        tz: clamp(o.tz + (dx * s - dy * c), Math.min(home.tz - reach, content?.minZ ?? Infinity), Math.max(home.tz + reach, content?.maxZ ?? -Infinity)),
    };
}

/** What the camera follows: a world point, and a heading (degrees) when the camera should also turn to stay behind it. */
export interface FollowPose { x: number; y: number; z: number; heading?: number }
/** A follow may also hold the camera at a distance and a pitch (the third-person walk); absent = the person's own. */
export interface FollowOptions { distance?: number; pitch?: number }

/** One frame of following: the orbit closes `k` (0..1) of each gap to the pose — target, and heading / distance / pitch when asked. */
export function followStep(o: OrbitState, pose: FollowPose, opts: FollowOptions, k: number): OrbitState {
    return {
        ...o, tx: lerp(o.tx, pose.x, k), ty: lerp(o.ty, pose.y, k), tz: lerp(o.tz, pose.z, k),
        yaw: pose.heading === undefined ? o.yaw : lerpAngle(o.yaw, pose.heading, k),
        distance: opts.distance === undefined ? o.distance : lerp(o.distance, opts.distance, k),
        pitch: opts.pitch === undefined ? o.pitch : lerp(o.pitch, opts.pitch, k),
    };
}

/** True once the orbit sits on the pose (every followed gap under {@link FOLLOW_EPSILON} of the distance). */
export function followSettled(o: OrbitState, pose: FollowPose, opts: FollowOptions): boolean {
    const eps = FOLLOW_EPSILON * Math.max(1, o.distance);
    const yawGap = pose.heading === undefined ? 0 : Math.abs(lerpAngle(o.yaw, pose.heading, 1) - o.yaw);
    return Math.abs(o.tx - pose.x) <= eps && Math.abs(o.ty - pose.y) <= eps && Math.abs(o.tz - pose.z) <= eps && yawGap <= 1e-3
        && (opts.distance === undefined || Math.abs(o.distance - opts.distance) <= eps)
        && (opts.pitch === undefined || Math.abs(o.pitch - opts.pitch) <= 1e-3);
}

/** A snapshot of an orbit pose as a {@link Projector} (its own copy: later rig moves do not change it). */
export function orbitProjector(pose: Readonly<OrbitPose>): Projector {
    const o: OrbitPose = { ...pose };
    return {
        width: o.width, height: o.height, pxPerWorld: orbitPxPerWorld(o),
        key: `orbit|${o.tx}|${o.ty}|${o.tz}|${o.yaw}|${o.pitch}|${o.distance}|${o.fov}|${o.width}|${o.height}`,
        project(x, y, z, out) { return projectOrbit(o, x, y, z, out as unknown as { 0: number; 1: number }); },
    };
}

/** A snapshot of a ground view as a {@link Projector}, with its screen matrix (the pick grid's inlined loop). */
export function groundProjector(view: Readonly<GroundView>): Projector {
    const g: GroundView = { ...view };
    return {
        width: g.width, height: g.height, pxPerWorld: g.zoom, key: `rig|${g.zoom}|${g.cx}|${g.cz}|${g.tilt}|${g.width}|${g.height}`,
        screen: groundScreenMatrix(g),
        project(x, y, z, out) { projectGround(g, x, y, z, out as unknown as { 0: number; 1: number }); return true; },
    };
}
