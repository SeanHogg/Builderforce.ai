/**
 * The runs THIS TAB can restart (or stop), by project and board card. The owner of a run's lifetime (the workspace application,
 * `components/builder/workspaceApplication.ts`, or the live preview, `components/preview/useLivePreview.ts`) registers while it holds a run and withdraws when it lets go. A tool
 * that changed what the run was started from (an agent team added to the manifest: a run's workforce host exists only
 * when its manifest declared agents at start) asks here instead of reaching into a surface.
 *
 * Asked without a card, the project's latest run answers: the files are the project's, so a tool that wrote them has no card
 * to name. Asked with one, another card's run never answers (`ofCard`).
 */

import { bindOwned } from '@builderforce/scoped-registry';
import { cardKey, ofCard, type OfCard } from './runOfCard';

export interface RestartableRun {
  /** Stop the run and start it again; resolves whether it is running again. */
  restart(): Promise<boolean>;
  /** The project's manifest files as they are NOW (what a restart would read), path → content. */
  manifestFiles(): Promise<Record<string, string>>;
  /** Stop the run (the web `/launch stop`). Optional: an owner that cannot stop it is left running. */
  stop?(): Promise<void>;
}

export type RunRestartOutcome = 'restarted' | 'not-running' | 'failed';

interface Registered extends OfCard {
  run: RestartableRun;
}

/** In the order they were registered. */
const runs = new Map<string, Registered>();

/** Offer a project's run (its card's, where a card runs it) for restart. Returns the withdrawal (a no-op once another owner took its place). */
export function registerRunRestart(projectId: string, run: RestartableRun, siteId?: string): () => void {
  const entry: Registered = { projectId, run, ...(siteId !== undefined && { siteId }) };
  const key = cardKey(entry);
  // A key that is set again keeps its old place: taken out first, so the latest run is the last.
  runs.delete(key);
  return bindOwned(runs, key, entry);
}

/** The restartable run of the project (of its card, when one is named) in this tab, if one is held. */
export const restartableRunFor = (projectId: string, siteId?: string): RestartableRun | undefined =>
  ofCard(runs.values(), projectId, siteId)?.run;

/** Restart that run so it reads the manifest's agents. */
export async function restartRunForAgents(projectId: string, siteId?: string): Promise<RunRestartOutcome> {
  const run = restartableRunFor(projectId, siteId);
  if (!run) return 'not-running';
  try {
    return (await run.restart()) ? 'restarted' : 'failed';
  } catch {
    return 'failed';
  }
}

/** Stop that run; resolves whether there was one to stop. */
export async function stopRestartableRun(projectId: string, siteId?: string): Promise<boolean> {
  const run = restartableRunFor(projectId, siteId);
  if (!run?.stop) return false;
  await run.stop();
  return true;
}
