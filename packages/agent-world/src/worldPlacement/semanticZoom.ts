import { WORLD_ZOOM_OVERSHOOT } from "./constants.js";

export const WORLD_ZOOM_LEVELS = ["world", "district", "building", "layer", "room"] as const;
export type WorldZoomLevel = typeof WORLD_ZOOM_LEVELS[number];

export interface WorldZoomBand {
  level: WorldZoomLevel;
  enterPx: number;
  exitPx: number;
}

export const WORLD_ZOOM_BANDS: readonly WorldZoomBand[] = [
  { level: "world", enterPx: 0, exitPx: 0 },
  { level: "district", enterPx: 120, exitPx: 96 },
  { level: "building", enterPx: 240, exitPx: 190 },
  { level: "layer", enterPx: 330, exitPx: 260 },
  { level: "room", enterPx: 420, exitPx: 330 },
];

export function worldZoomIndex(level: WorldZoomLevel): number {
  return WORLD_ZOOM_LEVELS.indexOf(level);
}

export function worldZoomLevel(index: number): WorldZoomLevel {
  const clamped = Math.max(0, Math.min(WORLD_ZOOM_LEVELS.length - 1, Math.trunc(index)));
  return WORLD_ZOOM_LEVELS[clamped]!;
}

export function stepWorldZoom(current: WorldZoomLevel, focusPx: number, parentPx: number): WorldZoomLevel {
  const index = worldZoomIndex(current);
  const next = WORLD_ZOOM_BANDS[index + 1];
  if (next && focusPx >= next.enterPx) return next.level;
  const band = WORLD_ZOOM_BANDS[index]!;
  if (index > 0 && parentPx < band.exitPx) return WORLD_ZOOM_LEVELS[index - 1]!;
  return current;
}

export function worldZoomFor(level: WorldZoomLevel, scale: number, overshoot = WORLD_ZOOM_OVERSHOOT): number {
  const band = WORLD_ZOOM_BANDS[worldZoomIndex(level)]!;
  return (band.enterPx * overshoot) / Math.max(2 * scale, 1e-6);
}
