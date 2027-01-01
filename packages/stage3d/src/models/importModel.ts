/**
 * IMPORTING A MODEL: bytes in; out comes a three tree that stands upright at its real size, what the person should know before
 * placing it, and, for a file this engine exported, the arrangement it holds. Everything wrong is a `ModelRefused`.
 */

import type { Group, Object3D } from 'three';
import { clone as cloneWithBones } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { MeshFormat } from '@builderforce/creation-canvas-contract';
import { loadPackedGlb } from './gltfScene';
import { finishInSlices, type Steps } from './mesh/steps';
import { atRest, disposeModel, modelRest, type ModelRest } from './modelObject';
import { isOutOfMemory, ModelRefused, withinModelLimit, type ModelWarning } from './modelLimits';
import { openModelSteps, type ModelFile, type ModelUnit, type OpenAs, type OpenedModel } from './openModel';
import { packedGlb } from './packedGlb';
import type { TwinDocument } from './twin/twinDocument';
import type { TwinModel } from './twin/twinModel';
import { twinModelBuilder, twinModelObject } from './twin/twinModelObject';
import { readModelParts } from './twin/twinModelRead';
import { readTwinSteps } from './twin/twinRead';

export interface ModelReport {
  format: MeshFormat;
  bytes: number;
  /** Width × height × depth in metres, as it stands at scale 1. */
  size: [number, number, number];
  unit: ModelUnit;
  triangles: number;
  nodes: number;
  /** Its parts when it stands as one piece (`MODEL_LIMITS.nodes`), which an office of ours may exceed. */
  partsAsOne: number;
  /** Why an office of ours may not stand as one piece, or null. */
  overAsPiece: ModelRefused | null;
  textures: number;
  /** The names of models an office was opened without, because they are too much for it. To be told before it is used. */
  left: string[];
  warnings: ModelWarning[];
}

export interface ImportedModel {
  /** Upright, in metres, centred on its origin and standing on y = 0. */
  object: Group;
  /** Another copy of `object` to stand elsewhere. It shares the geometry and materials, which `dispose` frees for all of them. */
  instance: () => Object3D;
  report: ModelReport;
  /** The file carried no materials, so the host may paint it. */
  paintable: boolean;
  /** The levels, layers and pieces of a file exported from here; null for any other file, and for one read `asPiece`. */
  twin: TwinDocument | null;
  dispose: () => void;
}

const reportOf = ({ format, unit, facts, left }: OpenedModel, bytes: number, { size }: ModelRest, more: Iterable<ModelWarning> = []): ModelReport => ({
  format, bytes, size, unit, triangles: facts.triangles, nodes: facts.nodes, partsAsOne: facts.partsAsOne, overAsPiece: facts.overAsPiece, textures: facts.textures,
  left, warnings: [...new Set([...facts.warnings, ...more])],
});

/** Refuse a file that may be opened as an office but is more than one piece of a room may be. */
export function withinOnePiece({ partsAsOne, overAsPiece }: Pick<ModelReport, 'partsAsOne' | 'overAsPiece'>): void {
  if (overAsPiece) throw overAsPiece;
  withinModelLimit('nodes', partsAsOne);
}

interface ImportOptions {
  signal?: AbortSignal;
  /** It is to stand as one piece, so an arrangement it holds is not read (`twin` is null). */
  asPiece?: boolean;
  /** It was accepted before and is only shown again, so no newer and tighter limit takes it away. */
  stored?: boolean;
  /** Told how many pixels its pictures keep in memory before any is decoded, and waited for. What it throws ends the import. */
  admit?: (pixels: number) => void | Promise<void>;
}

/** THE ONE PLACE where a model that is within every limit, and still more than the memory there is, is told as that. */
async function withinMemory<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    throw isOutOfMemory(error) ? new ModelRefused('out-of-memory', {}, { cause: error }) : error;
  }
}

/**
 * Import a model file, letting the page draw and answer meanwhile. Once `signal` aborts, the work ends and its reason is thrown. An
 * office that is too much opens without the models that make it so (`report.left`).
 */
export const importModel = (file: ModelFile, options: ImportOptions = {}): Promise<ImportedModel> => withinMemory(importing(file, options));

async function importing(file: ModelFile, { signal, asPiece = false, stored = false, admit }: ImportOptions): Promise<ImportedModel> {
  const opened = await finishInSlices(openModelSteps(file, { asPiece, stored, leaveOut: true }), signal);
  await admit?.(opened.facts.pixels);
  signal?.throwIfAborted();
  const { content } = opened;
  // Read first: a broken arrangement is refused before its geometry is built.
  const { twin, warnings } = content.kind === 'gltf' && !asPiece ? await finishInSlices(readTwinSteps(content.source), signal) : { twin: null, warnings: [] };
  const loaded = content.kind === 'gltf'
    ? await loadPackedGlb(await finishInSlices(packedGlb(content.source, content.roots), signal), signal) : twinModelObject(content.parts);
  try {
    const rest = await finishInSlices(modelRest(loaded, opened.fit), signal);
    const object = atRest(loaded, rest);
    return {
      object, twin, report: reportOf(opened, file.data.byteLength, rest, warnings), paintable: content.kind === 'mesh',
      // A plain `clone()` would leave a skinned mesh tied to the first one's bones.
      instance: () => cloneWithBones(object),
      dispose: () => disposeModel(object),
    };
  } catch (error) {
    disposeModel(loaded);
    throw error;
  }
}

interface ReadTwinModel {
  model: TwinModel;
  report: ModelReport;
}

/**
 * Read a model file as plain data, to embed it in a twin (`TwinDocument.models`). Drawn there, it looks as `importModel` shows it. The
 * page draws and answers meanwhile. Once `signal` aborts, the work ends and its reason is thrown. `stored`, `asPiece`: see `importModel`.
 */
export const readTwinModelInSlices = (
  file: ModelFile, as: { id: string; name: string }, { signal, ...judged }: { signal?: AbortSignal; stored?: boolean; asPiece?: boolean } = {},
): Promise<ReadTwinModel> => withinMemory(finishInSlices(twinModelSteps(file, as, judged), signal));

export function* twinModelSteps(file: ModelFile, as: { id: string; name: string }, judged?: OpenAs): Steps<ReadTwinModel> {
  const opened = yield* openModelSteps(file, judged);
  const { content } = opened;
  const warnings = new Set<ModelWarning>();
  const parts = content.kind === 'gltf' ? yield* readModelParts(content.source, content.roots, (warning) => { warnings.add(warning); }) : content.parts;
  const measured = yield* twinModelBuilder(parts)();
  let rest: ModelRest;
  try {
    rest = yield* modelRest(measured, opened.fit);
  } finally {
    disposeModel(measured);
  }
  const { position, scale, size } = rest;
  return {
    model: {
      ...as, size, meshes: parts.meshes, materials: parts.materials, images: parts.images,
      // One node above the rest puts the model at rest, so a piece only has to place it.
      nodes: [
        { name: as.name, parent: null, position, rotation: [0, 0, 0, 1], scale: [scale, scale, scale] },
        ...parts.nodes.map((node) => ({ ...node, parent: node.parent === null ? 0 : node.parent + 1 })),
      ],
    },
    report: reportOf(opened, file.data.byteLength, rest, warnings),
  };
}
