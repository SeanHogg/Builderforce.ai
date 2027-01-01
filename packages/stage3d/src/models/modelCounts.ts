/**
 * COUNTING WHAT A glTF SCENE DRAWS, from its JSON alone: its nodes, each mesh as often as it is shown, and which of it belongs to a
 * model embedded in a file of ours. An import counts with these, and an export counts its own tree by the same rules.
 */

import {
  cornersOf, gltfEntry, isObject, pointsOf, primitivesOf, triangleCountOf, TRIANGLES, type GltfObject, type GltfSource,
} from './mesh/gltfDocument';
import { nodeChildren } from './mesh/gltfTriangles';
import { STEP_ITEMS, type Steps } from './mesh/steps';
import { ModelRefused, withinModelLimit } from './modelLimits';
import { twinExtrasOf } from './twin/twinFile';

/** The instancing lists that change what is drawn. Any other one is the author's own and is not read. */
export const INSTANCE_LISTS = ['TRANSLATION', 'ROTATION', 'SCALE', '_COLOR_0'] as const;

/** The instancing lists of a node that are read: those that change what is drawn, else the first one, which still says how many copies there are. */
function instanceLists(lists: GltfObject): GltfObject | null {
  const known = INSTANCE_LISTS.filter((name) => lists[name] !== undefined);
  if (known.length) return Object.fromEntries(known.map((name) => [name, lists[name]]));
  for (const name in lists) return { [name]: lists[name] };
  return null;
}

const instancing = new WeakMap<GltfObject, GltfObject | null>();

/** The lists that say where each copy of a node's mesh stands, or null for a node without GPU instancing. Looked up once: a file may name any number of them. */
export function instancingOf(node: GltfObject): GltfObject | null {
  const known = instancing.get(node);
  if (known !== undefined) return known;
  const extension = isObject(node.extensions) ? node.extensions.EXT_mesh_gpu_instancing : undefined;
  const lists = isObject(extension) && isObject(extension.attributes) ? instanceLists(extension.attributes) : null;
  instancing.set(node, lists);
  return lists;
}

/** How many copies of its mesh GPU instancing has a node draw, or null for a node that draws it itself. Each list must say as many. */
export function copiesOf(source: GltfSource, node: GltfObject): number | null {
  const counts = Object.values(instancingOf(node) ?? {}).map((accessor) => Number(gltfEntry(source.accessors, accessor)?.count) || 0);
  const first = counts[0];
  if (first === undefined) return null;
  if (counts.some((count) => count !== first)) throw new ModelRefused('malformed');
  return first;
}

/**
 * How many containers stand alone around all the rest, from a lone root inward. Storing, placing and exporting a model each put some
 * around it, so they are not parts of it.
 */
export function containersAround<Node>(roots: readonly Node[], childrenOf: (node: Node) => readonly Node[], draws: (node: Node) => boolean): number {
  let count = 0;
  for (let level = roots; level.length === 1 && !draws(level[0]!); level = childrenOf(level[0]!)) count += 1;
  return count;
}

/** The same for nodes of a document, without those `skip` leaves out. */
export const containersOf = ({ nodes }: GltfSource, roots: readonly number[], skip: (node: GltfObject) => boolean = () => false): number => containersAround(
  roots, (index) => nodeChildren(nodes[index] ?? {}).filter((child) => !skip(nodes[child] ?? {})), (index) => nodes[index]?.mesh !== undefined,
);

/**
 * How many parts a node's mesh adds to the node itself, for an import and for an export alike: each copy has every primitive as a part
 * of its own; without copies the first primitive is the node's own shape.
 */
export const partsBeside = (primitives: number, copies: number | null): number => (copies === null ? Math.max(0, primitives - 1) : primitives * copies);

/** A primitive's morph targets, as the file lists them: one that is not an object moves nothing. */
export const targetsOf = (primitive: GltfObject): readonly unknown[] => (Array.isArray(primitive.targets) ? primitive.targets as unknown[] : []);

/** A node the scene uses. */
export interface UsedNode {
  index: number;
  node: GltfObject;
  /** One for a root, one more for each node above it. */
  depth: number;
  /** The node of the embedded model it belongs to, or null. */
  body: number | null;
}

/**
 * The nodes the scene really uses. `models`: the ids of the models embedded in a file of ours; what hangs under a node that shows one
 * belongs to it, also when the same model is shown twice. Each node has one parent, so a walk from the roots ends.
 */
export function usedNodes(nodes: readonly GltfObject[], roots: readonly number[], models: ReadonlySet<unknown>): UsedNode[] {
  const used: UsedNode[] = [];
  const pending = roots.map((index) => ({ index, depth: 1, body: null as number | null }));
  for (let next = pending.pop(); next; next = pending.pop()) {
    const node = nodes[next.index]!;
    const shows = models.size > 0 && models.has(twinExtrasOf(node)?.model);
    used.push({ ...next, node, body: shows ? null : next.body });
    for (const index of nodeChildren(node)) pending.push({ index, depth: next.depth + 1, body: shows ? next.index : next.body });
  }
  return used;
}

/** The vertices one use of a primitive places: its own, and as many again for each morph target, which is work even when it is empty. */
function verticesOf(source: GltfSource, primitive: GltfObject): number {
  const points = pointsOf(source, primitive);
  return points + Math.max(1, points) * targetsOf(primitive).length;
}

export interface SceneCounts {
  triangles: number;
  vertices: number;
  nodes: number;
  depth: number;
  /** Something the file lists draws no triangle. */
  skipped: boolean;
}

/** What one use of a mesh adds to a scene. */
export interface MeshCounts extends Pick<SceneCounts, 'triangles' | 'vertices' | 'skipped'> {
  primitives: number;
  /** It has morph targets. */
  moves: boolean;
  /** The primitives that draw a triangle. */
  drawn: number;
}

/** Each mesh of a document counted once, however many nodes show it. */
export function* countMeshes(source: GltfSource): Steps<readonly MeshCounts[]> {
  const meshes: MeshCounts[] = [];
  let looked = 0;
  for (const mesh of source.meshes) {
    const primitives = primitivesOf(mesh);
    const counts: MeshCounts = { primitives: primitives.length, drawn: 0, moves: false, triangles: 0, vertices: 0, skipped: false };
    meshes.push(counts);
    for (const primitive of primitives) {
      const triangles = triangleCountOf(primitive.mode, cornersOf(source, primitive));
      if (triangles > 0) counts.drawn += 1;
      counts.triangles += triangles;
      counts.vertices += verticesOf(source, primitive);
      counts.moves ||= targetsOf(primitive).length > 0;
      counts.skipped ||= typeof primitive.mode === 'number' && primitive.mode < TRIANGLES;
      looked += 1;
      if (looked % STEP_ITEMS === 0) yield;
    }
  }
  return meshes;
}

/**
 * Count what the used nodes draw, with every copy a part. A primitive without a triangle is no part, but what the file lists is given
 * to `judge` too, as soon as it is reached. Each embedded model is held to one model's limit, as where it is read (`readModelParts`).
 */
export function* countScene(
  source: GltfSource, used: readonly UsedNode[], judge: (nodes: number) => void, meshes: readonly MeshCounts[],
): Steps<SceneCounts> {
  const counts: SceneCounts = { triangles: 0, vertices: 0, nodes: used.length, depth: 0, skipped: false };
  const inBodies = new Map<number, number>();
  let written = used.length;
  for (const [at, { node, depth, body }] of used.entries()) {
    const mesh = typeof node.mesh === 'number' ? meshes[node.mesh] : undefined;
    const copies = copiesOf(source, node);
    const beside = partsBeside(mesh?.drawn ?? 0, copies);
    written += partsBeside(mesh?.primitives ?? 0, null);
    judge(written);
    counts.nodes += beside;
    counts.depth = Math.max(counts.depth, depth);
    if (body !== null) inBodies.set(body, (inBodies.get(body) ?? 0) + 1 + beside);
    counts.triangles += (mesh?.triangles ?? 0) * Math.max(1, copies ?? 1);
    counts.vertices += (mesh?.vertices ?? 0) * Math.max(1, copies ?? 1);
    counts.skipped ||= mesh?.skipped ?? false;
    if (at % STEP_ITEMS === STEP_ITEMS - 1) yield;
  }
  const shown = (node: GltfObject): boolean => twinExtrasOf(node)?.model !== undefined;
  for (const [body, parts] of inBodies) withinModelLimit('nodes', parts - containersOf(source, nodeChildren(source.nodes[body]!), shown));
  return counts;
}
