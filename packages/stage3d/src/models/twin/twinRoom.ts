/** Between a stored room design and a twin: a design references uploads by address, a twin holds the models themselves. */

import {
  ROOM_DESIGN_STRUCTURE_SCHEMA_VERSION, canvasRoomDesignFrom, defaultCanvasRoomDesign, highestClassification, roomBindingClassification, roomLevelPieces, roomPieceFamily,
  type CanvasRoomDesign, type RoomFurniture, type RoomFurnitureModel,
} from '@builderforce/creation-canvas-contract';
import type { TwinDocument, TwinPiece } from './twinDocument';
import type { TwinModel } from './twinModel';

/** What to export: everything, one level (`null`: the ground), or one piece with what is nested in it. */
export type TwinScope = { kind: 'world' } | { kind: 'level'; levelId: string | null } | { kind: 'piece'; pieceId: string };

export interface RoomTwinOptions {
  name: string;
  scope?: TwinScope;
  /** The uploaded models, read (`readTwinModelInSlices`), by the address the design references. One that is missing is drawn as a box. */
  models?: ReadonlyMap<string, TwinModel>;
  /** What the host knows of a piece and the design does not: its name, its notes, and how private each field is. */
  describe?: (item: RoomFurniture) => Partial<Pick<TwinPiece, 'name' | 'fields' | 'classified'>>;
}

function scoped(design: CanvasRoomDesign, scope: TwinScope): readonly RoomFurniture[] {
  if (scope.kind === 'world') return design.furniture;
  if (scope.kind === 'level') return roomLevelPieces(design, scope.levelId);
  const family = roomPieceFamily(design, scope.pieceId);
  return design.furniture.filter((item) => family.has(item.id)).map((item): RoomFurniture => {
    if (item.id !== scope.pieceId) return item;
    // One object is a file of its own: it stands at the origin, in nothing.
    const { levelId: _level, parentId: _parent, ...alone } = item;
    return { ...alone, position: [0, 0, 0], yaw: 0 };
  });
}

/** How private a piece's fields are: what the host says, and at least what the contract says of whom it belongs to. */
function classifiedOf({ binding }: Pick<RoomFurniture, 'binding'>, told: TwinPiece['classified']): Pick<TwinPiece, 'classified'> {
  const held = binding && roomBindingClassification(binding);
  return held ? { classified: { ...told, binding: highestClassification([held, told?.binding ?? held]) } } : {};
}

/** A room design, or a part of it, as a twin to export. A piece's person or meeting is marked private, so `exportTwin` leaves it out. */
export function twinOfRoomDesign(design: CanvasRoomDesign, { name, scope = { kind: 'world' }, models = new Map(), describe }: RoomTwinOptions): TwinDocument {
  const items = scoped(design, scope);
  const used = new Map<string, TwinModel>();
  const pieces = items.map(({ model, ...item }): TwinPiece => {
    const embedded = model && models.get(model.url);
    if (embedded) used.set(embedded.id, embedded);
    const told = describe?.({ ...item, ...(model ? { model } : {}) });
    return { ...item, ...(embedded ? { mesh: embedded.id } : {}), ...told, ...classifiedOf(item, told?.classified) };
  });
  const levels = new Set(items.map((item) => item.levelId));
  const layers = new Set(items.map((item) => item.layerId));
  const whole = scope.kind === 'world';
  const { layout, floor, wall, sky } = design;
  return {
    name,
    ...(whole ? { room: { layout, floor, wall, ...(sky ? { sky } : {}) } } : {}),
    levels: (design.levels ?? []).filter((level) => whole || levels.has(level.id)),
    layers: (design.layers ?? []).filter((layer) => whole || layers.has(layer.id)),
    pieces,
    models: [...used.values()],
  };
}

/**
 * An imported twin as a room design to store. `uploaded` says where the host put each embedded model; a piece whose model it did not
 * upload cannot be stored, and is named in `dropped`.
 */
export function roomDesignOfTwin(twin: TwinDocument, uploaded: ReadonlyMap<string, Pick<RoomFurnitureModel, 'url' | 'format'>>): { design: CanvasRoomDesign; dropped: string[] } {
  const sizes = new Map(twin.models.map((model) => [model.id, model.size]));
  const { layout, floor, wall } = defaultCanvasRoomDesign();
  const furniture = twin.pieces.map(({ name: _name, fields: _fields, classified: _classified, mesh, ...piece }) => {
    const model = mesh === undefined ? undefined : uploaded.get(mesh);
    return { ...piece, ...(model ? { model: { ...model, size: sizes.get(mesh!) } } : {}) };
  });
  const design = canvasRoomDesignFrom({
    layout, floor, wall, ...twin.room, schemaVersion: ROOM_DESIGN_STRUCTURE_SCHEMA_VERSION, levels: twin.levels, layers: twin.layers, furniture,
  });
  const kept = new Set(design.furniture.map((item) => item.id));
  return { design, dropped: twin.pieces.filter((piece) => !kept.has(piece.id)).map((piece) => piece.id) };
}
