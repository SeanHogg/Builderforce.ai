/**
 * EXPORTING A TWIN as one GLB: what may leave (`shareableTwin`), as a clean tree (`twinSceneSteps`), written by `GLTFExporter`. Any 3D
 * tool opens it as an ordinary model; importing it here gives back the same levels, layers, pieces, bindings and models.
 */

import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { withSoundRoomStructure } from '@builderforce/creation-canvas-contract';
import type { RoomPalette } from '../../room/roomSeating';
import { finishInSlices } from '../mesh/steps';
import { withinModelLimit } from '../modelLimits';
import { disposeModel } from '../modelObject';
import { slicedWriter } from './slicedWriter';
import { shareableTwin, type OmittedTwinPart, type TwinDocument } from './twinDocument';
import { twinMaterialWriter } from './twinMaterialWriter';
import { twinSceneSteps } from './twinScene';
import { checkTwinScene } from './twinTotals';

export interface ExportedTwin {
  /** The GLB file. */
  data: ArrayBuffer;
  /** What was left out, and why: for the person to read before the file goes anywhere. */
  omitted: OmittedTwinPart[];
  triangles: number;
  nodes: number;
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
    const counted = await finishInSlices(checkTwinScene(scene, sound), signal);
    const exporter = new GLTFExporter().register(twinMaterialWriter(sources)).register(slicedWriter(signal));
    const data = await exporter.parseAsync(scene, { binary: true, trs: true, onlyVisible: false }) as ArrayBuffer;
    withinModelLimit('bytes', data.byteLength);
    return { data, omitted, ...counted };
  } finally {
    disposeModel(scene);
  }
}
