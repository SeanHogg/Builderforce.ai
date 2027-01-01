/**
 * READING ONE SHAPE OF A glTF DOCUMENT as plain data, as a node shows it: with its morph targets and its skeleton at rest. Shapes often
 * take their triangles from one list of points, so a list nothing changes is read once and is the same array in each of them.
 */

import {
  accessorNumbers, cornersSteps, floatsSteps, gltfEntry, isObject, TRIANGLES, wholesSteps, type GltfNumbers, type GltfSource,
} from '../mesh/gltfDocument';
import { STEP_ITEMS, type Steps } from '../mesh/steps';
import { ModelRefused } from '../modelLimits';
import type { TwinMesh } from './twinModel';
import { addMorphs, type ShownPrimitive } from './twinMorph';
import { applyPose, poseReader } from './twinSkin';

/** How far from one a normal's length may be and still count as unit length (the exporter's own tolerance). */
const UNIT_TOLERANCE = 0.0005;

/** A primitive as a node shows it: with its morph targets as strong as that node has them, and on that node's skeleton. */
export interface Shape extends ShownPrimitive {
  /** The node whose skeleton holds it, or null. */
  posed: number | null;
}

/** One `Shape` for each way a primitive is shown, so nodes that show it alike share it. */
export function shapesSeen(): (shown: ShownPrimitive, posed: number | null) => Shape {
  const seen = new Map<ShownPrimitive, Map<number | null, Shape>>();
  return (shown, posed) => {
    const ways = seen.get(shown) ?? new Map<number | null, Shape>();
    seen.set(shown, ways);
    const known = ways.get(posed) ?? { ...shown, posed };
    ways.set(posed, known);
    return known;
  };
}

/** Normals at unit length, as glTF asks. One without a direction gets one rather than none. */
function* unitNormals(values: Float32Array): Steps<void> {
  for (let at = 0; at < values.length; at += 3) {
    if (at % (STEP_ITEMS * 3) === 0) yield;
    const length = Math.hypot(values[at]!, values[at + 1]!, values[at + 2]!);
    if (Math.abs(length - 1) <= UNIT_TOLERANCE) continue;
    if (length > 0) for (let part = 0; part < 3; part += 1) values[at + part]! /= length;
    else values.set([1, 0, 0], at);
  }
}

/** A list of normals, at unit length. */
function* unitFloats(source: GltfSource, index: unknown): Steps<GltfNumbers<Float32Array> | null> {
  const read = yield* floatsSteps(source, index);
  if (read?.width === 3) yield* unitNormals(read.values);
  return read;
}

/** The lists a skeleton changes. */
const POSED: ReadonlySet<string> = new Set(['POSITION', 'NORMAL']);

/** The lists one shape is drawn from, each as the shape shows it. */
interface ShapeLists {
  positions: GltfNumbers<Float32Array>;
  normals: GltfNumbers<Float32Array> | null;
  uvs: GltfNumbers<Float32Array> | null;
  colors: GltfNumbers<Float32Array> | null;
  /** The corners of its triangles. Absent: its points, three by three. */
  drawn: Uint32Array | undefined;
}

/** The lists as a mesh of the model; one it does not have is left out. */
function meshOf({ positions, normals, uvs, colors, drawn }: ShapeLists, material: number): TwinMesh {
  return {
    positions: positions.values,
    ...(normals ? { normals: normals.values } : {}),
    ...(uvs ? { uvs: uvs.values } : {}),
    ...(colors ? { colors: { values: colors.values, width: colors.width as 3 | 4 } } : {}),
    ...(drawn ? { indices: drawn } : {}),
    material,
  };
}

/** Reads the shapes of one model. `spend` is asked for each list that is copied, not for one that is shared. */
export function meshReader(source: GltfSource, materialOf: (index: number) => number, spend: (numbers: number) => void): (shape: Shape) => Steps<TwinMesh> {
  const poseOf = poseReader(source, spend);
  /** By accessor, read for any shape that changes nothing in it; normals apart, as they are brought to unit length. */
  const lists = new Map<unknown, GltfNumbers<Float32Array> | null>();
  const directions = new Map<unknown, GltfNumbers<Float32Array> | null>();
  const corners = new Map<unknown, GltfNumbers<Uint32Array> | null>();

  function* listOf<T>(known: Map<unknown, T>, index: unknown, shared: boolean, read: () => Steps<T>): Steps<T> {
    if (shared && known.has(index)) return known.get(index)!;
    spend(accessorNumbers(gltfEntry(source.accessors, index)) ?? 0);
    const made = yield* read();
    if (shared) known.set(index, made);
    return made;
  }

  /** The corners of a primitive's triangles, each one of its `count` points. Undefined: its points make them, three by three. */
  function* drawnCorners(primitive: Shape['primitive'], count: number): Steps<Uint32Array | undefined> {
    const indices = primitive.indices === undefined ? null : yield* listOf(corners, primitive.indices, true, () => wholesSteps(source, primitive.indices));
    if (primitive.indices !== undefined && !indices) throw new ModelRefused('malformed');
    const plain = primitive.mode === undefined || primitive.mode === TRIANGLES;
    const drawn = plain ? indices?.values : yield* cornersSteps(primitive.mode, indices?.count ?? count, (at) => indices?.values[at] ?? at);
    if (drawn?.some((corner) => corner >= count)) throw new ModelRefused('malformed');
    return drawn;
  }

  return function* ({ primitive, moves, moved, posed }) {
    const attributes = isObject(primitive.attributes) ? primitive.attributes : {};
    /** Whether a list stays as the file has it. */
    const kept = (name: string): boolean => !moved.has(name) && (posed === null || !POSED.has(name));
    const positions = yield* listOf(lists, attributes.POSITION, kept('POSITION'), () => floatsSteps(source, attributes.POSITION));
    if (!positions || positions.width !== 3) throw new ModelRefused('malformed');
    const { count } = positions;
    const drawn = yield* drawnCorners(primitive, count);

    /** An attribute that has one entry per position, in one of the allowed widths. */
    function* attribute(name: string, widths: readonly number[], known = lists, read = floatsSteps): Steps<GltfNumbers<Float32Array> | null> {
      const index = attributes[name];
      const found = index === undefined ? null : yield* listOf(known, index, kept(name), () => read(source, index));
      return found && found.count === count && widths.includes(found.width) ? found : null;
    }
    const normals = yield* attribute('NORMAL', [3], directions, kept('NORMAL') ? unitFloats : floatsSteps);
    const uvs = yield* attribute('TEXCOORD_0', [2]);
    const colors = yield* attribute('COLOR_0', [3, 4]);
    for (const [name, list] of [['POSITION', positions], ['NORMAL', normals], ['COLOR_0', colors]] as const) {
      if (list && moved.has(name)) yield* addMorphs(source, moves, name, list, spend);
    }
    if (posed !== null) yield* applyPose(source, attributes, yield* poseOf(posed), positions, normals, spend);
    if (normals && !kept('NORMAL')) yield* unitNormals(normals.values);
    return meshOf({ positions, normals, uvs, colors, drawn }, materialOf(typeof primitive.material === 'number' ? primitive.material : -1));
  };
}
