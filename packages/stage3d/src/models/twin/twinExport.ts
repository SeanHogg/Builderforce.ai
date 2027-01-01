/**
 * EXPORTING A TWIN as one GLB: what may leave (`shareableTwin`), as a clean tree (`twinSceneSteps`), written by `GLTFExporter`. Any 3D
 * tool opens it as an ordinary model; importing it here gives back the same levels, layers, pieces, bindings and models.
 */

import { Mesh, type Object3D, type Scene } from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { withSoundRoomStructure } from '@builderforce/creation-canvas-contract';
import type { RoomPalette } from '../../room/roomSeating';
import { finishInSlices } from '../mesh/steps';
import { MODEL_LIMITS, ModelRefused, withinModelLimit } from '../modelLimits';
import { disposeModel } from '../modelObject';
import { containersAround } from '../modelPreflight';
import { slicedWriter } from './slicedWriter';
import { shareableTwin, type OmittedTwinPart, type TwinDocument } from './twinDocument';
import { TWIN_EXTRAS, type TwinNodeExtras } from './twinFile';
import { twinMaterialWriter } from './twinMaterialWriter';
import { twinSceneSteps } from './twinScene';

export interface ExportedTwin {
  /** The GLB file. */
  data: ArrayBuffer;
  /** What was left out, and why: for the person to read before the file goes anywhere. */
  omitted: OmittedTwinPart[];
  triangles: number;
  nodes: number;
}

/** How many of its largest models a file with too many parts names, for the person to choose what to take out. */
const NAMED = 3;

/** The pieces that show the largest models, as the person calls them. */
function largestModels({ pieces, models }: TwinDocument): string {
  const byId = new Map(models.map((model) => [model.id, model]));
  const shown = pieces.flatMap(({ name, mesh }) => {
    const model = byId.get(mesh ?? '');
    return model ? [{ name: name ?? model.name, parts: model.nodes.length }] : [];
  });
  return shown.sort((a, b) => b.parts - a.parts).slice(0, NAMED).map(({ name }) => name).join(', ');
}

/** The parts of each embedded model where it is shown, as an import counts them (`readModelParts`). */
function withinEachModel(body: Object3D): void {
  let parts = -1; // Nor is the body: it only places the model.
  body.traverse(() => { parts += 1; });
  withinModelLimit('nodes', parts - containersAround(body.children, ({ children }) => children, (object) => object instanceof Mesh));
}

/** A file this engine would refuse to open again is refused here, with the same reason or a better one. */
function countScene(scene: Scene, twin: TwinDocument): Pick<ExportedTwin, 'triangles' | 'nodes'> {
  let triangles = 0;
  let nodes = -1; // The scene itself is not a node.
  const bodies: Object3D[] = [];
  scene.traverse((object) => {
    nodes += 1;
    if (object instanceof Mesh) triangles += (object.geometry.index?.count ?? object.geometry.getAttribute('position').count) / 3;
    const ours = object.userData[TWIN_EXTRAS] as TwinNodeExtras | undefined;
    if (ours && 'model' in ours) bodies.push(object);
  });
  const subject = nodes > MODEL_LIMITS.fileNodes ? largestModels(twin) : '';
  if (subject) throw new ModelRefused('too-many-file-parts', { actual: nodes, limit: MODEL_LIMITS.fileNodes, subject });
  withinModelLimit('fileNodes', nodes);
  bodies.forEach(withinEachModel);
  withinModelLimit('triangles', triangles);
  if (triangles === 0) throw new ModelRefused('no-geometry');
  return { triangles, nodes };
}

/**
 * Write a twin as a GLB, letting the page draw and answer meanwhile. `palette` paints what has no colour of its own, as the room on
 * the screen does. Once `signal` aborts, the work ends and its reason is thrown.
 */
export async function exportTwin(document: TwinDocument, { palette, signal }: { palette: RoomPalette; signal?: AbortSignal }): Promise<ExportedTwin> {
  const { twin, omitted } = shareableTwin(document);
  const sound = { ...twin, pieces: withSoundRoomStructure(twin.pieces, twin.levels, twin.layers) };
  const { scene, sources } = await finishInSlices(twinSceneSteps(sound, palette), signal);
  try {
    const counted = countScene(scene, sound);
    const exporter = new GLTFExporter().register(twinMaterialWriter(sources)).register(slicedWriter(signal));
    const data = await exporter.parseAsync(scene, { binary: true, trs: true, onlyVisible: false }) as ArrayBuffer;
    withinModelLimit('bytes', data.byteLength);
    return { data, omitted, ...counted };
  } finally {
    disposeModel(scene);
  }
}
