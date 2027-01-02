/**
 * The stage's ONE light rig (the design prototype's, M:1538-1541): a hemisphere light plus one directional sun. The world
 * level mounts them as real three.js lights (`world/WorldLighting.tsx`, theme intensities from `worldPalette`); every
 * custom-shader surface (marks, floor plates, halls) includes the same rig as GLSL — so a wall, a cap, a plate and a lit
 * landmark can never disagree about where the light is.
 * Lambert only: `stageLight(n)` is the share of the surface colour that reaches the eye for a world normal `n`. A cap
 * (normal up) takes ~1; the walls fall off by how far they face from the sun, so walls read darker than caps.
 *
 * The fog chunks put the custom shaders under the scene's `Fog` (M:1714): they bypass three's fog chunk, so a material
 * opts in with `fog: true` plus {@link fogUniforms}, and three defines `USE_FOG` only while the scene has fog (the world).
 */

import { UniformsLib, UniformsUtils, type IUniform } from 'three';

/** Where the sun sits relative to the plaza centre, in mockup units (the design's `sun.position.set(22, 40, 18)`). */
export const SUN_POSITION: readonly [number, number, number] = [22, 40, 18];

/** The sun's direction (also where contact shadows fall away from): the same point as the real light. */
export const SUN_DIR: readonly [number, number, number] = SUN_POSITION;

/** The sun's shadow (M:1540): one 2048² map, an orthographic frustum ±45 round the plaza, 1…120 deep (mockup units). */
export const SUN_SHADOW = { mapSize: 2048, extent: 45, near: 1, far: 120, bias: -0.0005, normalBias: 0.02 } as const;

/**
 * The world fog (M:1714, M:2830), mockup units measured from the camera: clear at `near`, solid at `far`; while the site
 * loads it closes in to `loadingNear` / `loadingFar` and lifts as it settles. The band stays where it is at every height the design's
 * camera has, so from over the whole World the far woods and the open sea are in it; a narrow stage looks from farther out than
 * `farthest`, and there it moves along. `reference` is the distance the World rests at.
 */
export const STAGE_FOG = { near: 90, far: 220, loadingNear: 24, loadingFar: 84, reference: 52, farthest: 120 } as const;

const len = Math.hypot(...SUN_DIR);
const [sx, sy, sz] = SUN_DIR.map((v) => (v / len).toFixed(4));

export const LIGHT_GLSL = /* glsl */ `
const vec3 SUN = vec3(${sx}, ${sy}, ${sz});
float stageLight(vec3 n) {
    float hemi = mix(0.44, 0.64, n.y * 0.5 + 0.5);
    return hemi + 0.55 * max(dot(n, SUN), 0.0);
}`;

/** Vertex side: call `stageFogDepth(modelViewPosition)` once the view-space position is known. */
export const FOG_VERTEX_GLSL = /* glsl */ `
#ifdef USE_FOG
out float vFogDepth;
#endif
void stageFogDepth(vec4 mv) {
#ifdef USE_FOG
    vFogDepth = -mv.z;
#endif
}`;

/**
 * Fragment side: `stageFog(colour)` blends toward the fog colour by depth (linear fog, three's own `Fog` uniforms). These
 * shaders write their sRGB palette as-is, while three uploads `fogColor` in the linear working space: it is encoded back
 * to sRGB here, so the fog matches the `--stage-fog` token exactly.
 */
export const FOG_FRAGMENT_GLSL = /* glsl */ `
#ifdef USE_FOG
uniform vec3 fogColor; uniform float fogNear; uniform float fogFar;
in float vFogDepth;
#endif
vec3 stageFog(vec3 c) {
#ifdef USE_FOG
    vec3 fogSrgb = mix(fogColor * 12.92, 1.055 * pow(fogColor, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, fogColor));
    return mix(c, fogSrgb, smoothstep(fogNear, fogFar, vFogDepth));
#else
    return c;
#endif
}`;

export interface FogUniforms {
    fogDensity: IUniform<number>;
    fogNear: IUniform<number>;
    fogFar: IUniform<number>;
    fogColor: IUniform;
}

/** A fresh copy of three's fog uniforms (never the shared `UniformsLib` objects): three refreshes them from `scene.fog`. */
export function fogUniforms(): FogUniforms {
    return UniformsUtils.clone(UniformsLib.fog) as unknown as FogUniforms;
}

/**
 * The fog band for a camera `cameraDistance` from its target (world units, `unit` world units per mockup unit), `lift`
 * 0 (loading: closed in) … 1 (settled: the design's 90 / 220).
 */
export function fogRange(lift: number, cameraDistance: number, unit: number): { near: number; far: number } {
    const t = Math.min(1, Math.max(0, lift)), beyond = Math.max(0, cameraDistance - STAGE_FOG.farthest * unit);
    const past = (value: number) => value * unit + beyond;
    const near = past(STAGE_FOG.loadingNear + (STAGE_FOG.near - STAGE_FOG.loadingNear) * t);
    const far = past(STAGE_FOG.loadingFar + (STAGE_FOG.far - STAGE_FOG.loadingFar) * t);
    return { near, far: Math.max(far, near + unit) };
}

/** One frame of the fog lift (the design's `ease = min(1, dt × 2)`); reduced motion lands at once. */
export function stepFogLift(lift: number, dtSeconds: number, reducedMotion: boolean): number {
    if (reducedMotion) return 1;
    const next = lift + (1 - lift) * Math.min(1, Math.max(0, dtSeconds) * 2);
    return next > 0.999 ? 1 : next;
}

/**
 * The fog before its band is known: nothing is fogged. three's `Fog` defaults (1 … 1000 world units) are closer than every
 * world camera (7 … 120 mockup units at `U` = 40 per unit), so a frame drawn with them hid the whole lit world behind the
 * fog colour, which is the stage background, while the DOM signs still drew.
 */
export const OPEN_FOG = { near: 1e9, far: 2e9 } as const;

/** A long gap between on-demand frames never jumps the lift forward by more than this, seconds. */
export const MAX_FOG_STEP_S = 1 / 30;

export interface FogBand { near: number; far: number }

/** How far the rig's camera stands from its target this frame (world units); null while the rig has not posed it yet. */
export function poseDistance(pose: { readonly position: readonly number[]; readonly target: readonly number[] } | null): number | null {
    if (!pose) return null;
    const d = Math.hypot(pose.position[0]! - pose.target[0]!, pose.position[1]! - pose.target[1]!, pose.position[2]! - pose.target[2]!);
    return Number.isFinite(d) ? d : null;
}

/**
 * One frame of the world fog: the band round this frame's camera distance at the lift so far. With no distance yet the fog
 * stays open (never a guessed band). True while the fog needs another frame: it asks for its own frames until the lift
 * lands, so it opens fully even when nothing else on the stage moves.
 */
export function stepWorldFog(fog: FogBand, lift: { current: number }, distance: number | null, dtSeconds: number, reducedMotion: boolean, unit: number): boolean {
    if (distance === null) {
        fog.near = OPEN_FOG.near;
        fog.far = OPEN_FOG.far;
        return true;
    }
    lift.current = stepFogLift(lift.current, Math.min(dtSeconds, MAX_FOG_STEP_S), reducedMotion);
    const band = fogRange(lift.current, distance, unit);
    fog.near = band.near;
    fog.far = band.far;
    return lift.current < 1;
}
