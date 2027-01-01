/**
 * THE BINARY PART OF A PACKED GLB, and the lists that say where things are in it. Only what is asked for gets in, each list once and
 * with its elements end to end: nothing beside a list is loaded with it, and what is loaded is what was counted. A list is first only
 * given its place. It is made when the file is written, straight into it, one list at a time, so no more than one is ever held beside it.
 */

import {
  accessorNumbers, copiedBytes, cornersSteps, floatsSteps, gltfEntry, isObject, ownBytes, packedLength, pointsOf, triangleCountOf, TRIANGLES, wholesSteps,
  type GltfObject, type GltfSource,
} from './mesh/gltfDocument';
import type { Steps } from './mesh/steps';
import { ModelRefused, readingBudget } from './modelLimits';
import { addMorphs, type ShownPrimitive } from './twin/twinMorph';

/** What is told of a list as the file has it. */
const ACCESSOR = ['componentType', 'normalized', 'count', 'type', 'min', 'max'];
const FLOAT = 5126;
const WHOLE = 5125;
const NUMBER_BYTES = 4;

/** Only the named fields of an object, those it has. */
export const only = (thing: unknown, keys: readonly string[]): GltfObject =>
  (isObject(thing) ? Object.fromEntries(keys.filter((key) => thing[key] !== undefined).map((key) => [key, thing[key]])) : {});

/** Each piece starts on a four-byte boundary, so what is in it stays aligned. */
const padded = (length: number): number => Math.ceil(length / 4) * 4;

const bytesOf = ({ buffer, byteOffset, byteLength }: Float32Array | Uint32Array): Uint8Array => new Uint8Array(buffer, byteOffset, byteLength);

/** Bytes that are there already, or how to make them. */
type Bytes = Uint8Array | (() => Steps<Uint8Array | null>);

export interface PackedBinary {
  accessors: GltfObject[];
  bufferViews: GltfObject[];
  /** A list of the file, as its accessor. */
  list: (index: unknown) => number;
  /** One of a primitive's own lists with its morph targets added to it: no target is left for a renderer to add for every frame. */
  shaped: (shown: ShownPrimitive, name: string) => number;
  /** The corners of a primitive's triangles, or undefined when its points are in order already. A strip or a fan is told as triangles. */
  corners: (primitive: GltfObject) => number | undefined;
  /** So many places at the origin. */
  origins: (count: number) => number;
  /** Any other part of the file, as its buffer view. */
  part: (bytes: Uint8Array) => number;
  /** How long all of it is. */
  length: () => number;
  /** Write everything where it belongs, once, letting go of each piece when it is written. */
  writeInto: (room: Uint8Array) => Steps<void>;
}

export function packedBinary(source: GltfSource): PackedBinary {
  const pieces: { start: number; bytes: Bytes }[] = [];
  const bufferViews: GltfObject[] = [];
  const accessors: GltfObject[] = [];
  /** By the memory they lie in and their place there: two lists over the same bytes share them. */
  const places = new WeakMap<object, Map<string, number>>();
  const lists = new Map<unknown, number>();
  const spend = readingBudget();
  let length = 0;

  const placed = (byteLength: number, bytes: Bytes): number => {
    const at = bufferViews.push({ buffer: 0, byteOffset: length, byteLength }) - 1;
    pieces.push({ start: length, bytes });
    length += padded(byteLength);
    return at;
  };
  const part = (bytes: Uint8Array): number => {
    const known = places.get(bytes.buffer) ?? new Map<string, number>();
    places.set(bytes.buffer, known);
    const place = `${bytes.byteOffset}:${bytes.byteLength}`;
    const at = known.get(place) ?? placed(bytes.byteLength, bytes);
    known.set(place, at);
    return at;
  };
  /** A list that is not in the file as it is needed: so many numbers of four bytes. */
  const made = (numbers: number, about: GltfObject, bytes: Bytes): number => accessors.push({ ...about, bufferView: placed(numbers * NUMBER_BYTES, bytes) }) - 1;

  const list = (index: unknown): number => {
    const known = lists.get(index);
    if (known !== undefined) return known;
    const byteLength = packedLength(source, index);
    if (byteLength === null) throw new ModelRefused('malformed');
    const own = ownBytes(source, index);
    const bufferView = own ? part(own) : placed(byteLength, () => copiedBytes(source, index));
    const at = accessors.push({ ...only(gltfEntry(source.accessors, index), ACCESSOR), bufferView }) - 1;
    lists.set(index, at);
    return at;
  };

  return {
    accessors, bufferViews, list, part,
    shaped: ({ primitive, moves, moved }, name) => {
      const index = isObject(primitive.attributes) ? primitive.attributes[name] : undefined;
      if (!moved.has(name)) return list(index);
      const accessor = gltfEntry(source.accessors, index);
      const numbers = accessorNumbers(accessor) ?? 0;
      spend(numbers);
      // No `min` and `max`: they are only known once it is made, and three measures a shape that does not say.
      return made(numbers, { componentType: FLOAT, ...only(accessor, ['count', 'type']) }, function* () {
        const shape = yield* floatsSteps(source, index);
        // What is read of the targets is not kept, and was counted as vertices.
        if (shape) yield* addMorphs(source, moves, name, shape, () => undefined);
        return shape && bytesOf(shape.values);
      });
    },
    corners: (primitive) => {
      const { mode, indices = undefined } = primitive;
      if (mode === undefined || mode === TRIANGLES) return indices === undefined ? undefined : list(indices);
      const walked = indices === undefined ? pointsOf(source, primitive) : Number(gltfEntry(source.accessors, indices)?.count) || 0;
      const count = triangleCountOf(mode, walked) * 3;
      spend(count);
      return made(count, { componentType: WHOLE, count, type: 'SCALAR' }, function* () {
        const read = indices === undefined ? null : yield* wholesSteps(source, indices);
        if (indices !== undefined && !read) return null;
        return bytesOf(yield* cornersSteps(mode, walked, (at) => read?.values[at] ?? at));
      });
    },
    // The room they get holds zeros already.
    origins: (count) => made(count * 3, { componentType: FLOAT, count, type: 'VEC3' }, new Uint8Array()),
    length: () => length,
    writeInto: function* (room) {
      for (let piece = pieces.pop(); piece; piece = pieces.pop()) {
        const bytes = typeof piece.bytes === 'function' ? yield* piece.bytes() : piece.bytes;
        if (!bytes) throw new ModelRefused('malformed');
        room.set(bytes, piece.start);
        yield;
      }
    },
  };
}
