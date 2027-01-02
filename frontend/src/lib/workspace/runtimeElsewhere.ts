/**
 * Whether the tab's one browser runtime runs ANOTHER app. A card, or a preview, that is not running says so then: what ended it,
 * or keeps it waiting, is that other app and nothing of its own.
 *
 * Two places know of an app that is up: the runs this tab holds (`browserRunSource`: apps with a manifest) and the board's
 * cards (`siteRunRegistry`: any app a card runs, one without a manifest too).
 *
 * No 'use client' directive: a plain module imported from client boundaries.
 */
import { useSyncExternalStore } from 'react';
import { browserRunSource } from '@/lib/runTarget/environmentRegistry';
import { cardKey, type OfCard } from '@/lib/runTarget/runOfCard';
import type { RunSession } from '@/lib/runTarget/runTarget';
import { anotherSiteRuns, subscribeSiteRuns } from './siteRunRegistry';

/**
 * Who asks: a project or its card. `session`: the run the asker itself holds (null: none), for a surface that runs the app;
 * without it, any run of that project or card counts as the asker's. Null: nobody, so nothing is elsewhere.
 */
export type RuntimeAsker = (OfCard & { session?: RunSession | null }) | null;

export function runtimeIsElsewhere(asker: RuntimeAsker): boolean {
  if (!asker) return false;
  const { session } = asker;
  const own = cardKey(asker);
  return anotherSiteRuns(asker.siteId)
    || browserRunSource.list().some((run) => run.session.targetId === 'browser' && (session === undefined ? run.key !== own : run.session !== session));
}

function subscribe(listener: () => void): () => void {
  const offRuns = browserRunSource.subscribe(listener);
  const offSites = subscribeSiteRuns(listener);
  return () => { offRuns(); offSites(); };
}

/** {@link runtimeIsElsewhere}, heard as it changes. */
export const useRuntimeElsewhere = (asker: RuntimeAsker): boolean =>
  useSyncExternalStore(subscribe, () => runtimeIsElsewhere(asker), () => false);
