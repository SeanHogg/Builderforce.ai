/**
 * WHAT A TWIN ABOUT TO BE WRITTEN ADDS UP TO, held to what an import of the file will hold it to (`withinFileTotals`): a file this
 * engine would refuse to open again is refused here, and told by the models that make it too much.
 */

import { Mesh, type Object3D, type Scene } from 'three';
import { imageHeader } from '../imageSize';
import { STEP_ITEMS, type Steps } from '../mesh/steps';
import { containersAround } from '../modelCounts';
import {
  largestNames, ModelRefused, pictureTotals, withinFileTotals, withinModelLimit, type FileTotals, type ModelRefusal, type PictureCount,
} from '../modelLimits';
import { objectsIn } from '../modelObject';
import { noteWay } from '../modelPictures';
import type { TwinDocument } from './twinDocument';
import { TWIN_EXTRAS, type TwinNodeExtras } from './twinFile';
import type { TwinModel, TwinTextureSlot } from './twinModel';

/** The slots whose pictures are colours; in any other one they are numbers. */
const COLOURED: ReadonlySet<string> = new Set<TwinTextureSlot>(['color', 'emissive']);

/** A model's pictures, each once for each way it is shown, as an import counts them (`checkImages`). */
function picturesOf({ images, materials }: TwinModel, total: PictureCount): void {
  const ways = new Map<unknown, Set<string>>();
  for (const { textures } of materials) {
    for (const [slot, { image, wrap, filter }] of Object.entries(textures)) noteWay(ways, image, JSON.stringify([wrap, filter, COLOURED.has(slot)]));
  }
  for (const [index, { bytes }] of images.entries()) {
    const size = imageHeader(bytes);
    if (!size) throw new ModelRefused('unreadable-texture');
    total.add(size, ways.get(index)?.size);
  }
}

/** One use of a model: how many triangles it draws. */
function trianglesOf({ nodes, meshes }: TwinModel): number {
  const each = meshes.map(({ positions, indices }) => (indices?.length ?? positions.length / 3) / 3);
  return nodes.reduce((sum, { mesh }) => sum + (mesh === undefined ? 0 : each[mesh] ?? 0), 0);
}

const pixelsOf = (model: TwinModel): number => {
  const total = pictureTotals();
  picturesOf(model, total);
  return total.pixels;
};

/** What to say instead when a whole file is too much, and by what to name its largest models. */
const AS_A_FILE: Partial<Record<ModelRefusal, { code: ModelRefusal; size: (model: TwinModel) => number }>> = {
  'too-many-nodes': { code: 'too-many-file-parts', size: ({ nodes }) => nodes.length },
  'too-many-triangles': { code: 'too-many-file-triangles', size: trianglesOf },
  'texture-too-large': { code: 'file-pictures-too-large', size: pixelsOf },
};

/** The one check, told by the pieces that show the largest models, as the person calls them. Without a model it is told as it is. */
function withinOneFile(totals: Partial<FileTotals>, { pieces, models }: TwinDocument): void {
  try {
    withinFileTotals(totals, 'file');
  } catch (error) {
    const told = error instanceof ModelRefused ? AS_A_FILE[error.code] : undefined;
    if (!told) throw error;
    const sizes = new Map(models.map((model) => [model.id, { name: model.name, size: told.size(model) }]));
    const subject = largestNames(pieces.flatMap(({ name, mesh }) => {
      const model = sizes.get(mesh ?? '');
      return model ? [{ name: name ?? model.name, size: model.size }] : [];
    }));
    throw subject ? new ModelRefused(told.code, { ...(error as ModelRefused).detail, subject }) : error;
  }
}

/** The parts of each embedded model where it is shown, as an import counts them. */
function partsInModel(body: Object3D): number {
  let parts = -1; // Nor is the body: it only places the model.
  for (const _ of objectsIn(body)) parts += 1;
  return parts;
}

/** Count the tree of a twin and refuse what could not be opened again. */
export function* checkTwinScene(scene: Scene, twin: TwinDocument): Steps<{ triangles: number; nodes: number }> {
  let triangles = 0;
  let vertices = 0;
  let nodes = -1; // The scene itself is not a node.
  let deepest = 0;
  const bodies: Object3D[] = [];
  for (const { object, depth } of objectsIn(scene)) {
    nodes += 1;
    deepest = Math.max(deepest, depth);
    if (object instanceof Mesh) {
      const { count } = object.geometry.getAttribute('position');
      vertices += count;
      triangles += (object.geometry.index?.count ?? count) / 3;
    }
    const ours = object.userData[TWIN_EXTRAS] as TwinNodeExtras | undefined;
    if (ours && 'model' in ours) bodies.push(object);
    if (nodes % STEP_ITEMS === STEP_ITEMS - 1) yield;
  }
  withinOneFile({ triangles, vertices, nodes, depth: deepest }, twin);
  for (const body of bodies) {
    withinModelLimit('nodes', partsInModel(body) - containersAround(body.children, ({ children }) => children, (object) => object instanceof Mesh));
    yield;
  }
  const pictures = pictureTotals();
  let images = 0;
  for (const model of twin.models) {
    picturesOf(model, pictures);
    images += model.images.length;
    yield;
  }
  withinOneFile({ images, pictures }, twin);
  if (triangles === 0) throw new ModelRefused('no-geometry');
  return { triangles, nodes };
}
