import { WORLD_CAMERA, WORLD_CAMERA_MODE } from "./constants.js";
import { worldViewport } from "./theme.js";
import type { Vec3, WorldCamera, WorldViewportInput } from "./types.js";

const clamp = (value: number, low: number, high: number): number => Math.max(low, Math.min(high, value));
const smooth = (value: number): number => {
  const x = clamp(value, 0, 1);
  return x * x * (3 - 2 * x);
};

/**
 * The mockup's camera behaviour around the numbers in {@link WORLD_CAMERA}: a drag turns 0.006 rad and leans 0.004 rad
 * per px (the lean at most 1 rad either way), the polar angle stays in `phi` (`interiorPhi` inside a building), the wheel
 * zooms at 0.0012, the nav's − / + fly ×1.38 / ×0.72, Flat flies out to the far distance and 3D back in to 36. (The
 * walk's pitch is the stage rig's `WALK_PITCH`, its distance the stage's `WALK_DISTANCE`.)
 */
export const WORLD_CAMERA_MOTION = {
  turnRadPerPx: 0.006,
  leanRadPerPx: 0.004,
  maxLean: 1,
  wheelRate: 0.0012,
  zoomIn: 0.72,
  zoomOut: 1.38,
  solidDistance: 36,
  phi: [0.02, 1.35] as const,
  interiorPhi: [0.25, 1.35] as const,
} as const;

export function worldBasePhi(distance: number): number {
  const t = (distance - WORLD_CAMERA.near) / (WORLD_CAMERA.far - 26 - WORLD_CAMERA.near);
  return 1.02 - 0.99 * smooth(t);
}

export function worldFlatness(phi: number, interior = false): number {
  return interior ? 0 : 1 - smooth((phi - 0.08) / 0.5);
}

export function worldHeightFactor(flatness: number): number {
  return 1 - clamp(flatness, 0, 1) * 0.93;
}

export interface WorldCameraOptions {
  viewport?: WorldViewportInput;
  target?: Vec3;
  theta?: number;
  tilt?: number;
  interior?: boolean;
}

export function worldCameraAtDistance(distance: number, options: WorldCameraOptions = {}): WorldCamera {
  const target = options.target ?? WORLD_CAMERA.fitTarget;
  const theta = options.theta ?? WORLD_CAMERA.theta;
  const tilt = options.tilt ?? 0;
  const interior = options.interior ?? false;
  const r = clamp(distance, WORLD_CAMERA.minimum, WORLD_CAMERA.far);
  const base = interior ? WORLD_CAMERA.interiorPhi : worldBasePhi(r);
  const [lowPhi, highPhi] = interior ? WORLD_CAMERA_MOTION.interiorPhi : WORLD_CAMERA_MOTION.phi;
  const phi = clamp(base + tilt, lowPhi, highPhi);
  const flatness = worldFlatness(phi, interior);
  const sinPhi = Math.sin(phi);
  return {
    mode: WORLD_CAMERA_MODE,
    projection: "perspective",
    fov: WORLD_CAMERA.fov,
    target,
    position: [
      target[0] + r * sinPhi * Math.sin(theta),
      target[1] + r * Math.cos(phi),
      target[2] + r * sinPhi * Math.cos(theta),
    ],
    distance: r,
    theta,
    phi,
    tilt,
    flatness,
    heightFactor: worldHeightFactor(flatness),
    viewport: worldViewport(options.viewport ?? { width: 1600, height: 900 }),
  };
}

export function fitWorldCamera(viewport: WorldViewportInput = { width: 1600, height: 900 }): WorldCamera {
  return worldCameraAtDistance(WORLD_CAMERA.fitDistance, { viewport });
}

export function worldFitDistance(radius: number, fov: number, viewport: WorldViewportInput): number {
  const stage = worldViewport(viewport);
  const half = (fov * Math.PI) / 360;
  const horizontal = Math.atan(Math.tan(half) * (Math.max(1, stage.stageWidth) / Math.max(1, stage.stageHeight)));
  return (Math.max(1e-6, radius) / Math.sin(Math.min(half, horizontal))) * 0.9;
}

const DEG = 180 / Math.PI;

/** The stage rig's pitch in degrees (90 = straight down) at a world-unit distance: zoom drives the tilt, a fixed pitch inside. */
export function worldPitchAt(distance: number, interior = false): number {
  return 90 - (interior ? WORLD_CAMERA.interiorPhi : worldBasePhi(distance)) * DEG;
}

/**
 * The stage rig's camera model for the world (structurally the stage's `CameraModel`): the mockup's distance and pitch
 * limits, zoom-driven tilt, the extrude sinking as the view goes flat, the drag and wheel rates, and the Flat / 3D
 * distances. `unit` scales world units to the stage's (the placement's `U`); `interior` is the building's own camera.
 */
export interface WorldCameraModel {
  distance: readonly [number, number];
  pitch: readonly [number, number];
  lean: readonly [number, number];
  pitchAt(distance: number): number;
  extrudeAt(pitch: number): number;
  flat: number;
  solid: number;
  turnDegPerPx: number;
  leanDegPerPx: number;
  wheelRate: number;
}

export function worldCameraModel(unit = 1, interior = false): WorldCameraModel {
  const m = WORLD_CAMERA_MOTION;
  const [lowPhi, highPhi] = interior ? m.interiorPhi : m.phi;
  return {
    distance: [WORLD_CAMERA.minimum * unit, WORLD_CAMERA.far * unit] as const,
    pitch: [90 - highPhi * DEG, 90 - lowPhi * DEG] as const,
    lean: [-m.maxLean * DEG, m.maxLean * DEG] as const,
    pitchAt: (distance: number): number => worldPitchAt(distance / unit, interior),
    extrudeAt: (pitch: number): number => worldHeightFactor(worldFlatness((90 - pitch) / DEG, interior)),
    flat: WORLD_CAMERA.far * unit,
    solid: m.solidDistance * unit,
    turnDegPerPx: m.turnRadPerPx * DEG,
    leanDegPerPx: m.leanRadPerPx * DEG,
    wheelRate: m.wheelRate,
  };
}

/**
 * The zoom slider (flat map at the top, 3D at the bottom): the knob's place from the top (0..1) for a world-unit distance,
 * linear over the near..far span the track covers. The mockup's knob read `basePhi` upside down (3D at the top, against
 * the track's own title); this is the inverse of {@link worldTrackDistance}, so the knob lands where you click.
 */
export function worldZoomKnob(distance: number): number {
  return clamp((WORLD_CAMERA.far - distance) / (WORLD_CAMERA.far - WORLD_CAMERA.near), 0, 1);
}

/** The distance a click on the zoom track flies to: `fromTop` 0 is the far flat map, 1 the near 3D (the mockup's track). */
export function worldTrackDistance(fromTop: number): number {
  return WORLD_CAMERA.near + (1 - clamp(fromTop, 0, 1)) * (WORLD_CAMERA.far - WORLD_CAMERA.near);
}

/**
 * The mockup's `frameBeside`: when a panel opens over the stage, the target that puts (x, z) in the middle of the part
 * the panel leaves free, at distance `r`. `panelShare` is the panel's share of the stage width (0..0.8; 0 on a phone,
 * where the panel covers the world); `aspect` the stage's width / height; `theta` the camera heading in radians.
 */
export function worldFrameBeside(x: number, z: number, r: number, theta: number, panelShare: number, aspect: number): { target: Vec3; distance: number } {
  const shift = clamp(panelShare, 0, 0.8) * r * Math.tan((WORLD_CAMERA.fov * Math.PI) / 360) * aspect;
  return { target: [x - Math.cos(theta) * shift, 0, z + Math.sin(theta) * shift], distance: r };
}

export function interiorCameraTarget(x: number, z: number, floors: number, floor: number | null = null): { target: Vec3; distance: number } {
  const height = floors * 3.6;
  return floor === null
    ? { target: [x, height / 2, z], distance: WORLD_CAMERA.interiorDistance + height * 0.6 }
    : { target: [x, 0.3 + floor * 3.6 + 1, z], distance: WORLD_CAMERA.floorDistance };
}
