import { WORLD_CAMERA, WORLD_CAMERA_MODE } from "./constants.js";
import { worldViewport } from "./theme.js";
import type { Vec3, WorldCamera, WorldViewportInput } from "./types.js";

const clamp = (value: number, low: number, high: number): number => Math.max(low, Math.min(high, value));
const smooth = (value: number): number => {
  const x = clamp(value, 0, 1);
  return x * x * (3 - 2 * x);
};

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
  const phi = clamp(base + tilt, interior ? 0.25 : 0.02, 1.35);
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

export function interiorCameraTarget(x: number, z: number, floors: number, floor: number | null = null): { target: Vec3; distance: number } {
  const height = floors * 3.6;
  return floor === null
    ? { target: [x, height / 2, z], distance: WORLD_CAMERA.interiorDistance + height * 0.6 }
    : { target: [x, 0.3 + floor * 3.6 + 1, z], distance: WORLD_CAMERA.floorDistance };
}
