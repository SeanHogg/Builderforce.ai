/**
 * THE TWIN: a World, one of its levels or one object, as plain data. What the GLB exporter is given and what importing its file gives
 * back. Nothing in it is a live scene, an address to fetch or a stored record: a host fills it from what it may share.
 */

import type {
  CanvasRoomDesign, DataClassification, RoomFurnitureKind, RoomLayer, RoomLevel, RoomPieceBinding,
} from '@builderforce/creation-canvas-contract';
import type { TwinModel } from './twinModel';
import type { TwinWorld } from './twinWorld';

/** How private each named field is. A `confidential` or `restricted` one is never written. Not listed: it may be shared. */
export type TwinClassified<Field extends string> = Partial<Record<Field, DataClassification>>;

/** A note the host attaches (an asset number, an owner), with its own privacy. */
export interface TwinField {
  key: string;
  value: string;
  classification?: DataClassification;
}

export interface TwinLevel extends RoomLevel { classified?: TwinClassified<'name'> }
export interface TwinLayer extends RoomLayer { classified?: TwinClassified<'name'> }

/** The fields of a piece that may be left out of a file; the rest is its shape and place. */
export const TWIN_PIECE_PRIVATE = ['name', 'imageUrl', 'modelId', 'binding', 'mesh'] as const;
export type TwinPiecePrivate = (typeof TWIN_PIECE_PRIVATE)[number];

export interface TwinPiece {
  id: string;
  kind: RoomFurnitureKind;
  name?: string;
  /** From its level's floor, or from its parent in the parent's own turned frame (`roomStructure.ts` in the contract). */
  position: [number, number, number];
  yaw: number;
  /** Stretches its own shape, never the pieces nested in it. */
  scale: [number, number, number];
  color?: string;
  imageUrl?: string;
  levelId?: string;
  layerId?: string;
  parentId?: string;
  /** What it opens into: the host's own id, carried along. */
  modelId?: string;
  binding?: RoomPieceBinding;
  /** The embedded model (`TwinDocument.models`) it is drawn as; absent: its kind's own shape. */
  mesh?: string;
  fields?: TwinField[];
  classified?: TwinClassified<TwinPiecePrivate>;
}

export interface TwinDocument {
  name: string;
  /** The ground it stands on. Absent for one level or one object. */
  room?: Pick<CanvasRoomDesign, 'layout' | 'floor' | 'wall' | 'sky'>;
  levels: TwinLevel[];
  layers: TwinLayer[];
  pieces: TwinPiece[];
  models: TwinModel[];
  /** How the World round the office was arranged. Absent for a level, an object or an office alone. */
  world?: TwinWorld;
  fields?: TwinField[];
  classified?: TwinClassified<'name'>;
}

/** Something the file does not hold, for the person to read before sharing it. */
export interface OmittedTwinPart {
  part: 'document' | 'level' | 'layer' | 'piece' | 'model';
  /** The level's, layer's, piece's or model's id; empty for the document. */
  id: string;
  /** Which of its fields; for a model, `mesh`. */
  field: string;
  /** How private it is, or that no piece uses the model. */
  reason: DataClassification | 'unused';
}

const isPrivate = (classification: DataClassification | undefined): classification is 'confidential' | 'restricted' =>
  classification === 'confidential' || classification === 'restricted';

type Report = (field: string, reason: DataClassification) => void;

/** `thing` without its private fields and notes, each one reported. */
function shared<T extends { classified?: TwinClassified<string>; fields?: TwinField[] }>(thing: T, omit: Report): T {
  const { classified = {}, fields = [], ...rest } = thing;
  const kept: Record<string, unknown> = rest;
  // A private field's own mark is left out with it: that something is restricted says something too.
  const open: [string, DataClassification][] = [];
  for (const [field, classification] of Object.entries(classified)) {
    if (!classification) continue;
    if (!isPrivate(classification)) open.push([field, classification]);
    else if (kept[field] !== undefined) {
      delete kept[field];
      omit(field, classification);
    }
  }
  const notes = fields.filter(({ key, classification }) => {
    if (!isPrivate(classification)) return true;
    omit(key, classification);
    return false;
  });
  return { ...kept, ...(open.length ? { classified: Object.fromEntries(open) } : {}), ...(notes.length ? { fields: notes } : {}) } as T;
}

/** The twin that may leave, and the list of what stays behind. */
export function shareableTwin(twin: TwinDocument): { twin: TwinDocument; omitted: OmittedTwinPart[] } {
  const omitted: OmittedTwinPart[] = [];
  const omit = (part: OmittedTwinPart['part'], id: string): Report => (field, reason) => { omitted.push({ part, id, field, reason }); };
  /** A level, layer or document needs some name: without its own it goes by its id. */
  const named = <T extends { name: string }>(thing: T, id: string): T => ({ ...thing, name: thing.name ?? id });

  const pieces = twin.pieces.map((piece) => shared(piece, omit('piece', piece.id)));
  const used = new Set(pieces.map((piece) => piece.mesh));
  const wanted = new Set(twin.pieces.map((piece) => piece.mesh));
  for (const model of twin.models) if (!wanted.has(model.id)) omitted.push({ part: 'model', id: model.id, field: 'mesh', reason: 'unused' });
  return {
    omitted,
    twin: {
      ...named(shared(twin, omit('document', '')), ''),
      levels: twin.levels.map((level) => named(shared(level, omit('level', level.id)), level.id)),
      layers: twin.layers.map((layer) => named(shared(layer, omit('layer', layer.id)), layer.id)),
      pieces,
      models: twin.models.filter((model) => used.has(model.id)),
    },
  };
}
