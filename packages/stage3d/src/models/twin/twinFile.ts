/** What our own block in a GLB (`extras.builderforce`) looks like: the one place the exporter and the importer agree on. */

import { gltfEntry, gltfList, isObject, type GltfObject } from '../mesh/gltfDocument';
import type { TwinDocument, TwinPiece } from './twinDocument';
import type { TwinModel } from './twinModel';

/** The key under a scene's or a node's `extras`. */
export const TWIN_EXTRAS = 'builderforce';
export const TWIN_FORMAT = 'builderforce-twin';
/** Raised when an older reader would misread the file. It then opens as a plain model. */
export const TWIN_VERSION = 1;

/** On the scene: everything that is not a thing standing somewhere. */
export interface TwinSceneExtras extends Omit<TwinDocument, 'pieces' | 'models'> {
  format: typeof TWIN_FORMAT;
  version: number;
  models: Pick<TwinModel, 'id' | 'name' | 'size'>[];
}

/** On a node: which part of the twin it is. `order` is the piece's place in the list, which the tree does not keep. */
export type TwinNodeExtras = { level: string } | { piece: TwinPiece; order: number } | { model: string };

/** Our own block on a scene or a node of a file, or null. What is in it is not checked. */
export const twinExtrasOf = (thing: GltfObject | undefined): GltfObject | null =>
  (isObject(thing?.extras) && isObject(thing.extras[TWIN_EXTRAS]) ? thing.extras[TWIN_EXTRAS] : null);

/** The ids of the embedded models a scene of ours lists. */
export const modelIdsIn = (raw: GltfObject): ReadonlySet<unknown> =>
  new Set((Array.isArray(raw.models) ? raw.models as unknown[] : []).filter(isObject).map(({ id }) => id).filter((id) => typeof id === 'string'));

/** The block that says a document holds an arrangement of ours. `readable`: this version can read it, else a newer one wrote it. */
export function twinSceneIn(document: GltfObject): { raw: GltfObject; readable: boolean } | null {
  const raw = twinExtrasOf(gltfEntry(gltfList(document, 'scenes'), document.scene ?? 0));
  return raw?.format === TWIN_FORMAT && typeof raw.version === 'number' ? { raw, readable: raw.version <= TWIN_VERSION } : null;
}
