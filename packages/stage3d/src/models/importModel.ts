/**
 * IMPORTING A MODEL: bytes in; out comes a three tree that stands upright at its real size, what the person should know before
 * placing it, and, for a file this engine exported, the arrangement it holds. Everything wrong is a `ModelRefused`.
 */

import type { Group, Object3D } from 'three';
import { clone as cloneWithBones } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { MeshFormat } from '@builderforce/creation-canvas-contract';
import { loadPackedGlb, packedGlb } from './gltfScene';
import { finish, finishInSlices, type Steps } from './mesh/steps';
import { atRest, disposeModel, modelRest, type ModelRest } from './modelObject';
import { withinModelLimit, type ModelWarning } from './modelLimits';
import { openModelSteps, type ModelFile, type ModelUnit, type OpenedModel } from './openModel';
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
  textures: number;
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
  /** The levels, layers and pieces of a file exported from here; null for any other file. */
  twin: TwinDocument | null;
  dispose: () => void;
}

const reportOf = ({ format, unit, facts }: OpenedModel, bytes: number, { size }: ModelRest, more: Iterable<ModelWarning> = []): ModelReport => ({
  format, bytes, size, unit, triangles: facts.triangles, nodes: facts.nodes, partsAsOne: facts.partsAsOne, textures: facts.textures,
  warnings: [...new Set([...facts.warnings, ...more])],
});

/** Refuse a file that may be opened as an office but has more parts than one piece of a room may. */
export const withinOnePiece = ({ partsAsOne }: Pick<ModelReport, 'partsAsOne'>): void => withinModelLimit('nodes', partsAsOne);

/**
 * Import a model file, letting the page draw and answer meanwhile. Once `signal` aborts, the work ends and its reason is thrown.
 * `asPiece`: it is to stand as one piece, whatever arrangement it holds.
 */
export async function importModel(file: ModelFile, { signal, asPiece = false }: { signal?: AbortSignal; asPiece?: boolean } = {}): Promise<ImportedModel> {
  const opened = await finishInSlices(openModelSteps(file), signal);
  if (asPiece) withinOnePiece(opened.facts);
  const { content } = opened;
  // Read first: a broken arrangement is refused before its geometry is built.
  const { twin, warnings } = content.kind === 'gltf' ? await finishInSlices(readTwinSteps(content.source), signal) : { twin: null, warnings: [] };
  const loaded = content.kind === 'gltf' ? await loadPackedGlb(packedGlb(content.source, content.roots)) : twinModelObject(content.parts);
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

/** Read a model file as plain data, to embed it in a twin (`TwinDocument.models`). Drawn there, it looks as `importModel` shows it. */
export const readTwinModel = (file: ModelFile, as: { id: string; name: string }): ReadTwinModel => finish(twinModelSteps(file, as));

/** The same, letting the page draw and answer meanwhile. Once `signal` aborts, the work ends and its reason is thrown. */
export const readTwinModelInSlices = (file: ModelFile, as: { id: string; name: string }, { signal }: { signal?: AbortSignal } = {}): Promise<ReadTwinModel> =>
  finishInSlices(twinModelSteps(file, as), signal);

function* twinModelSteps(file: ModelFile, as: { id: string; name: string }): Steps<ReadTwinModel> {
  const opened = yield* openModelSteps(file);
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
