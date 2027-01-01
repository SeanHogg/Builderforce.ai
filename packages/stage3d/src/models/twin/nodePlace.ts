/** Where the nodes of a glTF document stand: each in the one above it, and each in the whole scene. */

import { Matrix4, Quaternion, Vector3 } from 'three';
import { numbers, type GltfObject } from '../mesh/gltfDocument';
import { nodeChildren } from '../mesh/gltfTriangles';
import type { TwinNode } from './twinModel';

/** A node's own place. glTF gives it as parts or as a matrix; either way it is kept as parts. */
export function nodePlace(node: GltfObject): Pick<TwinNode, 'position' | 'rotation' | 'scale'> {
  if (!Array.isArray(node.matrix)) {
    return {
      position: [...numbers(node.translation, 3, [0, 0, 0])] as TwinNode['position'],
      rotation: [...numbers(node.rotation, 4, [0, 0, 0, 1])] as TwinNode['rotation'],
      scale: [...numbers(node.scale, 3, [1, 1, 1])] as TwinNode['scale'],
    };
  }
  const position = new Vector3();
  const rotation = new Quaternion();
  const scale = new Vector3();
  new Matrix4().fromArray([...numbers(node.matrix, 16, new Matrix4().elements)]).decompose(position, rotation, scale);
  return { position: position.toArray(), rotation: rotation.toArray() as TwinNode['rotation'], scale: scale.toArray() };
}

/**
 * Each node's place in the scene that starts from these roots, worked out when it is first asked for. Each node has one parent at most.
 * One outside the scene stands at its origin, as the room has it (`packedNodes.ts`).
 */
export function scenePlaces(nodes: readonly GltfObject[], roots: readonly number[]): (index: number) => Matrix4 {
  const starts = new Set(roots);
  const parents = new Map(nodes.flatMap((node, parent) => nodeChildren(node).map((child) => [child, parent] as const)));
  const known = new Map<number, Matrix4>();
  return (index) => {
    const above: number[] = [];
    let at: number | undefined = index;
    while (at !== undefined && !known.has(at)) {
      above.push(at);
      at = parents.get(at);
    }
    if (at === undefined && !starts.has(above.at(-1)!)) return new Matrix4();
    let place = at === undefined ? new Matrix4() : known.get(at)!;
    for (let node = above.pop(); node !== undefined; node = above.pop()) {
      const { position, rotation, scale } = nodePlace(nodes[node] ?? {});
      place = place.clone().multiply(new Matrix4().compose(new Vector3(...position), new Quaternion(...rotation), new Vector3(...scale)));
      known.set(node, place);
    }
    return place;
  };
}
