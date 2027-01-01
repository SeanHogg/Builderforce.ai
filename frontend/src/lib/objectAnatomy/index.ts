/**
 * Reading a canvas object's anatomy: the web and the VS Code canvas both enter an object through these two calls.
 *
 * `readCanvasAnatomy` answers at once from the board. `loadAnatomyLive` fetches the server half for the kinds that have one; its
 * answer goes back into `readCanvasAnatomy`, which then replaces the unknowns it can.
 */
import { readObjectAnatomy, renameLegacyKind, type AnatomyKind, type AnatomyReadingsByKind, type ObjectAnatomyReading } from '@builderforce/creation-canvas-contract';
import type { CanvasObject } from '@/domains/canvas/domain/canvasObject';
import { anatomyBoardOf, specDescriber, type CanvasGraph } from './board';
import { readBoardReadings } from './boardReadings';
import { ANATOMY_LOADERS, type AnatomyLoadContext, type AnatomyLoader } from './loaders';

export type { CanvasGraph } from './board';
export type { AnatomyLoadContext, AnatomyLoader } from './loaders';

/** What a loader answered. Opaque to a view: it goes back into {@link readCanvasAnatomy} unchanged. */
export type AnatomyLiveReadings = AnatomyReadingsByKind[AnatomyKind];

/** The parts, flow and checks of one object, or null when it is not on the board. */
export function readCanvasAnatomy(graph: CanvasGraph, objectId: string, live?: AnatomyLiveReadings | null): ObjectAnatomyReading | null {
  const node = graph.nodes.find(({ id }) => id === objectId);
  const board = anatomyBoardOf(graph);
  const object = board.objects.find(({ id }) => id === objectId);
  if (!node || !object) return null;
  return readObjectAnatomy({
    object, board, describe: specDescriber(board), readings: { ...readBoardReadings(object.kind, node, graph), ...live } as AnatomyLiveReadings,
  });
}

/** Whether this object has a server half to load. */
export const hasLiveAnatomy = (node: CanvasObject): boolean => Object.hasOwn(ANATOMY_LOADERS, renameLegacyKind(node.data.kind));

/** The server half, or null when the kind has none or the card is bound to no record. Rejects when a request fails. */
export async function loadAnatomyLive(node: CanvasObject, context: AnatomyLoadContext): Promise<AnatomyLiveReadings | null> {
  if (!hasLiveAnatomy(node)) return null;
  const load = ANATOMY_LOADERS[renameLegacyKind(node.data.kind) as AnatomyKind] as AnatomyLoader<AnatomyKind>;
  return load(node.data, context);
}
