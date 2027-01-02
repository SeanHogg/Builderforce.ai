/** What stands in every World of the app, as the two shared tables have it: asked of the whole World and of a board's by their own tests. */
import { CANVAS_DOCK_IDS, SURFACE_LANDMARKS } from '@builderforce/knowledge-graph-view';
import { boardCanvasSurfaces, type CanvasSurfaceId } from '@/lib/canvasSurfaces';

/** Each place's id and landmark, in order. `reading`: the surface the World is now, which has no place of its own. */
export const everyWorldPlaceIds = (reading: CanvasSurfaceId): [string, string][] => [
  ...boardCanvasSurfaces().filter(({ id }) => id !== reading).map(({ id }): [string, string] => [`canvas:${id}`, SURFACE_LANDMARKS[id]]),
  ...CANVAS_DOCK_IDS.map((id): [string, string] => [`dock:${id}`, id]),
];
