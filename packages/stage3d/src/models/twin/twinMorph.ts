/**
 * MORPH TARGETS AT REST. A plain model has no targets, so each is added to the shape as strongly as the file shows it by default: the
 * export then looks as the room draws the same file. Copies drawn as GPU instances take no weights there, and take none here.
 */

import { accessorNumbers, floatsSteps, gltfEntry, isObject, type GltfNumbers, type GltfObject, type GltfSource } from '../mesh/gltfDocument';
import { STEP_ITEMS, type Steps } from '../mesh/steps';
import { ModelRefused } from '../modelLimits';

const targetsOf = (primitive: GltfObject): GltfObject[] =>
  (Array.isArray(primitive.targets) ? primitive.targets as unknown[] : []).map((target) => (isObject(target) ? target : {}));

/** How strongly each of a primitive's targets counts: what the node says, else its mesh. Empty when none does. */
export function morphWeights(primitive: GltfObject, node: GltfObject, mesh: GltfObject | undefined): readonly number[] {
  const own = (list: unknown, at: number): number | undefined => {
    const weight: unknown = Array.isArray(list) ? list[at] : undefined;
    return typeof weight === 'number' && Number.isFinite(weight) ? weight : undefined;
  };
  const weights = targetsOf(primitive).map((_, at) => own(node.weights, at) ?? own(mesh?.weights, at) ?? 0);
  return weights.some((weight) => weight !== 0) ? weights : [];
}

/** Adds the weighted targets to one of the primitive's own lists, in place. A target with no data for it moves nothing. */
export function* addMorphs(
  source: GltfSource, primitive: GltfObject, weights: readonly number[], name: string, { values, width, count }: GltfNumbers<Float32Array>, spend: (numbers: number) => void,
): Steps<void> {
  const targets = targetsOf(primitive);
  for (const [at, weight] of weights.entries()) {
    const index = targets[at]?.[name];
    const accessor = gltfEntry(source.accessors, index);
    if (weight === 0 || index === undefined || (accessor && accessor.bufferView === undefined && !isObject(accessor.sparse))) continue;
    spend(accessorNumbers(accessor) ?? 0);
    const change = yield* floatsSteps(source, index);
    if (!change || change.count !== count || change.width !== width) throw new ModelRefused('malformed');
    for (let place = 0; place < values.length; place += 1) {
      if (place % STEP_ITEMS === STEP_ITEMS - 1) yield;
      values[place]! += change.values[place]! * weight;
    }
  }
}
