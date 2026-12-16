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

/**
 * The mockup's semantic zoom on the camera distance (world units): keep zooming into a building and you are inside it
 * (closer than `enter`, with a building within `reach` of the camera target); zoom back out past `leave` and you are out.
 * The gap between them is the hysteresis, so one wheel never enters and leaves.
 */
export const WORLD_DOOR_ZOOM = { enter: 16, leave: 52, reach: 9 } as const;

/** A building the zoom can enter: its id and ground position (world units). */
export interface WorldDoorway { id: string; x: number; z: number }
export type WorldDoorStep = { enter: string } | { leave: true } | null;

/**
 * One zoom frame's semantic step: `{ enter: id }` (the nearest building to the target, inside `reach`) when outside and
 * close enough, `{ leave: true }` when inside and far enough, else null. `unit` scales the thresholds to the stage's units.
 */
export function worldDoorStep(inside: string | null, distance: number, target: readonly [number, number], buildings: Iterable<WorldDoorway>, unit = 1): WorldDoorStep {
  if (inside !== null) return distance > WORLD_DOOR_ZOOM.leave * unit ? { leave: true } : null;
  if (distance >= WORLD_DOOR_ZOOM.enter * unit) return null;
  let best: string | null = null;
  let bestDistance = WORLD_DOOR_ZOOM.reach * unit;
  for (const b of buildings) {
    const d = Math.hypot(b.x - target[0], b.z - target[1]);
    if (d < bestDistance) { bestDistance = d; best = b.id; }
  }
  return best === null ? null : { enter: best };
}

export function worldZoomFor(level: WorldZoomLevel, scale: number, overshoot = WORLD_ZOOM_OVERSHOOT): number {
  const band = WORLD_ZOOM_BANDS[worldZoomIndex(level)]!;
  return (band.enterPx * overshoot) / Math.max(2 * scale, 1e-6);
}
