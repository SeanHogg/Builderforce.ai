/**
 * What stands in a session, told small enough to come with the list of sessions: the World draws it on the ground of every session
 * nobody is in, without opening one. A mark has no words, only what kind of object it is and where it lies. Pure.
 */
import { canvasKindFootprint, storedObjectBox } from './objectFootprint.js';

/** An object as it is stored on a board: its kind, its left top corner and its size, px. A list, because many of them go over the wire. */
export type SessionMark = readonly [kind: string, x: number, y: number, width: number, height: number];

/** As many as one session tells of; the rest of a larger board shows once it is entered. */
export const MOST_SESSION_MARKS = 40;

/** As many as all the sessions of a World tell of together. */
export const MOST_WORLD_MARKS = 2000;

/**
 * So many of several lists that they hold `most` together: each keeps its first ones, up to the same number, so a short list stays whole
 * before a long one gets more. What is left over goes one each to the first that want more. The same lists always give the same.
 */
export function shareOut<T>(lists: readonly (readonly T[])[], most: number): (readonly T[])[] {
  const held = (each: number) => lists.reduce((sum, { length }) => sum + Math.min(length, each), 0);
  const longest = lists.reduce((top, { length }) => Math.max(top, length), 0);
  if (held(longest) <= most) return [...lists];
  let each = 0;
  while (held(each + 1) <= most) each += 1;
  let left = most - held(each);
  return lists.map((list) => list.slice(0, list.length > each && left-- > 0 ? each + 1 : each));
}

/** What lies flat on the ground and has no model to stand as. */
const FLAT_KINDS: ReadonlySet<string> = new Set(['frame', 'drawing']);

const isHidden = (content: unknown): boolean =>
  typeof content === 'object' && content !== null && (content as { placementHidden?: unknown }).placementHidden === true;

interface MarkableObject { id?: string; kind: string; canvasData?: unknown; content?: unknown }

/**
 * The objects of a board that have a mark, each with it. One that is hidden, lies flat or lies nowhere has none. They go by their ids,
 * so a board tells of the same ones in the same order however its objects come.
 */
function marked<Item extends MarkableObject>(objects: readonly Item[]): { object: Item; mark: SessionMark }[] {
  return objects.flatMap((object) => {
    const { x, y, width, height } = storedObjectBox(object);
    if (FLAT_KINDS.has(object.kind) || isHidden(object.content) || !Number.isFinite(x) || !Number.isFinite(y)) return [];
    const mark: SessionMark = [object.kind, Math.round(x), Math.round(y), Math.round(width), Math.round(height)];
    return [{ object, mark }];
  }).sort(({ object: one }, { object: other }) => {
    const a = keyOf(one), b = keyOf(other);
    return a < b ? -1 : a > b ? 1 : 0;
  }).slice(0, MOST_SESSION_MARKS);
}
/** An id as the database writes it back. */
const keyOf = ({ id }: MarkableObject): string => id?.toLowerCase() ?? '';

/** The marks of a board's stored objects. */
export const sessionMarksOf = (objects: readonly MarkableObject[]): SessionMark[] => marked(objects).map(({ mark }) => mark);

/** A resource that an object with a mark stands for: its type and its id. */
export type SessionMarkRef = readonly [type: string, id: string];
type ResourceObject = MarkableObject & { resourceType?: string | null; resourceId?: string | null };
/** What a preview stores of what stands on its board. `markRefs`: every resource behind `marks`, once. The viewer's list never has it. */
export interface StoredSessionMarks { marks: SessionMark[]; markRefs: SessionMarkRef[] }

const refsOf = (objects: readonly Pick<ResourceObject, 'resourceType' | 'resourceId'>[]): SessionMarkRef[] => {
  const refs = new Map<string, SessionMarkRef>();
  for (const { resourceType, resourceId } of objects) if (resourceType && resourceId) refs.set(JSON.stringify([resourceType, resourceId]), [resourceType, resourceId]);
  return [...refs.values()];
};

export function storedSessionMarksOf(objects: readonly ResourceObject[]): StoredSessionMarks {
  const standing = marked(objects);
  return { marks: standing.map(({ mark }) => mark), markRefs: refsOf(standing.map(({ object }) => object)) };
}

const isRef = (value: unknown): value is SessionMarkRef => Array.isArray(value) && value.length === 2 && value.every((part) => typeof part === 'string');

/** The resources behind the marks that `readSessionMarks` reads in the same preview; null where it does not say them. */
export function readSessionMarkRefs(preview: unknown): SessionMarkRef[] | null {
  const { marks, markRefs, objects } = (typeof preview === 'object' && preview !== null ? preview : {}) as { marks?: unknown; markRefs?: unknown; objects?: unknown };
  if (Array.isArray(marks)) return Array.isArray(markRefs) && markRefs.every(isRef) ? markRefs : null;
  return refsOf(Array.isArray(objects) ? objects.filter((object) => typeof object === 'object' && object !== null) as { resourceType?: string; resourceId?: string }[] : []);
}

const isMark = (value: unknown): value is SessionMark =>
  Array.isArray(value) && value.length === 5 && typeof value[0] === 'string' && value.slice(1).every((part) => typeof part === 'number' && Number.isFinite(part));

/** The marks a stored preview has. One stored before it had any tells of its first objects, each then of the usual size of its kind. */
export function readSessionMarks(preview: unknown): SessionMark[] {
  const { marks, objects } = (typeof preview === 'object' && preview !== null ? preview : {}) as { marks?: unknown; objects?: unknown };
  if (Array.isArray(marks)) return marks.filter(isMark).slice(0, MOST_SESSION_MARKS);
  if (!Array.isArray(objects)) return [];
  return objects.flatMap((object): SessionMark[] => {
    const { kind, x, y } = (typeof object === 'object' && object !== null ? object : {}) as { kind?: unknown; x?: unknown; y?: unknown };
    if (typeof kind !== 'string' || FLAT_KINDS.has(kind)) return [];
    const { width, height } = canvasKindFootprint(kind), mark = [kind, x, y, width, height];
    return isMark(mark) ? [mark] : [];
  });
}
