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
 * loads it closes in to `loadingNear` / `loadingFar` and lifts as it settles. `reference` is the camera distance the design
 * tuned those at (its opening radius), so the live stage keeps the same band round the target at any camera height.
 */
export const STAGE_FOG = { near: 90, far: 220, loadingNear: 24, loadingFar: 84, reference: 52 } as const;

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
    const t = Math.min(1, Math.max(0, lift));
    const past = (value: number) => Math.max(0, cameraDistance + (value - STAGE_FOG.reference) * unit);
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
