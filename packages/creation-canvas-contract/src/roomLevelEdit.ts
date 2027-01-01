/**
 * THE LEVELS OF A BUILDING, edited as storeys: a new one goes on top (or under the lowest), one that grows lifts what stands on it,
 * and two that change places restack. A person names and measures a storey; where its floor is follows. The ground is not a level:
 * its storey is as high as the room's walls.
 */

import type { CanvasRoomDesign } from './roomDocument.js';
import { updateRoomWall } from './roomDesign.js';
import { nextKindId } from './nextKindId.js';
import { MAX_ROOM_LEVELS, ROOM_LEVEL_LIMITS, roomLevelPieces } from './roomStructure.js';
import { setRoomLevels } from './roomStructureEdit.js';
import type { RoomLevel } from './roomStructureTypes.js';

/** How high a basement is dug. */
const BASEMENT_HEIGHT = 3;
/** Two floors closer than this are the same one (rounding, not design). */
const TOUCH = 0.01;

const levelsOf = (design: Pick<CanvasRoomDesign, 'levels'>): readonly RoomLevel[] => design.levels ?? [];
const isBasement = (level: RoomLevel): boolean => level.elevation < 0;
const storeyHeight = (height: number): number => Math.min(ROOM_LEVEL_LIMITS.maxHeight, Math.max(ROOM_LEVEL_LIMITS.minHeight, height));
const reachable = (elevation: number): boolean => elevation >= ROOM_LEVEL_LIMITS.minElevation && elevation <= ROOM_LEVEL_LIMITS.maxElevation;

/** Add a storey on top of the building, or under it. Null when the building has as many levels as it may, or reaches its limit. */
export function addRoomLevel(design: CanvasRoomDesign, opts: { name: string; below?: boolean }): { design: CanvasRoomDesign; level: RoomLevel } | null {
  const levels = levelsOf(design);
  if (levels.length >= MAX_ROOM_LEVELS) return null;
  const height = opts.below ? BASEMENT_HEIGHT : storeyHeight(design.wall.height);
  const elevation = opts.below
    ? Math.min(0, ...levels.map((level) => level.elevation)) - height
    : Math.max(design.wall.height, ...levels.map((level) => level.elevation + level.height));
  if (!reachable(elevation)) return null;
  const level: RoomLevel = { id: nextKindId(levels, 'level'), name: opts.name, elevation, height };
  return { design: setRoomLevels(design, [...levels, level]), level };
}

/** Rename a level. An empty name keeps the one it has. */
export function renameRoomLevel(design: CanvasRoomDesign, id: string, name: string): CanvasRoomDesign {
  const next = name.trim();
  const level = levelsOf(design).find((entry) => entry.id === id);
  if (!level || !next || next === level.name) return design;
  return setRoomLevels(design, levelsOf(design).map((entry) => (entry.id === id ? { ...entry, name: next } : entry)));
}

/** Give a storey another height. Above the ground the levels over it move with its ceiling; a basement is dug deeper, with those under it. */
export function resizeRoomLevel(design: CanvasRoomDesign, id: string, height: number): CanvasRoomDesign {
  const level = levelsOf(design).find((entry) => entry.id === id);
  if (!level || !Number.isFinite(height)) return design;
  const next = storeyHeight(height);
  const grown = next - level.height;
  if (grown === 0) return design;
  const moved = levelsOf(design).map((entry) => {
    const own = entry.id === id ? { height: next } : {};
    if (isBasement(level)) return entry.elevation <= level.elevation ? { ...entry, ...own, elevation: entry.elevation - grown } : entry;
    return entry.elevation > level.elevation ? { ...entry, elevation: entry.elevation + grown } : { ...entry, ...own };
  });
  return moved.every((entry) => reachable(entry.elevation)) ? setRoomLevels(design, moved) : design;
}

/** The level `id` would change places with: the next one up (1) or down (-1) on its own side of the ground. */
function neighbour(design: Pick<CanvasRoomDesign, 'levels'>, id: string, step: 1 | -1): { level: RoomLevel; other: RoomLevel } | null {
  const levels = [...levelsOf(design)].sort((a, b) => a.elevation - b.elevation);
  const at = levels.findIndex((entry) => entry.id === id);
  const level = levels[at];
  const other = levels[at + step];
  return level && other && isBasement(level) === isBasement(other) ? { level, other } : null;
}

export const canMoveRoomLevel = (design: Pick<CanvasRoomDesign, 'levels'>, id: string, step: 1 | -1): boolean => neighbour(design, id, step) !== null;

/** Move a storey one place up or down. The two keep their heights and the gap between them, so the rest of the building stays put. */
export function moveRoomLevel(design: CanvasRoomDesign, id: string, step: 1 | -1): CanvasRoomDesign {
  const pair = neighbour(design, id, step);
  if (!pair) return design;
  const [lower, upper] = step === 1 ? [pair.level, pair.other] : [pair.other, pair.level];
  const floors = new Map([
    [upper.id, lower.elevation],
    [lower.id, upper.elevation + upper.height - lower.height],
  ]);
  return setRoomLevels(design, levelsOf(design).map((entry) => ({ ...entry, elevation: floors.get(entry.id) ?? entry.elevation })));
}

/** Whether a level can go: only an empty one, so no furniture falls to the ground by surprise. */
export const canRemoveRoomLevel = (design: CanvasRoomDesign, id: string): boolean => roomLevelPieces(design, id).length === 0;

export function removeRoomLevel(design: CanvasRoomDesign, id: string): CanvasRoomDesign {
  return canRemoveRoomLevel(design, id) ? setRoomLevels(design, levelsOf(design).filter((level) => level.id !== id)) : design;
}

/** Change the height of the ground storey's walls. The levels above its ceiling move with it. */
export function resizeRoomWalls(design: CanvasRoomDesign, height: number): CanvasRoomDesign {
  const grown = height - design.wall.height;
  if (!Number.isFinite(grown) || grown === 0) return design;
  const walled = updateRoomWall(design, { height });
  const above = (level: RoomLevel) => level.elevation >= design.wall.height - TOUCH;
  return levelsOf(design).some(above)
    ? setRoomLevels(walled, levelsOf(design).map((level) => (above(level) ? { ...level, elevation: level.elevation + grown } : level)))
    : walled;
}
