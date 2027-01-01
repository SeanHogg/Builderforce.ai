/**
 * EXPORTING A TWIN as one GLB: what may leave (`shareableTwin`), as a clean tree (`twinScene`), written by `GLTFExporter`. Any 3D tool
 * opens it as an ordinary model; importing it here gives back the same levels, layers, pieces, bindings and models.
 */

import { Mesh, type Scene } from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { withSoundRoomStructure } from '@builderforce/creation-canvas-contract';
import type { RoomPalette } from '../../room/roomSeating';
import { ModelRefused, withinModelLimit } from '../modelLimits';
import { disposeModel } from '../modelObject';
import { shareableTwin, type OmittedTwinPart, type TwinDocument } from './twinDocument';
import { twinMaterialWriter } from './twinMaterialWriter';
import { twinScene } from './twinScene';

export interface ExportedTwin {
  /** The GLB file. */
  data: ArrayBuffer;
  /** What was left out, and why: for the person to read before the file goes anywhere. */
  omitted: OmittedTwinPart[];
  triangles: number;
  nodes: number;
}

/** A file this engine would refuse to open again is refused here, with the same reason. */
function countScene(scene: Scene): Pick<ExportedTwin, 'triangles' | 'nodes'> {
  let triangles = 0;
  let nodes = -1; // The scene itself is not a node.
  scene.traverse((object) => {
    nodes += 1;
    if (object instanceof Mesh) triangles += (object.geometry.index?.count ?? object.geometry.getAttribute('position').count) / 3;
  });
  withinModelLimit('nodes', nodes);
  withinModelLimit('triangles', triangles);
  if (triangles === 0) throw new ModelRefused('no-geometry');
  return { triangles, nodes };
}

/** Write a twin as a GLB. `palette` paints what has no colour of its own, as the room on the screen does. */
export async function exportTwin(document: TwinDocument, { palette }: { palette: RoomPalette }): Promise<ExportedTwin> {
  const { twin, omitted } = shareableTwin(document);
  const sound = { ...twin, pieces: withSoundRoomStructure(twin.pieces, twin.levels, twin.layers) };
  const { scene, sources } = twinScene(sound, palette);
  try {
    const counted = countScene(scene);
    const data = await new GLTFExporter().register(twinMaterialWriter(sources)).parseAsync(scene, { binary: true, trs: true, onlyVisible: false }) as ArrayBuffer;
    withinModelLimit('bytes', data.byteLength);
    return { data, omitted, ...counted };
  } finally {
    disposeModel(scene);
  }
}
