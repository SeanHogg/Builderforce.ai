/** What our own block in a GLB (`extras.builderforce`) looks like: the one place the exporter and the importer agree on. */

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
