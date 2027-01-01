/**
 * MORPH TARGETS AT REST. Nothing here plays an animation, so each target is added to the shape as strongly as the file shows it by
 * default, for the room and for an export alike. Copies drawn as GPU instances take no weights.
 */

import { accessorNumbers, drawnPrimitives, floatsSteps, gltfEntry, isObject, type GltfNumbers, type GltfObject, type GltfSource } from '../mesh/gltfDocument';
import { STEP_ITEMS, type Steps } from '../mesh/steps';
import { instancingOf, targetsOf } from '../modelCounts';
import { ModelRefused } from '../modelLimits';

/** The lists morph targets change. */
const MORPHED = ['POSITION', 'NORMAL', 'COLOR_0'] as const;
const COLOURS = 'COLOR_0';

/** A target that counts, and how strongly. */
interface Move {
  target: GltfObject;
  weight: number;
}

/** A primitive that is drawn, with the targets that count: none when nothing moves it. */
export interface ShownPrimitive {
  primitive: GltfObject;
  moves: readonly Move[];
  /** The names of the lists these targets say something about. */
  moved: ReadonlySet<string>;
}

const weightIn = (list: unknown, at: number): number | undefined => {
  const weight: unknown = Array.isArray(list) ? list[at] : undefined;
  return typeof weight === 'number' && Number.isFinite(weight) ? weight : undefined;
};

/** The primitive with the targets that count, each as strongly as the node says, else its mesh. Every target is looked at once. */
function* withMoves(still: ShownPrimitive, node: unknown, mesh: unknown): Steps<ShownPrimitive> {
  const moves: Move[] = [];
  const moved = new Set<string>();
  for (const [at, target] of targetsOf(still.primitive).entries()) {
    if (at % STEP_ITEMS === STEP_ITEMS - 1) yield;
    const weight = weightIn(node, at) ?? weightIn(mesh, at) ?? 0;
    if (weight === 0 || !isObject(target)) continue;
    moves.push({ target, weight });
    for (const name of MORPHED) if (target[name] !== undefined) moved.add(name);
  }
  return moves.length ? { primitive: still.primitive, moves, moved } : still;
}

function* shownWith(still: readonly ShownPrimitive[], node: unknown, mesh: unknown): Steps<readonly ShownPrimitive[]> {
  const parts: ShownPrimitive[] = [];
  for (const part of still) parts.push(yield* withMoves(part, node, mesh));
  return parts.some((part, at) => part !== still[at]) ? parts : still;
}

interface KnownMesh {
  /** What its mesh says, looked up once. */
  weights: unknown;
  still: readonly ShownPrimitive[];
  byDefault: readonly ShownPrimitive[];
  own: Map<string, readonly ShownPrimitive[]>;
  /** The most targets any of its primitives has: no weight after that many counts. */
  targets: number;
}

/**
 * Reads what a node shows of its mesh. A mesh is looked through once, and again only for weights of a node's own. Nodes that show it
 * alike are given the very same list.
 */
export function shownPrimitives(source: GltfSource): (node: GltfObject) => Steps<readonly ShownPrimitive[]> {
  const meshes = new Map<GltfObject, KnownMesh>();
  return function* (node) {
    const mesh = gltfEntry(source.meshes, node.mesh);
    if (!mesh) return [];
    let known = meshes.get(mesh);
    if (!known) {
      const { weights } = mesh;
      const still = drawnPrimitives(source, mesh).map((primitive): ShownPrimitive => ({ primitive, moves: [], moved: new Set() }));
      const targets = still.reduce((most, { primitive }) => Math.max(most, targetsOf(primitive).length), 0);
      known = { weights, still, byDefault: yield* shownWith(still, undefined, weights), own: new Map(), targets };
      meshes.set(mesh, known);
    }
    if (instancingOf(node)) return known.still;
    if (!Array.isArray(node.weights)) return known.byDefault;
    const weights = node.weights.slice(0, known.targets);
    const key = weights.join();
    const own = known.own.get(key) ?? (yield* shownWith(known.still, weights, known.weights));
    known.own.set(key, own);
    return own;
  };
}

/** Whether a target's list can be added to a shape's own. A colour may have three parts or four on either side, as for three. */
const fits = (name: string, width: number, own: number): boolean => width === own || (name === COLOURS && [width, own].every((parts) => parts === 3 || parts === 4));

/**
 * Adds the targets that count to one of the primitive's own lists, in place. A target with no data for it moves nothing. Three takes a
 * colour without an opacity as a fully opaque one, and leaves out an opacity the shape's own colours do not have.
 */
export function* addMorphs(
  source: GltfSource, moves: readonly Move[], name: string, { values, width, count }: GltfNumbers<Float32Array>, spend: (numbers: number) => void,
): Steps<void> {
  for (const [at, { target, weight }] of moves.entries()) {
    if (at % STEP_ITEMS === STEP_ITEMS - 1) yield;
    const index = target[name];
    const accessor = gltfEntry(source.accessors, index);
    if (index === undefined || (accessor && accessor.bufferView === undefined && !isObject(accessor.sparse))) continue;
    spend(accessorNumbers(accessor) ?? 0);
    const change = yield* floatsSteps(source, index);
    if (!change || change.count !== count || !fits(name, change.width, width)) throw new ModelRefused('malformed');
    for (let element = 0; element < count; element += 1) {
      if (element % STEP_ITEMS === STEP_ITEMS - 1) yield;
      for (let part = 0; part < width; part += 1) {
        values[element * width + part]! += (part < change.width ? change.values[element * change.width + part]! : 1) * weight;
      }
    }
  }
}
