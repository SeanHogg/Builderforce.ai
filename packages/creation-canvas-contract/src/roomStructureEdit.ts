/**
 * The edits of a room's structure: its levels, its layers, and what a piece is nested in. Total, like every other room edit
 * (`roomDesign.ts`), and each returns a design at the version it now needs (`settleRoomDesignVersion`).
 */

import { updateRoomFurniture } from './roomDesign.js';
import type { CanvasRoomDesign, RoomFurniture } from './roomDocument.js';
import { nextKindId } from './nextKindId.js';
import { roomLayersFrom, roomLevelsFrom } from './roomStructureRead.js';
import {
  MAX_ROOM_LAYERS, ROOM_STRUCTURE_LIMITS, lockedRoomPieces, roomNestingProblems, roomPieceRoot, roomPieceWorldTransform, roomPointInto,
  type RoomNestingProblem, type RoomPieceTransform,
} from './roomStructure.js';
import type { RoomLayer, RoomLevel } from './roomStructureTypes.js';
import { settleRoomDesignVersion } from './roomWorldPlacement.js';

/** The pieces, each one that named an entry no longer in `list` set free of it. */
function freedOf(furniture: readonly RoomFurniture[], ref: 'levelId' | 'layerId', list: readonly { id: string }[]): RoomFurniture[] {
  const known = new Set(list.map((entry) => entry.id));
  return furniture.map((item) => {
    const named = item[ref];
    if (named === undefined || known.has(named)) return item;
    const free = { ...item };
    delete free[ref];
    return free;
  });
}

/** Replace the levels. A piece whose level is gone stands on the ground. */
export function setRoomLevels(design: CanvasRoomDesign, next: readonly RoomLevel[]): CanvasRoomDesign {
  const levels = roomLevelsFrom(next);
  const { levels: _was, ...bare } = design;
  return settleRoomDesignVersion({ ...bare, furniture: freedOf(design.furniture, 'levelId', levels), ...(levels.length ? { levels } : {}) });
}

/** Replace the layers. A piece whose layer is gone is on no layer. */
export function setRoomLayers(design: CanvasRoomDesign, next: readonly RoomLayer[]): CanvasRoomDesign {
  const layers = roomLayersFrom(next);
  const { layers: _was, ...bare } = design;
  return settleRoomDesignVersion({ ...bare, furniture: freedOf(design.furniture, 'layerId', layers), ...(layers.length ? { layers } : {}) });
}

/** Add a layer, shown and unlocked. Null when the room has as many as it may. */
export function addRoomLayer(design: CanvasRoomDesign, name: string): { design: CanvasRoomDesign; layer: RoomLayer } | null {
  const layers = design.layers ?? [];
  if (layers.length >= MAX_ROOM_LAYERS) return null;
  const layer: RoomLayer = { id: nextKindId(layers, 'layer'), name, visible: true, locked: false };
  return { design: setRoomLayers(design, [...layers, layer]), layer };
}

/** Rename, show, hide, lock or unlock a layer. An empty name keeps the one it has. */
export function updateRoomLayer(design: CanvasRoomDesign, id: string, patch: Partial<Omit<RoomLayer, 'id'>>): CanvasRoomDesign {
  return setRoomLayers(design, (design.layers ?? []).map((layer) => (layer.id === id ? { ...layer, ...patch, name: patch.name?.trim() || layer.name } : layer)));
}

/** Delete a layer; its pieces stay where they are, on no layer. A locked one stays. */
export function removeRoomLayer(design: CanvasRoomDesign, id: string): CanvasRoomDesign {
  return setRoomLayers(design, (design.layers ?? []).filter((layer) => layer.id !== id || layer.locked));
}

/** The pieces that must stay as they are: each on a locked layer, with all it is nested in and all that is nested in it. */
export function immovableRoomPieces(design: Pick<CanvasRoomDesign, 'furniture' | 'layers'>): Set<string> {
  const locked = lockedRoomPieces(design);
  const fixed = new Set(locked);
  if (!locked.size) return fixed;
  const parentOf = new Map(design.furniture.map((item) => [item.id, item.parentId]));
  for (const id of locked) {
    for (let parent = parentOf.get(id); parent !== undefined && !fixed.has(parent); parent = parentOf.get(parent)) fixed.add(parent);
  }
  return fixed;
}

/** Whether a piece must stay as it is (`immovableRoomPieces`, which a caller asking for every piece reads once). */
export function isRoomPieceLocked(design: Pick<CanvasRoomDesign, 'furniture' | 'layers'>, id: string): boolean {
  return immovableRoomPieces(design).has(id);
}

/** The height of what a piece's position is measured from, above the floor of the level it is on. */
function baseAboveLevel(design: CanvasRoomDesign, item: RoomFurniture): number {
  if (item.parentId === undefined) return 0;
  const level = roomPieceRoot(design, item.id)?.levelId;
  const floor = design.levels?.find((entry) => entry.id === level)?.elevation ?? 0;
  return (roomPieceWorldTransform(design, item.parentId)?.position[1] ?? floor) - floor;
}

/** How high a piece stands above the floor of its level, its parents counted. */
export function roomPieceElevation(design: CanvasRoomDesign, id: string): number {
  const item = design.furniture.find((candidate) => candidate.id === id);
  return item ? baseAboveLevel(design, item) + item.position[1] : 0;
}

/** Stand a piece `metres` above the floor of its level, where it is. */
export function setRoomPieceElevation(design: CanvasRoomDesign, id: string, metres: number): CanvasRoomDesign {
  const item = design.furniture.find((candidate) => candidate.id === id);
  if (!item || !Number.isFinite(metres)) return design;
  const { minElevation, maxElevation } = ROOM_STRUCTURE_LIMITS;
  const height = Math.min(maxElevation, Math.max(minElevation, metres)) - baseAboveLevel(design, item);
  return settleRoomDesignVersion(updateRoomFurniture(design, id, { position: [item.position[0], height, item.position[2]] }));
}

/**
 * Nest a piece in another, or take it out again (`null`), keeping it exactly where it stands. Taken out, it stays on the level it
 * was on. Refused with the reason when the parent is unknown, is the piece itself or inside it, or the nesting would be too deep.
 */
export function nestRoomFurniture(design: CanvasRoomDesign, id: string, parentId: string | null): { design: CanvasRoomDesign; problem: RoomNestingProblem | null } {
  const item = design.furniture.find((candidate) => candidate.id === id);
  const at = roomPieceWorldTransform(design, id);
  if (!item || !at || (item.parentId ?? null) === parentId) return { design, problem: null };

  const level = roomPieceRoot(design, id)?.levelId;
  const { parentId: _from, levelId: _level, ...free } = item;
  const nested: RoomFurniture = parentId === null ? { ...free, ...(level === undefined ? {} : { levelId: level }) } : { ...free, parentId };
  const swap = (piece: RoomFurniture): CanvasRoomDesign => ({ ...design, furniture: design.furniture.map((other) => (other.id === id ? piece : other)) });

  // The piece and everything nested in it must still hang from the floor within the limit.
  const problems = roomNestingProblems(swap(nested).furniture);
  const problem = problems.get(id) ?? [...problems.values()][0] ?? null;
  if (problem) return { design, problem };

  const ground = design.levels?.find((entry) => entry.id === level)?.elevation ?? 0;
  const frame: RoomPieceTransform = (parentId === null ? null : roomPieceWorldTransform(design, parentId)) ?? { position: [0, ground, 0], yaw: 0 };
  return { design: settleRoomDesignVersion(swap({ ...nested, position: roomPointInto(frame, at.position), yaw: at.yaw - frame.yaw })), problem: null };
}
