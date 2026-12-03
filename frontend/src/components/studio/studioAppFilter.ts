// Import-light on purpose (types only): the Studio home's "All / Making / Live" filter as a pure predicate.

import type { CanvasPhase } from '@/lib/canvasPhases';

export type StudioAppFilter = 'all' | 'making' | 'live';

/** Display order of the segmented control. */
export const STUDIO_APP_FILTERS: readonly StudioAppFilter[] = ['all', 'making', 'live'];

/** The arc stages that read as "Live": the app is running, being measured or being reached out with. */
const LIVE_STAGES: ReadonlySet<CanvasPhase> = new Set<CanvasPhase>(['run', 'measure', 'reach']);

/**
 * Does an app at `stage` belong under `filter`? Making = idea | make, Live = run | measure | reach.
 * An app with no known stage is still being made, so it is Making.
 */
export function stageMatchesFilter(stage: CanvasPhase | undefined, filter: StudioAppFilter): boolean {
  if (filter === 'all') return true;
  const live = stage !== undefined && LIVE_STAGES.has(stage);
  return filter === 'live' ? live : !live;
}

/** The cards that belong under `filter`, in their given order. */
export function filterByStage<T extends { stage?: CanvasPhase }>(cards: readonly T[], filter: StudioAppFilter): T[] {
  return filter === 'all' ? [...cards] : cards.filter((card) => stageMatchesFilter(card.stage, filter));
}
