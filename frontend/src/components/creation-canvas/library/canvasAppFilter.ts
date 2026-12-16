// Pure (no React, no network): the canvas library's "All / Making / Live" app filter and the stage an app board is at.

import { readChosenCanvasPhase, type CanvasPhase } from '@/lib/canvasPhases';
import { boardFrontier, type ReadinessNode } from '@/lib/canvasPhaseReadiness';
import { CANVAS_APPS_FILTER, CANVAS_LIBRARY_FILTER_PARAM } from '@/lib/canvas/canvasHost';

/**
 * The arc stage a board is at — the SAME answer the canvas gives (`useCanvasSurfaceState`). THE
 * precedence, written once:
 * 1. the stage someone chose for the board on this device;
 * 2. the frontier of its objects, when this device holds them (fresher than any report);
 * 3. the frontier its last writer REPORTED (`reported`, the server row's `preview.frontier`);
 * 4. `make`: a board saved before frontiers were reported, about which nothing says it went live.
 */
export function appStageOf(sessionId: string, nodes?: readonly ReadinessNode[], reported?: CanvasPhase | null): CanvasPhase {
  return readChosenCanvasPhase(sessionId) ?? (nodes ? boardFrontier(nodes) : reported ?? 'make');
}

/** Answers a row's stage from its session id and the frontier its server row reported, if any. */
export type BoardStageOf = (sessionId: string, reported?: CanvasPhase | null) => CanvasPhase;

/** The stage resolver for library rows: a board held on this device is read from its own objects. */
export function heldAppStageOf(held: ReadonlyMap<string, readonly ReadinessNode[]>): BoardStageOf {
  return (sessionId, reported) => appStageOf(sessionId, held.get(sessionId), reported);
}

export type CanvasAppFilter = 'all' | 'making' | 'live';

/** Display order of the segmented control. */
export const CANVAS_APP_FILTERS: readonly CanvasAppFilter[] = ['all', 'making', 'live'];

/** The arc stages that read as "Live": the app is running, being measured or being reached out with. */
const LIVE_STAGES: ReadonlySet<CanvasPhase> = new Set<CanvasPhase>(['run', 'measure', 'reach']);

/**
 * Does an app at `stage` belong under `filter`? Making = idea | make, Live = run | measure | reach.
 * An app with no known stage is still being made, so it is Making.
 */
export function stageMatchesFilter(stage: CanvasPhase | undefined, filter: CanvasAppFilter): boolean {
  if (filter === 'all') return true;
  const live = stage !== undefined && LIVE_STAGES.has(stage);
  return filter === 'live' ? live : !live;
}

/** The cards that belong under `filter`, in their given order. */
export function filterByStage<T extends { stage?: CanvasPhase }>(cards: readonly T[], filter: CanvasAppFilter): T[] {
  return filter === 'all' ? [...cards] : cards.filter((card) => stageMatchesFilter(card.stage, filter));
}

/**
 * Library rows narrowed to an app stage. `stageOf` answers a board's stage (`appStageOf`), given the
 * frontier the row's server copy reported (`frontier`); a row with no board yet has no known stage,
 * so it is Making — the same rule as {@link stageMatchesFilter}.
 */
export function narrowByAppStage<T extends { sessionId: string | null; frontier?: CanvasPhase | null }>(rows: readonly T[], filter: CanvasAppFilter, stageOf: BoardStageOf): T[] {
  return filter === 'all' ? [...rows] : rows.filter((row) => stageMatchesFilter(row.sessionId ? stageOf(row.sessionId, row.frontier) : undefined, filter));
}

/**
 * The stage half of the library's app-filter address. `?filter=` + `CANVAS_APPS_FILTER` is the
 * existing "boards with an app" narrowing (`matchesCreationLibraryFilter`); `?stage=` narrows those
 * apps by arc stage.
 */
export const APP_STAGE_PARAM = 'stage';

/** The stage filter a link names; anything else is All. */
export function appFilterFromParam(raw: string | null | undefined): CanvasAppFilter {
  return raw === 'making' || raw === 'live' ? raw : 'all';
}

/**
 * The library query with the apps-only narrowing and the stage filter applied. `appsOnly` off
 * drops both (a stage means nothing without apps); `all` drops the stage. Other params are kept.
 */
export function withAppFilter(search: URLSearchParams, appsOnly: boolean, stage: CanvasAppFilter): URLSearchParams {
  const next = new URLSearchParams(search);
  next.delete(APP_STAGE_PARAM);
  if (!appsOnly) {
    if (next.get(CANVAS_LIBRARY_FILTER_PARAM) === CANVAS_APPS_FILTER) next.delete(CANVAS_LIBRARY_FILTER_PARAM);
    return next;
  }
  next.set(CANVAS_LIBRARY_FILTER_PARAM, CANVAS_APPS_FILTER);
  if (stage !== 'all') next.set(APP_STAGE_PARAM, stage);
  return next;
}
