import { CITY_GEOMETRY } from "@builderforce/creation-canvas-contract";
import type { Vec3 } from "./types.js";

export const WORLD_CAMERA_MODE = "world" as const;
export const WORLD_COMPACT_BREAKPOINT = 760;
export const WORLD_CHROME = {
  headerHeight: 48,
  timelineHeight: 64,
  collapsedPanelWidth: 28,
  controlSize: 32,
  compactControlSize: 44,
} as const;

export const WORLD_GEOMETRY = {
  // What the ground kept for the city is made from: the API knows that ground too.
  ...CITY_GEOMETRY,
  districtHeight: 0.24,
  doorClearance: 1.1,
  storey: 1.3,
  storeyBodyHeight: 1.22,
  storeySeam: 0.08,
  capHeight: 0.16,
  floorGap: 3.6,
  interiorDepth: 8,
  interiorPlateHeight: 0.25,
  interiorRoomWidth: 3,
  interiorRoomHeight: 1.1,
  interiorRoomDepth: 2.6,
  interiorRoomPitch: 4,
  markScale: 0.5,
} as const;

export const WORLD_CAMERA = {
  fov: 40,
  theta: 0.6,
  near: 22,
  far: 120,
  minimum: 7,
  initialDistance: 52,
  fitDistance: 58,
  interiorDistance: 22,
  floorDistance: 17,
  exitDistance: 30,
  interiorPhi: 0.85,
  fitTarget: [0, 0, -1] as Vec3,
} as const;

export const WORLD_ELEVATOR = {
  width: 210,
  right: 70,
  top: 12,
} as const;

export const WORLD_ZOOM_OVERSHOOT = 1.15;
