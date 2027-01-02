/**
 * The workforce of ONE board card. A tab launches one workforce per project, inside one run (`tabWorkforces`); cards copied
 * from one another share the project, so a card has that workforce only while the run it works in is the card's own.
 */
import { activeRunFor, subscribeActiveRuns } from '@/lib/runTarget/activeRun';
import { runStopped, subscribeWorkforces, workforceFor, type LaunchedWorkforce } from './tabWorkforces';

/** The workforce launched for a project; with a card, only the one that works in that card's run. */
export function cardWorkforceFor(projectId: string, siteId?: string | null): LaunchedWorkforce | undefined {
  const launched = workforceFor(projectId);
  if (!launched || siteId === undefined || siteId === null) return launched;
  return activeRunFor(projectId, siteId)?.session === launched.session ? launched : undefined;
}

/** Hear whatever can change that answer: a launch or a stop, and a run that comes or goes. Returns the unsubscribe. */
export function subscribeCardWorkforces(listener: () => void): () => void {
  const offWorkforces = subscribeWorkforces(listener);
  const offRuns = subscribeActiveRuns(listener);
  return () => { offWorkforces(); offRuns(); };
}

/** Whether the project has a run that is up in this tab; with a card, whether that card has one. */
export function cardRunIsUp(projectId: string, siteId?: string | null): boolean {
  const run = activeRunFor(projectId, siteId);
  return run !== undefined && !runStopped(run.session);
}
