/** Workspace tabs map to canvas surfaces and, for App, a workspace reading. */
import type { CanvasPhase } from './canvasPhases';
import type { CanvasSurfaceId } from './canvasSurfaces';

export type WorkspaceViewId = 'room' | 'board' | 'preview' | 'code' | 'data' | 'runs' | 'insights';

/** The App surface's own readings. Spelled here (not imported from `components/builder`) because
 *  `lib/` does not reach into `components/`; it matches `CenterView` structurally. */
export type WorkspaceReading = 'preview' | 'code' | 'database';

export function isWorkspaceReading(value: unknown): value is WorkspaceReading {
  return WORKSPACE_VIEWS.some((view) => view.reading !== undefined && view.reading === value);
}

export interface WorkspaceViewDef {
  id: WorkspaceViewId;
  /** The surface this view shows. */
  surface: CanvasSurfaceId;
  /** For an app view: the reading the App surface opens on. Absent for the other surfaces. */
  reading?: WorkspaceReading;
  /** The glyph on the tab — an `IconName` of `components/ui/Icon`. */
  icon: 'room-surface' | 'board' | 'eye' | 'code' | 'database' | 'play' | 'insights';
  /**
   * Fixed next-step suggestions for the composer while this view is open — keys under
   * `creationCanvas.nextSteps.<view>.<key>.{label,prompt}`. Never a model call. Absent means
   * the view has none of its own and the surface's list (`CanvasSurfaceDef.composerNextSteps`,
   * which is where Preview's already live) or the phase's starters apply.
   */
  nextSteps?: readonly string[];
}

/** Declaration order is the order of the tabs. */
export const WORKSPACE_VIEWS: readonly WorkspaceViewDef[] = [
  { id: 'room', surface: 'room', icon: 'room-surface' },
  { id: 'board', surface: 'graph', icon: 'board', nextSteps: ['capture', 'interview', 'experiment'] },
  { id: 'preview', surface: 'app', reading: 'preview', icon: 'eye' },
  { id: 'code', surface: 'app', reading: 'code', icon: 'code', nextSteps: ['explain', 'tests', 'fix'] },
  { id: 'data', surface: 'app', reading: 'database', icon: 'database', nextSteps: ['table', 'import'] },
  { id: 'runs', surface: 'operate', icon: 'play', nextSteps: ['fixBuild', 'deployTarget'] },
  { id: 'insights', surface: 'insights', icon: 'insights', nextSteps: ['whyDrop', 'weeklyGoal'] },
];

/** The view each arc stage opens on (the arc and the board's phases are the same five words). */
const STAGE_VIEWS: Readonly<Record<CanvasPhase, WorkspaceViewId>> = {
  idea: 'board',
  make: 'preview',
  run: 'runs',
  measure: 'insights',
  reach: 'board',
};

const BY_ID = new Map<WorkspaceViewId, WorkspaceViewDef>(WORKSPACE_VIEWS.map((def) => [def.id, def]));

export const DEFAULT_WORKSPACE_VIEW: WorkspaceViewId = 'board';

export function isWorkspaceView(value: unknown): value is WorkspaceViewId {
  return typeof value === 'string' && BY_ID.has(value as WorkspaceViewId);
}

/** The view's rules. Falls back to the board rather than throwing, like `canvasSurfaceDefinition`. */
export function workspaceViewDefinition(id: WorkspaceViewId): WorkspaceViewDef {
  return BY_ID.get(id) ?? BY_ID.get(DEFAULT_WORKSPACE_VIEW)!;
}

/** The view an arc stage opens on when it is selected. */
export function viewForStage(stage: CanvasPhase): WorkspaceViewId {
  return STAGE_VIEWS[stage];
}

/** Which tab is active. App defaults to Preview until a reading is selected. */
export function viewForSurface(surface: CanvasSurfaceId, reading?: WorkspaceReading | null): WorkspaceViewId | null {
  const matches = WORKSPACE_VIEWS.filter((def) => def.surface === surface);
  if (matches.length === 0) return null;
  if (matches.length === 1) return matches[0]!.id;
  return (matches.find((def) => def.reading === reading) ?? matches.find((def) => def.reading === 'preview') ?? matches[0]!).id;
}
