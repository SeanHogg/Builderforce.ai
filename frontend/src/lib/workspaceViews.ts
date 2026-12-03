/**
 * Workspace VIEWS — the ONE view bar's six tabs, as data.
 *
 * ── ONE SHELL, SIX VIEWS ─────────────────────────────────────────────────────────
 * Studio (`/studio/<id>`) and the canvas (`/create/<id>`) are the same board in the same
 * shell: the Brain docked on one side, the stage beside it, ONE bar over the stage that
 * says which view of the work is on screen — Board, Preview, Code, Data, Runs, Insights.
 * A view is not a new runtime. Each row below maps onto a surface the canvas already has
 * (`lib/canvasSurfaces.ts`), plus — for the three readings of an app — the reading the
 * App surface should open on (`WorkspaceReading`, the builder workspace's `CenterView`).
 *
 * Nothing downstream branches on a view id: the bar, the lens's initial view, the arc's
 * stage→view jump and the composer's next steps all read a row from here.
 *
 * Every other surface (ideas, knowledge, room, sessions, launch, the object-scoped ones)
 * stays reachable through the surface switcher and the menus exactly as before; none of
 * them is a view, so none has a tab, and the bar simply shows no tab lit while one of them
 * is open.
 *
 * Import-light on purpose (types only): it is read by the lens registry and the phase
 * state, which must not drag the canvas in behind them. No 'use client' directive.
 */
import type { CanvasPhase } from './canvasPhases';
import type { CanvasSurfaceId } from './canvasSurfaces';

export type WorkspaceViewId = 'board' | 'preview' | 'code' | 'data' | 'runs' | 'insights';

/** The App surface's own readings. Spelled here (not imported from `components/builder`) because
 *  `lib/` does not reach into `components/`; it matches `CenterView` structurally. */
export type WorkspaceReading = 'preview' | 'code' | 'database';

export interface WorkspaceViewDef {
  id: WorkspaceViewId;
  /** The surface this view shows. */
  surface: CanvasSurfaceId;
  /** For an app view: the reading the App surface opens on. Absent for the other surfaces. */
  reading?: WorkspaceReading;
  /** The glyph on the tab — an `IconName` of `components/ui/Icon`. */
  icon: 'board' | 'eye' | 'code' | 'database' | 'play' | 'insights';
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

/**
 * Which tab is lit for a surface (and, on the App surface, its reading) — or null when the
 * surface is not one of the six views (ideas, knowledge, room, …), so the bar lights nothing
 * rather than guessing. The App surface with no reading known yet reads as Preview, the
 * reading it opens on.
 */
export function viewForSurface(surface: CanvasSurfaceId, reading?: WorkspaceReading | null): WorkspaceViewId | null {
  const matches = WORKSPACE_VIEWS.filter((def) => def.surface === surface);
  if (matches.length === 0) return null;
  if (matches.length === 1) return matches[0]!.id;
  return (matches.find((def) => def.reading === reading) ?? matches.find((def) => def.reading === 'preview') ?? matches[0]!).id;
}
