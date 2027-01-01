/**
 * ONE PERSON'S EDIT OF A ROOM, MADE AGAIN ON A ROOM SOMEBODY ELSE CHANGED MEANWHILE. What the edit changed is as the edit left it,
 * and everything else is as the other room has it. A piece, a level and a layer are each one thing: where a piece stands, what it is
 * nested in and its level only mean something together.
 */
import { canvasRoomDesignFrom } from './roomDesignRead.js';
import { nextKindId } from './nextKindId.js';
import type { CanvasRoomDesign, RoomFurniture } from './roomDocument.js';

type Item = { id: string };
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
/** Absent is a value too: a thing the edit removed stays removed, and one it did not touch goes if the other side removed it. */
const picked = <T>(base: T | undefined, mine: T | undefined, theirs: T | undefined): T | undefined => (same(mine, base) ? theirs : mine);

function fields(base: object, mine: object, theirs: object): Record<string, unknown> {
  const [b, m, t] = [base, mine, theirs] as Record<string, unknown>[];
  return Object.fromEntries(Object.keys({ ...t, ...m }).map((key) => [key, picked(b![key], m![key], t![key])]));
}

function items<T extends Item>(base: readonly T[] = [], mine: readonly T[] = [], theirs: readonly T[] = []): T[] {
  const [b, m, t] = [base, mine, theirs].map((list) => new Map(list.map((item) => [item.id, item])));
  return [...new Set([...t!.keys(), ...m!.keys()])].flatMap((id) => picked(b!.get(id), m!.get(id), t!.get(id)) ?? []);
}

/**
 * New names for what the edit added under an id the other side gave to something else of its own (both count on from the same room).
 * What the other room holds just like it is the edit itself, already made there: it keeps its id, unless it `refersTo` a renamed thing.
 */
function renames<T extends Item>(
  base: readonly T[] = [], mine: readonly T[] = [], theirs: readonly T[] = [], refersTo: (item: T, renamed: ReadonlyMap<string, string>) => boolean = () => false,
): Map<string, string> {
  const had = new Set(base.map(({ id }) => id));
  const given = new Map(theirs.map((item) => [item.id, item]));
  const added = mine.filter(({ id }) => !had.has(id) && given.has(id));
  const taken: Item[] = [...mine, ...theirs];
  const renamed = new Map<string, string>();
  let before: number;
  // A new name can reach a thing that came earlier in the list, so until nothing more is renamed.
  do {
    before = renamed.size;
    for (const item of added) {
      const { id } = item;
      if (renamed.has(id) || (same(item, given.get(id)) && !refersTo(item, renamed))) continue;
      const next = nextKindId(taken, id.replace(/-\d+$/, '').replace(/[^\w-]/g, '') || 'item');
      renamed.set(id, next);
      taken.push({ id: next });
    }
  } while (renamed.size > before);
  return renamed;
}

/** `mine` was made from `base`; the room is `theirs` now. */
export function reapplyRoomEdit(base: CanvasRoomDesign, mine: CanvasRoomDesign, theirs: CanvasRoomDesign): CanvasRoomDesign {
  const levels = renames(base.levels, mine.levels, theirs.levels);
  const layers = renames(base.layers, mine.layers, theirs.layers);
  const pieces = renames(base.furniture, mine.furniture, theirs.furniture, ({ parentId, levelId, layerId }, renamed) =>
    (!!parentId && renamed.has(parentId)) || (!!levelId && levels.has(levelId)) || (!!layerId && layers.has(layerId)));
  const named = (names: ReadonlyMap<string, string>) => <T extends Item>(item: T): T => (names.has(item.id) ? { ...item, id: names.get(item.id)! } : item);
  const furniture = mine.furniture.map(named(pieces)).map((piece): RoomFurniture => {
    const parentId = piece.parentId && pieces.get(piece.parentId);
    const levelId = piece.levelId && levels.get(piece.levelId);
    const layerId = piece.layerId && layers.get(piece.layerId);
    return parentId || levelId || layerId ? { ...piece, ...(parentId ? { parentId } : {}), ...(levelId ? { levelId } : {}), ...(layerId ? { layerId } : {}) } : piece;
  });
  // The reader settles the version, and lets go of a piece's level, layer or parent that is no longer there.
  return canvasRoomDesignFrom({
    ...fields(base, mine, theirs),
    schemaVersion: Math.max(mine.schemaVersion, theirs.schemaVersion),
    floor: fields(base.floor, mine.floor, theirs.floor),
    wall: fields(base.wall, mine.wall, theirs.wall),
    furniture: items(base.furniture, furniture, theirs.furniture),
    levels: items(base.levels, mine.levels?.map(named(levels)), theirs.levels),
    layers: items(base.layers, mine.layers?.map(named(layers)), theirs.layers),
  });
}
