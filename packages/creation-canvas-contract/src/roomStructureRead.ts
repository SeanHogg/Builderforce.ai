/**
 * Reading a room's structure back from untrusted storage: levels, layers, bindings and nesting. Used by the design's reader
 * (`roomDesignRead.ts`) and by the twin importer (`@builderforce/stage3d/models`), so a file and a stored design obey one rule.
 */

import type { RoomFurniture } from './roomDocument.js';
import { MAX_ROOM_LAYERS, MAX_ROOM_LEVELS, MAX_ROOM_NESTING_DEPTH, ROOM_LEVEL_LIMITS } from './roomStructure.js';
import { ROOM_BINDING_KINDS, type RoomBindingKind, type RoomLayer, type RoomLevel, type RoomPieceBinding } from './roomStructureTypes.js';

/** Longer than this is a payload, not an id or a name. */
const MAX_ID = 200;
const MAX_NAME = 120;

const clamped = (value: unknown, fallback: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, typeof value === 'number' && Number.isFinite(value) ? value : fallback));

/** A reference to something by id, or nothing. */
export function roomStructureId(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_ID ? value : undefined;
}

/** The well-formed entries of a stored list, the first of each id, as many as allowed. */
function listFrom<T extends { id: string }>(value: unknown, max: number, entry: (raw: Record<string, unknown>, id: string, name: string) => T): T[] {
  const kept = new Map<string, T>();
  for (const raw of Array.isArray(value) ? value as unknown[] : []) {
    if (kept.size === max) break;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const fields = raw as Record<string, unknown>;
    const id = roomStructureId(fields.id);
    if (!id || kept.has(id)) continue;
    const name = typeof fields.name === 'string' ? fields.name.trim().slice(0, MAX_NAME) : '';
    kept.set(id, entry(fields, id, name || id));
  }
  return [...kept.values()];
}

/** The levels of a building, lowest first. */
export function roomLevelsFrom(value: unknown): RoomLevel[] {
  const { minElevation, maxElevation, minHeight, maxHeight } = ROOM_LEVEL_LIMITS;
  return listFrom(value, MAX_ROOM_LEVELS, (raw, id, name): RoomLevel => ({
    id, name, elevation: clamped(raw.elevation, 0, minElevation, maxElevation), height: clamped(raw.height, 3, minHeight, maxHeight),
  })).sort((a, b) => a.elevation - b.elevation);
}

/** The layers, in their own order. One that does not say is shown and unlocked. */
export function roomLayersFrom(value: unknown): RoomLayer[] {
  return listFrom(value, MAX_ROOM_LAYERS, (raw, id, name): RoomLayer => ({ id, name, visible: raw.visible !== false, locked: raw.locked === true }));
}

export function roomPieceBindingFrom(value: unknown): RoomPieceBinding | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const raw = value as Record<string, unknown>;
  const id = roomStructureId(raw.id);
  const kind = ROOM_BINDING_KINDS.find((known): known is RoomBindingKind => known === raw.kind);
  return kind && id ? { kind, id } : undefined;
}

type Structured = Pick<RoomFurniture, 'id' | 'levelId' | 'layerId' | 'parentId'>;

/**
 * The pieces with every reference that leads nowhere cut: a level or layer the design does not have, a parent that does not exist,
 * a cycle, a chain deeper than the limit. A piece is never dropped for it; cut from its parent it stands on its own, and `onCut`
 * says which (its position was the parent's and must be clamped again). A nested piece is on its root's level, so its own is dropped.
 */
export function withSoundRoomStructure<T extends Structured>(pieces: readonly T[], levels: readonly RoomLevel[], layers: readonly RoomLayer[], onCut: (piece: T) => T = (piece) => piece): T[] {
  const levelIds = new Set(levels.map((level) => level.id));
  const layerIds = new Set(layers.map((layer) => layer.id));
  const loose = unsoundlyNested(pieces);
  return pieces.map((piece): T => {
    const next = { ...piece };
    if (next.layerId !== undefined && !layerIds.has(next.layerId)) delete next.layerId;
    if (next.levelId !== undefined && !levelIds.has(next.levelId)) delete next.levelId;
    if (loose.has(piece)) {
      delete next.parentId;
      return onCut(next);
    }
    if (next.parentId !== undefined) delete next.levelId;
    return next;
  });
}

/**
 * The fewest pieces to cut from their parents so that every chain ends within the limit. One walk over all of them: each chain is
 * climbed to a piece already settled, then settled from the top down.
 */
function unsoundlyNested<T extends Structured>(pieces: readonly T[]): Set<T> {
  const index = new Map<string, T>();
  for (const piece of pieces) if (!index.has(piece.id)) index.set(piece.id, piece);
  const depth = new Map<T, number>();
  const cut = new Set<T>();
  for (const piece of pieces) {
    const path = new Set<T>();
    let at: T | undefined = piece;
    while (at && !depth.has(at) && !path.has(at)) {
      path.add(at);
      at = at.parentId === undefined ? undefined : index.get(at.parentId);
    }
    // No settled parent above the path: its top is a root, names a parent that does not exist, or closes a cycle.
    let above = at ? depth.get(at) ?? -1 : -1;
    for (const next of [...path].reverse()) {
      // A second piece under a taken id cannot be told from the first, so it is never nested.
      const nested = next.parentId !== undefined;
      if (nested && (above < 0 || above >= MAX_ROOM_NESTING_DEPTH || index.get(next.id) !== next)) cut.add(next);
      above = nested && !cut.has(next) ? above + 1 : 0;
      depth.set(next, above);
    }
  }
  return cut;
}
