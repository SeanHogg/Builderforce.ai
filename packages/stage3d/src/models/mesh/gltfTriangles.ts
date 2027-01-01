/** A glTF document as plain triangles, for a preview: every node's placement applied, no materials and no names. */

import { MODEL_LIMITS } from '../modelLimits';
import { readGlb } from './glbContainer';
import { gltfEntry, gltfList, gltfSource, isObject, readFloats, readWholes, triangleCorners, type GltfObject } from './gltfDocument';
import { IDENTITY, multiply, nodeMatrix, transformPoint, type Matrix } from './matrix';
import type { GeometryTriangle } from './triangles';

/** The nodes the document's own scene starts from; a document without a scene starts from every node no other names. */
export function sceneRoots(document: GltfObject): number[] {
  const scene = gltfEntry(gltfList(document, 'scenes'), document.scene ?? 0);
  if (Array.isArray(scene?.nodes)) return (scene.nodes as unknown[]).filter((index): index is number => typeof index === 'number');
  const nodes = gltfList(document, 'nodes');
  const children = new Set(nodes.flatMap(nodeChildren));
  return nodes.map((_, index) => index).filter((index) => !children.has(index));
}

/** The nodes directly under a node. */
export const nodeChildren = (node: GltfObject): number[] =>
  Array.isArray(node.children) ? (node.children as unknown[]).filter((index): index is number => typeof index === 'number') : [];

/**
 * Read a parsed glTF document, as many triangles as a model may have. A buffer that lives in another file is not fetched: that is the
 * caller's decision, not this one's.
 */
function documentTriangles(document: GltfObject, bin: Uint8Array | null): GeometryTriangle[] {
  const source = gltfSource(document, bin);
  const meshes = gltfList(document, 'meshes');
  const nodes = gltfList(document, 'nodes');
  const triangles: GeometryTriangle[] = [];
  const full = (): boolean => triangles.length >= MODEL_LIMITS.triangles;

  const emit = (mesh: GltfObject | undefined, matrix: Matrix): void => {
    for (const primitive of Array.isArray(mesh?.primitives) ? mesh.primitives as unknown[] : []) {
      if (full()) return;
      if (!isObject(primitive)) continue;
      const positions = readFloats(source, isObject(primitive.attributes) ? primitive.attributes.POSITION : undefined);
      const indices = primitive.indices === undefined ? null : readWholes(source, primitive.indices);
      if (!positions || positions.width !== 3 || (primitive.indices !== undefined && !indices)) continue;
      const { values, count } = positions;
      const corners = triangleCorners(primitive.mode, indices?.count ?? count, (at) => indices?.values[at] ?? at);
      const corner = (index: number): [number, number, number] => transformPoint(matrix, [values[index * 3]!, values[index * 3 + 1]!, values[index * 3 + 2]!]);
      for (let at = 0; at < corners.length && !full(); at += 3) {
        const [a, b, c] = [corners[at]!, corners[at + 1]!, corners[at + 2]!];
        if (Math.max(a, b, c) < count) triangles.push({ vertices: [corner(a), corner(b), corner(c)] });
      }
    }
  };

  // A model is routinely a tree of parts positioned by their nodes; reading the primitives alone piles every part at the origin.
  const visited = new Set<number>();
  const pending = sceneRoots(document).reverse().map((index) => ({ index, parent: IDENTITY }));
  for (let next = pending.pop(); next && !full(); next = pending.pop()) {
    const node = nodes[next.index];
    if (!node || visited.has(next.index)) continue;
    visited.add(next.index);
    const matrix = multiply(next.parent, nodeMatrix(node));
    emit(gltfEntry(meshes, node.mesh), matrix);
    for (const child of nodeChildren(node).reverse()) pending.push({ index: child, parent: matrix });
  }
  return triangles;
}

/** A glTF document's JSON, or null when it is not one. */
export function gltfJson(text: string): GltfObject | null {
  try {
    const document: unknown = JSON.parse(text);
    return isObject(document) ? document : null;
  } catch (error) {
    // Not JSON is an answer here, not a fault: the caller says "unreadable" in its own way.
    if (error instanceof SyntaxError) return null;
    throw error;
  }
}

/** Read a glTF document's triangles, with every node's placement applied. */
export function parseGltf(json: string, binaryChunk: ArrayBuffer | null = null): GeometryTriangle[] {
  const document = gltfJson(json);
  return document ? documentTriangles(document, binaryChunk && new Uint8Array(binaryChunk)) : [];
}

/** Split a GLB container into its JSON and binary chunks, then read it as glTF. */
export function parseGlb(data: ArrayBuffer): GeometryTriangle[] {
  const parts = readGlb(data);
  const document = parts && gltfJson(parts.json);
  return document ? documentTriangles(document, parts.bin) : [];
}
