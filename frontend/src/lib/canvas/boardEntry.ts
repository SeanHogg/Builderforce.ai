/**
 * WHAT A BOARD'S ADDRESS ASKS OF IT (`/create/<id>?…`), read in one place for the web's route and for a host that opens a session by
 * the same address.
 */
import { canvasSurfaceDefinition, isCanvasSurfaceId, type CanvasSurfaceId } from '@/lib/canvasSurfaces';
import { readModelComparison } from '@/lib/modelComparisonRequest';
import { isWorkspaceReading, type WorkspaceReading } from '@/lib/workspaceViews';

/**
 * A board surface, or the timeline of a video identified by `focus`.
 * `?build=1` is the legacy spelling of `surface=app`, kept because published deep links
 * still carry it. Anything else, the retired `graph` board and a focus-only bookmark included, opens the lens's own view:
 * the World, which reveals the object on its ground.
 */
function entrySurface(params: Pick<URLSearchParams, 'get'>): CanvasSurfaceId | null {
  const asked = params.get('surface');
  if (asked === 'timeline' && params.get('focus')) return asked;
  if (isCanvasSurfaceId(asked) && canvasSurfaceDefinition(asked).scope === 'board') return asked;
  return params.get('build') === '1' ? 'app' : null;
}

export interface BoardEntry<Surface extends CanvasSurfaceId | null> {
  focusId: string | null;
  surface: CanvasSurfaceId | Surface;
  starter: 'designer' | undefined;
  reading: WorkspaceReading | undefined;
  prompt: string | null;
  shareOpen: boolean;
  present: boolean;
  modelComparisonIds: string[];
}

/** `otherwise`: the surface where the address names none. */
export function readBoardEntry<Surface extends CanvasSurfaceId | null>(params: Pick<URLSearchParams, 'get' | 'getAll'>, otherwise: Surface): BoardEntry<Surface> {
  const surface: CanvasSurfaceId | Surface = entrySurface(params) ?? otherwise, reading = params.get('reading');
  return {
    focusId: params.get('focus'), surface,
    starter: params.get('surface') === 'app' && params.get('starter') === 'designer' ? 'designer' : undefined,
    reading: surface === 'app' && isWorkspaceReading(reading) ? reading : undefined,
    prompt: params.get('prompt'), shareOpen: params.get('share') === '1', present: params.get('present') === '1',
    modelComparisonIds: readModelComparison(params),
  };
}
