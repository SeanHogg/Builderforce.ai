/**
 * The edits of a room's structure: its levels, its layers, and what a piece is nested in. Total, like every other room edit
 * (`roomDesign.ts`), and each returns a design at the version it now needs (`settleRoomDesignVersion`).
 */

import type { CanvasRoomDesign, RoomFurniture } from './roomDocument.js';
import { roomLayersFrom, roomLevelsFrom } from './roomStructureRead.js';
import {
  roomNestingProblems, roomPieceRoot, roomPieceWorldTransform, roomPointInto, type RoomNestingProblem, type RoomPieceTransform,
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
