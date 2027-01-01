/** A glTF document as plain triangles, for a preview: every node's placement applied, no materials and no names. */

import { MODEL_LIMITS, ModelRefused, readingBudget } from '../modelLimits';
import { readGlb, type GlbParts } from './glbContainer';
import {
  accessorNumbers, cornersSteps, drawnPrimitives, floatsSteps, gltfEntry, gltfList, gltfSource, isObject, wholesSteps, type GltfNumbers, type GltfObject,
  type GltfSource,
} from './gltfDocument';
import { gltfJsonSteps } from './gltfStructure';
import { IDENTITY, multiply, nodeMatrix, transformPoint, type Matrix } from './matrix';
import { finish, STEP_ITEMS, type Steps } from './steps';
import { listed, type GeometryTriangle, type TakeTriangle } from './triangles';

/** The nodes the document's own scene starts from; a document without a scene starts from every node no other names. */
export function sceneRoots(document: GltfObject): readonly number[] {
  const scene = gltfEntry(gltfList(document, 'scenes'), document.scene ?? 0);
  if (Array.isArray(scene?.nodes)) return scene.nodes as number[];
  const nodes = gltfList(document, 'nodes');
  const children = new Set(nodes.flatMap(nodeChildren));
  return nodes.map((_, index) => index).filter((index) => !children.has(index));
}

/** The nodes directly under a node. */
export const nodeChildren = (node: GltfObject): readonly number[] => (Array.isArray(node.children) ? node.children as number[] : []);

/** A primitive's points, and the three of them each of its triangles takes. */
interface Shape {
  values: Float32Array;
  corners: Uint32Array;
}

/** Reads each mesh once, however many nodes show it: the primitives that draw, as far as a model may have triangles. */
function shapeReader(source: GltfSource): (mesh: GltfObject) => Steps<readonly Shape[]> {
  const spend = readingBudget();
  const spendOn = (list: unknown): void => spend(accessorNumbers(gltfEntry(source.accessors, list)) ?? 0);
  const read = new Map<GltfObject, Shape[]>();
  /** By accessor: primitives often take their triangles from one list of points. */
  const points = new Map<unknown, GltfNumbers<Float32Array> | null>();

  function* pointsOf(list: unknown): Steps<GltfNumbers<Float32Array> | null> {
    const known = points.get(list);
    if (known !== undefined) return known;
    spendOn(list);
    const made = yield* floatsSteps(source, list);
    points.set(list, made);
    return made;
  }
  function* shapeOf(primitive: GltfObject): Steps<Shape | null> {
    const positions = yield* pointsOf(isObject(primitive.attributes) ? primitive.attributes.POSITION : undefined);
    spendOn(primitive.indices);
    const indices = primitive.indices === undefined ? null : yield* wholesSteps(source, primitive.indices);
    if (!positions || positions.width !== 3 || (primitive.indices !== undefined && !indices)) return null;
    const { values, count } = positions;
    return { values, corners: yield* cornersSteps(primitive.mode, indices?.count ?? count, (at) => indices?.values[at] ?? at) };
  }

  return function* (mesh) {
    const known = read.get(mesh);
    if (known) return known;
    const shapes: Shape[] = [];
    read.set(mesh, shapes);
    let corners = 0;
    for (const primitive of drawnPrimitives(source, mesh)) {
      if (corners >= MODEL_LIMITS.triangles * 3) break;
      const shape = yield* shapeOf(primitive);
      if (!shape) continue;
      shapes.push(shape);
      corners += shape.corners.length;
    }
    return shapes;
  };
}

/** Hands each triangle to `take`, until that has enough or as much work was done as a model may ask for. */
function* walkTriangles(source: GltfSource, take: TakeTriangle): Steps<void> {
  const { meshes, nodes } = source;
  const shapesOf = shapeReader(source);
  let walked = 0;

  function* emit(mesh: GltfObject, matrix: Matrix): Steps<boolean> {
    for (const { values, corners } of yield* shapesOf(mesh)) {
      const corner = (index: number): [number, number, number] => transformPoint(matrix, [values[index * 3]!, values[index * 3 + 1]!, values[index * 3 + 2]!]);
      for (let at = 0; at < corners.length; at += 3) {
        // A triangle that cannot be drawn was work as well.
        walked += 3;
        if (walked > MODEL_LIMITS.vertices) return false;
        if (walked % (STEP_ITEMS * 3) === 0) yield;
        const [a, b, c] = [corners[at]!, corners[at + 1]!, corners[at + 2]!];
        if (Math.max(a, b, c) * 3 < values.length && !take({ vertices: [corner(a), corner(b), corner(c)] })) return false;
      }
    }
    return true;
  }

  // A model is routinely a tree of parts positioned by their nodes; reading the primitives alone piles every part at the origin.
  const visited = new Set<number>();
  const pending = [...sceneRoots(source.document)].reverse().map((index) => ({ index, parent: IDENTITY }));
  // An office of ours may have more nodes than one model.
  for (let next = pending.pop(); next && visited.size < MODEL_LIMITS.fileNodes; next = pending.pop()) {
    const node = nodes[next.index];
    if (!node || visited.has(next.index)) continue;
    visited.add(next.index);
    const matrix = multiply(next.parent, nodeMatrix(node));
    const mesh = gltfEntry(meshes, node.mesh);
    if (mesh && !(yield* emit(mesh, matrix))) return;
    for (const child of [...nodeChildren(node)].reverse()) pending.push({ index: child, parent: matrix });
  }
}

/**
 * Hand over a glTF document's triangles with every node's placement applied, as much of it as a model may have. A buffer that lives in
 * another file is not fetched: that is the caller's decision, not this one's.
 */
export function* gltfTriangles({ json, bin }: GlbParts, take: TakeTriangle): Steps<void> {
  try {
    const document = yield* gltfJsonSteps(json);
    if (document) yield* walkTriangles(gltfSource(document, bin), take);
  } catch (error) {
    // Too much to read: a preview shows what fits. Opening the model is where the person is told why it is refused.
    if (!(error instanceof ModelRefused)) throw error;
  }
}

/** A glTF document from its text at once (`gltfJsonSteps`). */
export const gltfJson = (json: string): GltfObject | null => finish(gltfJsonSteps(json));

/** Read a glTF document's triangles at once. */
export const parseGltf = (json: string, binaryChunk: ArrayBuffer | null = null): GeometryTriangle[] =>
  listed((take) => gltfTriangles({ json, bin: binaryChunk && new Uint8Array(binaryChunk) }, take));

/** Split a GLB container into its JSON and binary chunks, then read it as glTF. */
export function parseGlb(data: ArrayBuffer): GeometryTriangle[] {
  const parts = readGlb(data);
  return parts ? listed((take) => gltfTriangles(parts, take)) : [];
}
